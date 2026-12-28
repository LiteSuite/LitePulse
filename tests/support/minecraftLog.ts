import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const two = (value: number) => `${value}`.padStart(2, '0')

/** Writes a log like Minecraft. */
export class MinecraftLog {
  private readonly file: string

  /** @param home The player's folder on the computer. */
  constructor(home: string, folder = 'AppData/Roaming/.minecraft') {
    this.file = join(home, folder, 'logs/latest.log')
    mkdirSync(dirname(this.file), { recursive: true })
  }

  /** The game has just been opened. */
  start(player = 'Steve_1'): void {
    writeFileSync(this.file, '')
    this.add('Datafixer Bootstrap/INFO', '188 Datafixer optimizations took 93 milliseconds')
    this.add('Render thread/INFO', `Setting user: ${player}`)
  }

  /** Something that appears in the chat. */
  chat(message: string, time?: Date): void {
    this.add('Render thread/INFO', `[System] [CHAT] ${message}`, time)
  }

  add(source: string, message: string, time = new Date()): void {
    const clock = [time.getHours(), time.getMinutes(), time.getSeconds()].map(two).join(':')
    this.write(`[${clock}] [${source}]: ${message}\r\n`)
  }

  write(text: string): void {
    appendFileSync(this.file, text)
  }
}
