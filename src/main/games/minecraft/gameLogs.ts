import { closeSync, globSync, openSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { GameEvent } from '../../../shared/events.ts'
import type { EventDetector, RgbImage } from '../detector.ts'
import { readMessage } from './messages.ts'

/** Where the launchers keep the logs of the game, going by the player's folder. */
const PLACES = [
  'AppData/Roaming/.minecraft/logs',
  'AppData/Roaming/PrismLauncher/instances/*/{minecraft,.minecraft}/logs',
  'AppData/Roaming/ModrinthApp/profiles/*/logs',
  'curseforge/minecraft/Instances/*/logs',
  '.lunarclient/offline/*/logs',
  '.lunarclient/profiles/*/*/logs',
]

/** How often to look for logs that weren't there before. In seconds. */
const SEARCH_INTERVAL = 10
/** The game writes something now and then. Without that for this long, it isn't one of these. */
const SILENCE = 300
/** The player's name is near the beginning, but many mods can have a lot to say before that. */
const MAX_START = 4 * 1024 ** 2
/** Longer lines are of no interest. */
const MAX_LINE = 10_000

/** The game and its server can both write the same message. In seconds. */
const SAME_MESSAGE = 3
/** The times in a log are only exact to the second, so now is better until this long ago. */
const RECENT = 3
const DAY = 24 * 60 * 60

/** Finds achievements and deaths in the log that Minecraft writes. */
export class GameLogs implements EventDetector {
  private readonly home: string
  private readonly files = new Map<string, LogFile>()
  private searchAt = 0
  private startedAt: number | undefined
  private now = 0

  /** @param home The player's folder on the computer. */
  constructor(home = homedir()) {
    this.home = home
  }

  look(_image: RgbImage, _time: number, now: number): GameEvent[] {
    const isFirst = this.startedAt === undefined
    this.startedAt ??= now
    this.now = now
    if (now >= this.searchAt) {
      this.searchAt = now + SEARCH_INTERVAL
      for (const place of PLACES) {
        for (const file of globSync(`${place}/latest.log`, { cwd: this.home })) {
          if (this.files.has(file)) continue
          this.files.set(file, new LogFile(join(this.home, file), !isFirst))
        }
      }
    }
    return [...this.files.values()].flatMap((file) => file.look(now))
  }

  flush(): GameEvent[] {
    const events = [...this.files.values()].flatMap((file) => file.look(this.now))
    const files = [...this.files.values()]
    const used = files.filter((file) => file.hasGrown)
    const isSilent = this.now - (this.startedAt ?? this.now) > SILENCE
    if (files.length === 0 || (used.length === 0 && isSilent)) {
      throw new Error(`Minecraft has written no log in ${this.home}`)
    }
    if (used.length > 0 && used.every(({ player }) => !player)) {
      throw new Error("The log of Minecraft doesn't say who the player is")
    }
    return events
  }
}

/** The log of one installation. A new one takes its place whenever the game starts. */
class LogFile {
  /** What the player is called in the game. */
  player: string | undefined
  hasGrown = false

  private readonly file: string
  /** How much of it has been read. */
  private position = 0
  /** The end of what was read, if that wasn't a whole line. */
  private rest = Buffer.alloc(0)
  private last: { message: string; time: number } | undefined

  constructor(file: string, isNew: boolean) {
    this.file = file
    if (isNew) return
    // What is in there happened before the recording.
    this.position = this.size
    const start = this.read(0, Math.min(this.position, MAX_START))
    for (const line of start.toString().split('\n')) this.findPlayer(line)
  }

  look(now: number): GameEvent[] {
    const { size } = this
    if (size < this.position) {
      this.position = 0
      this.rest = Buffer.alloc(0)
    }
    if (size === this.position) return []
    const added = this.read(this.position, size)
    if (added.length === 0) return []
    this.hasGrown = true
    this.position += added.length
    const text = Buffer.concat([this.rest, added])
    const end = text.lastIndexOf('\n') + 1
    this.rest = text.length - end > MAX_LINE ? Buffer.alloc(0) : text.subarray(end)
    return text
      .toString('utf8', 0, end)
      .split(/\r?\n/)
      .flatMap((line) => this.readLine(line, now))
  }

  private readLine(line: string, now: number): GameEvent[] {
    this.findPlayer(line)
    // "[20:15:04] [Render thread/INFO]: [System] [CHAT] Steve drowned", or with the date and
    // more in front of the message, depending on the mods. The game has its own server for
    // playing alone, which writes that too.
    const [, h, m, s, where, chat] =
      line.match(/^\[(?:\S+ )?(\d\d):(\d\d):(\d\d)[^\]]*\] (.*?\]: )(.*)$/) ?? []
    if (!this.player || !chat || line.length > MAX_LINE) return []
    const [, written = where.includes('Server thread/INFO') ? chat : undefined] =
      chat.match(/\[CHAT\] (.*)$/) ?? []
    const message = written?.replace(/§./g, '').trim()
    const event = message && readMessage(message, this.player)
    if (!event) return []

    const time = now - ageOf(Number(h) * 3600 + Number(m) * 60 + Number(s))
    const { last } = this
    if (last?.message === message && Math.abs(time - last.time) < SAME_MESSAGE) return []
    this.last = { message, time }
    return time < 0 ? [] : [{ ...event, time }]
  }

  private findPlayer(line: string): void {
    this.player = line.match(/\]: Setting user: (\w+)/)?.[1] ?? this.player
  }

  private get size(): number {
    return statSync(this.file, { throwIfNoEntry: false })?.size ?? 0
  }

  private read(from: number, to: number): Buffer {
    const bytes = Buffer.alloc(to - from)
    if (bytes.length === 0) return bytes
    try {
      const file = openSync(this.file, 'r')
      try {
        return bytes.subarray(0, readSync(file, bytes, 0, bytes.length, from))
      } finally {
        closeSync(file)
      }
    } catch {
      // The game is just about to start a new one.
      return bytes.subarray(0, 0)
    }
  }
}

/** How long ago some time of the day was, in seconds. That time is in seconds as well. */
function ageOf(time: number): number {
  const date = new Date()
  const now = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  const age = (((now - time) % DAY) + DAY) % DAY
  // A clock can be set back a little while the game is running.
  return age <= RECENT || age > DAY - 60 ? 0 : age
}
