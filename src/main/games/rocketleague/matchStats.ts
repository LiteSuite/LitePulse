import { connect, type Socket } from 'node:net'
import { homedir } from 'node:os'
import type { GameEvent, GameEventKind } from '../../../shared/events.ts'
import type { EventDetector, RgbImage } from '../detector.ts'
import { PORT } from './integration.ts'
import { MessageReader } from './messages.ts'
import { findPlayerIds } from './playerIds.ts'

/** The game takes a while to start. After that, it can always be reached. In seconds. */
const LONGEST_SILENCE = 300
/** How often to try to reach the game, and to look up who is playing. In seconds. */
const RETRY_INTERVAL = 5

interface Player {
  Name: string
  /** Such as "Steam|123|0". */
  PrimaryId: string
  /** The number of the player in the match. */
  Shortcut: number
  TeamNum: number
  Goals: number
  Saves: number
  Assists: number
  /** How many others the player has blown up. */
  Demos: number
  /** Only known about the player's own team. */
  Boost?: number
}

interface State {
  MatchGuid?: string
  Players: Player[]
  Game: { bReplay?: boolean; bHasTarget?: boolean; Target?: { Name: string; Shortcut: number } }
}

const COUNTERS = { Goals: 'goal', Saves: 'save', Assists: 'assist', Demos: 'demolition' } as const
type Counter = keyof typeof COUNTERS

/** Listens to what the game says about the match. */
export class MatchStats implements EventDetector {
  private readonly port: number
  private readonly home: string
  private socket: Socket | undefined
  private hasConnected = false
  private isOver = false
  private triedAt = Number.NEGATIVE_INFINITY

  /** Who is playing on this computer, as far as the game has written that down. */
  private ids: string[] = []
  /** The same, going by the matches so far. */
  private playerId: string | undefined
  private hasSeenMatch = false
  private match: string | undefined
  /** What the game last said about the player in this match. */
  private player: Player | undefined

  /** What has happened, and when. That is in milliseconds, on the clock of this process. */
  private readonly found: Array<{ kind: GameEventKind; at: number }> = []
  /** When the video began, on the same clock. It has to be known first. */
  private startedAt = Number.POSITIVE_INFINITY

  /** @param home The player's folder on the computer. */
  constructor(port = PORT, home = homedir()) {
    this.port = port
    this.home = home
  }

  look(_image: RgbImage, _time: number, now: number): GameEvent[] {
    this.startedAt = performance.now() - now * 1000
    if (!this.hasConnected && now > LONGEST_SILENCE) throw new Error("Can't reach the game.")
    if (now - this.triedAt >= RETRY_INTERVAL) {
      this.triedAt = now
      if (!this.socket) this.connect()
      if (!this.playerId) void this.findPlayer()
    }
    return this.takeFound()
  }

  flush(): GameEvent[] {
    this.isOver = true
    this.socket?.destroy()
    if (this.hasSeenMatch && !this.playerId) throw new Error("The game doesn't say who is playing.")
    return this.takeFound()
  }

  private takeFound(): GameEvent[] {
    return this.found
      .splice(0)
      .map(({ kind, at }) => ({ kind, time: (at - this.startedAt) / 1000 }))
      .filter(({ time }) => time >= 0)
  }

  private async findPlayer(): Promise<void> {
    const ids = await findPlayerIds(this.home).catch(() => [])
    if (!this.isOver) this.ids = ids
  }

  private connect(): void {
    const reader = new MessageReader()
    const socket = connect(this.port, '127.0.0.1')
    this.socket = socket
    socket.setEncoding('utf8')
    socket.on('connect', () => {
      this.hasConnected = true
    })
    socket.on('data', (text: string) => {
      const at = performance.now()
      try {
        for (const message of reader.add(text)) this.receive(message, at)
      } catch {
        // This isn't the game, or not all of it has arrived.
        socket.destroy()
      }
    })
    // The game isn't ready yet, or has been closed.
    socket.on('error', () => {})
    socket.on('close', () => {
      this.socket = undefined
      this.player = undefined
    })
  }

  private receive(message: unknown, at: number): void {
    const { Event, Data } = message as { Event: string; Data: unknown }
    const data = typeof Data === 'string' ? JSON.parse(Data) : Data
    if (Event === 'UpdateState') {
      this.follow(data as State, at)
    } else if (Event === 'MatchEnded') {
      const { WinnerTeamNum } = data as { WinnerTeamNum: number }
      if (this.player?.TeamNum === WinnerTeamNum) this.found.push({ kind: 'victory', at })
    }
  }

  private follow(state: State, at: number): void {
    this.hasSeenMatch ||= state.Players.length > 0
    const player = this.findIn(state)
    const before = this.match === state.MatchGuid ? this.player : undefined
    this.match = state.MatchGuid
    this.player = player
    if (!player || !before) return
    this.playerId = player.PrimaryId
    for (const [name, kind] of Object.entries(COUNTERS) as Array<[Counter, GameEventKind]>) {
      for (let i = before[name]; i < player[name]; i++) this.found.push({ kind, at })
    }
  }

  private findIn({ Players, Game }: State): Player | undefined {
    const signedIn = Players.find(({ PrimaryId }) => this.ids.includes(PrimaryId))
    // Once it's clear who is playing, a match without them is one that they only watch.
    if (signedIn || this.playerId) {
      return signedIn ?? Players.find(({ PrimaryId }) => PrimaryId === this.playerId)
    }

    const { bReplay, bHasTarget, Target } = Game
    // The camera follows the player's own car, except when a goal is shown again.
    const visible = bHasTarget && !bReplay && Target
    const target = Players.find(
      ({ Name, Shortcut }) => visible && Name === visible.Name && Shortcut === visible.Shortcut,
    )
    const team = Players.filter(({ Boost }) => Boost !== undefined)
    return target ?? (team.length === 1 ? team[0] : undefined)
  }
}
