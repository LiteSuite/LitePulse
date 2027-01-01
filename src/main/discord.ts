import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import { GAMES, type GameId } from '../shared/games.ts'

/** LitePulse's own ID at Discord. It isn't a secret. */
const APP_ID = '1586906968986226721'
/** Discord keeps a picture for as long as its address stays the same, so each logo gets a new one. */
const LOGO = 'https://litepulse.litesuite.fyi/icon.png?2'

/** Discord can be opened after the game. In milliseconds. */
const RETRY = 20_000
/** How long Discord may take to answer, in milliseconds. */
const TIMEOUT = 5000

/** The kinds of messages. Each one begins with its kind and its length, and the rest is JSON. */
const HELLO = 0
const MESSAGE = 1
const CLOSE = 2
const PING = 3
const PONG = 4
const HEADER = 8

export interface Playing {
  game: GameId
  /** Since when it is recorded, in milliseconds since 1970. */
  since: number
}

export interface DiscordOptions {
  /** Where Discord may listen. */
  addresses?: string[]
  log?: (message: string) => void
  retry?: number
}

interface Answer {
  evt?: string | null
  nonce?: string | null
  code?: number
  message?: string
  data?: { name?: string; message?: string } | null
}

/**
 * Shows in the player's Discord status that a game is being recorded. This only talks to the
 * Discord app on this computer, and only for as long as there is something to show. When the
 * connection ends, Discord takes the status away.
 */
export class DiscordStatus {
  private readonly addresses: string[]
  private readonly log: (message: string) => void
  private readonly retry: number
  private playing: Playing | undefined
  private socket: Socket | undefined
  private isReady = false
  private timer: NodeJS.Timeout | undefined
  private nonce = 0
  /** Whether Discord lets apps choose the title. Otherwise, that is the name of the app. */
  private hasOwnTitle = true
  private lastProblem: string | undefined

  constructor({ addresses = findAddresses(), log = () => {}, retry = RETRY }: DiscordOptions = {}) {
    this.addresses = addresses
    this.log = log
    this.retry = retry
  }

  /** Can be called as often as you like. Without a game, nothing is shown. */
  show(playing: Playing | undefined): void {
    const { game, since } = this.playing ?? {}
    if (playing?.game === game && playing?.since === since) return
    this.playing = playing && { game: playing.game, since: playing.since }
    if (!playing) this.disconnect()
    else if (this.isReady) this.send()
    else if (!this.socket && !this.timer) void this.connect()
  }

  private disconnect(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.isReady = false
    this.socket?.destroy()
    this.socket = undefined
  }

  private async connect(): Promise<void> {
    // Holds the place while it tries, so that there is only one connection.
    this.timer = setTimeout(() => {}, 0)
    const { timer } = this
    for (const address of this.addresses) {
      const socket = await open(address)
      // The game may be over by now, or even another one open.
      if (this.timer !== timer) return void socket?.destroy()
      if (socket) return this.greet(socket)
    }
    this.connectLater()
  }

  private connectLater(): void {
    this.disconnect()
    if (!this.playing) return
    this.timer = setTimeout(() => void this.connect(), this.retry)
  }

  private greet(socket: Socket): void {
    this.timer = undefined
    this.socket = socket
    let received = Buffer.alloc(0)
    socket.on('data', (data) => {
      received = Buffer.concat([received, data])
      while (received.length >= HEADER) {
        const end = HEADER + received.readUInt32LE(4)
        if (received.length < end) return
        const kind = received.readUInt32LE(0)
        const text = received.toString('utf8', HEADER, end)
        received = received.subarray(end)
        if (this.socket === socket) this.read(kind, text)
      }
    })
    socket.on('error', () => {})
    socket.on('close', () => {
      if (this.socket === socket) this.connectLater()
    })
    this.write(HELLO, { v: 1, client_id: APP_ID })
  }

  private read(kind: number, text: string): void {
    let answer: Answer
    try {
      answer = JSON.parse(text)
    } catch {
      return
    }
    if (kind === PING) this.write(PONG, answer)
    else if (kind === CLOSE) {
      this.warn(answer.message ?? text)
      this.connectLater()
    } else if (answer.evt === 'READY') {
      this.isReady = true
      this.send()
    } else if (answer.nonce === `${this.nonce}`) this.check(answer)
  }

  /** Discord answers with what it shows, which says whether it has accepted the title. */
  private check({ evt, data }: Answer): void {
    if (!this.playing) return
    const isWrong = evt === 'ERROR'
    if (this.hasOwnTitle && (isWrong || data?.name !== titleOf(this.playing))) {
      this.hasOwnTitle = false
      this.log(`Discord shows its own title. ${data?.message ?? data?.name ?? ''}`)
      this.send()
    } else if (isWrong) this.warn(data?.message ?? 'No reason given')
    else this.lastProblem = undefined
  }

  private send(): void {
    const { playing } = this
    if (!playing) return
    const title = titleOf(playing)
    const activity = {
      type: 0,
      ...(this.hasOwnTitle ? { name: title, state: 'with LitePulse' } : { details: title }),
      timestamps: { start: Math.round(playing.since / 1000) },
      assets: { large_image: LOGO, large_text: 'LitePulse' },
    }
    this.nonce++
    this.write(MESSAGE, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: `${this.nonce}`,
    })
  }

  private write(kind: number, content: unknown): void {
    const text = Buffer.from(JSON.stringify(content))
    const header = Buffer.alloc(HEADER)
    header.writeUInt32LE(kind, 0)
    header.writeUInt32LE(text.length, 4)
    this.socket?.write(Buffer.concat([header, text]))
  }

  /** It is tried again and again, but once in the log is enough. */
  private warn(problem: string): void {
    if (problem === this.lastProblem) return
    this.lastProblem = problem
    this.log(`Discord doesn't show the status. ${problem}`)
  }
}

const titleOf = ({ game }: Playing) => `Clipping ${GAMES[game].name}`

/** Every open Discord app has a number of its own, such as the regular one and the beta. */
function findAddresses(): string[] {
  const { XDG_RUNTIME_DIR, TMPDIR = '/tmp' } = process.env
  const names = Array.from({ length: 10 }, (_, i) => `discord-ipc-${i}`)
  return names.map((name) =>
    process.platform === 'win32' ? `\\\\?\\pipe\\${name}` : join(XDG_RUNTIME_DIR ?? TMPDIR, name),
  )
}

function open(address: string): Promise<Socket | undefined> {
  return new Promise((resolve) => {
    const socket = connect(address)
    const fail = () => {
      socket.destroy()
      resolve(undefined)
    }
    socket.setTimeout(TIMEOUT, fail)
    socket.once('error', fail)
    socket.once('connect', () => {
      socket.setTimeout(0)
      socket.off('error', fail)
      resolve(socket)
    })
  })
}
