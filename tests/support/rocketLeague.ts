import { mkdir, writeFile } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { dirname, join } from 'node:path'

export const PLAYER = 'Steam|76561197960287930|0'
const OWN_FILES = join('Documents', 'My Games', 'Rocket League', 'TAGame')
export const OWN_SETTINGS = join(OWN_FILES, 'Config', 'TAStatsAPI.ini')

const FRESH = { Goals: 0, Saves: 0, Assists: 0, Demos: 0 }

export async function write(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, text)
}

/** Writes down who is playing, as the game does when it starts. */
export function writeLog(home: string, id = PLAYER): Promise<void> {
  const lines = [
    'Init: Command line: -EpicPortal -steamid=none',
    `Party: HandleLocalPlayerLoginStatusChanged PlayerName=Ace PlayerID=${id} LoginStatus=LS_LoggedIn IsPrimary=True`,
    'Party: PlayerID=Steam|1|0 IsPrimary=False',
  ]
  return write(join(home, OWN_FILES, 'Logs', 'Launch.log'), lines.join('\r\n'))
}

/**
 * Tells LitePulse about a match the way Rocket League does. The numbers of all players come a few
 * times a second, and there are messages about other things in between.
 */
export class RocketLeague {
  match = 'first'
  isReplay = false
  /** Whoever the camera follows, by their place in the match. */
  target: number | undefined
  players = [
    { Name: 'Friend {"}', PrimaryId: 'Epic|abc|0', Shortcut: 1, TeamNum: 1, Boost: 0, ...FRESH },
    { Name: 'Ace', PrimaryId: PLAYER, Shortcut: 2, TeamNum: 1, Boost: 33, ...FRESH },
    { Name: 'Enemy', PrimaryId: 'Epic|def|0', Shortcut: 5, TeamNum: 0, ...FRESH },
  ]
  private readonly server: Server
  private readonly sockets = new Set<Socket>()

  private constructor() {
    this.server = createServer((socket) => {
      this.sockets.add(socket)
      socket.on('error', () => {})
      socket.on('close', () => this.sockets.delete(socket))
    })
  }

  static async start(port: number): Promise<RocketLeague> {
    const game = new RocketLeague()
    await new Promise<void>((resolve) => game.server.listen(port, '127.0.0.1', resolve))
    return game
  }

  get listeners() {
    return this.sockets.size
  }

  stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  /** A new match, in which nobody has done anything yet. */
  start(match: string): void {
    this.match = match
    this.players = this.players.map((player) => ({ ...player, ...FRESH }))
    this.update()
  }

  add(what: keyof typeof FRESH, player = 1): void {
    this.players[player][what]++
    this.send('StatfeedEvent', { EventName: what, MainTarget: this.nameOf(player) })
    this.update()
  }

  end(winner: number): void {
    this.send('MatchEnded', { MatchGuid: this.match, WinnerTeamNum: winner })
  }

  update(): void {
    const Target = this.target === undefined ? undefined : this.nameOf(this.target)
    this.send('UpdateState', {
      MatchGuid: this.match,
      Players: this.players,
      Game: { TimeSeconds: 123, bReplay: this.isReplay, bHasTarget: !!Target, Target },
    })
  }

  /** Some versions of the game put the details into a text. */
  send(event: string, data: unknown, isText = event === 'MatchEnded'): void {
    const message = JSON.stringify({ Event: event, Data: isText ? JSON.stringify(data) : data })
    // Nothing says that a message arrives in one piece.
    for (const socket of this.sockets) {
      socket.write(message.slice(0, 40))
      socket.write(message.slice(40))
    }
  }

  private nameOf(player: number) {
    const { Name, Shortcut, TeamNum } = this.players[player]
    return { Name, Shortcut, TeamNum }
  }
}
