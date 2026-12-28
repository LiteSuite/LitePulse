import { once } from 'node:events'
import { createServer, type Socket } from 'node:net'
import { basename, join } from 'node:path'

interface Activity {
  name?: string
  state?: string
  details?: string
  timestamps: { start: number }
}

/** Where a stand-in for Discord listens, given a folder that only one test uses. */
export const discordAddress = (folder: string) =>
  process.platform === 'win32' ? `\\\\?\\pipe\\${basename(folder)}` : join(folder, 'discord')

/** Stands in for the Discord app, and remembers what it was told to show. */
export class Discord {
  readonly hellos: unknown[] = []
  /** What it shows at the moment. */
  shown: Activity | undefined
  /** Everything that it was asked to show. */
  readonly asked: Activity[] = []
  /** Whether apps can choose the title. */
  hasOwnTitles = true
  private readonly sockets = new Set<Socket>()
  private readonly server = createServer((socket) => this.serve(socket))

  async open(address: string): Promise<void> {
    await once(this.server.listen(address), 'listening')
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy()
    if (this.server.listening) await new Promise((resolve) => this.server.close(resolve))
  }

  private serve(socket: Socket): void {
    this.sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => {
      this.sockets.delete(socket)
      this.shown = undefined
    })
    let received = Buffer.alloc(0)
    socket.on('data', (data) => {
      received = Buffer.concat([received, data])
      while (received.length >= 8 && received.length >= 8 + received.readUInt32LE(4)) {
        const end = 8 + received.readUInt32LE(4)
        const message = JSON.parse(received.toString('utf8', 8, end))
        const kind = received.readUInt32LE(0)
        received = received.subarray(end)
        this.answer(socket, kind, message)
      }
    })
  }

  private answer(socket: Socket, kind: number, message: Record<string, unknown>): void {
    if (kind === 0) {
      this.hellos.push(message)
      send(socket, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } })
      return
    }
    const { activity } = message.args as { activity: Activity }
    this.shown = activity
    this.asked.push(activity)
    const name = this.hasOwnTitles ? (activity.name ?? 'LitePulse') : 'LitePulse'
    send(socket, { cmd: message.cmd, evt: null, nonce: message.nonce, data: { ...activity, name } })
  }
}

/** In two pieces, because that can happen to any message. */
function send(socket: Socket, content: unknown): void {
  const text = Buffer.from(JSON.stringify(content))
  const header = Buffer.alloc(8)
  header.writeUInt32LE(1, 0)
  header.writeUInt32LE(text.length, 4)
  socket.write(header.subarray(0, 6))
  setTimeout(() => socket.write(Buffer.concat([header.subarray(6), text])), 20)
}
