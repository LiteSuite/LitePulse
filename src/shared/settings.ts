import { z } from 'zod'
import { GAMES, type GameId } from './games.ts'

const autoClipSchema = z.object({
  enabled: z.boolean().default(true),
  goals: z.boolean().default(true),
  saves: z.boolean().default(true),
  kills: z.boolean().default(true),
  /** Only clip kills that come in streaks of at least this many. */
  minKills: z.number().int().min(1).max(5).default(2),
  headshotsOnly: z.boolean().default(false),
  /** Kills this many seconds apart, or less, belong to the same streak. */
  streakGap: z.number().int().min(3).max(60).default(15),
  achievements: z.boolean().default(true),
  demolitions: z.boolean().default(false),
  deaths: z.boolean().default(false),
  assists: z.boolean().default(false),
  /** Winning a match, or being knocked out of it. */
  matchEnds: z.boolean().default(true),
  roundsWon: z.boolean().default(false),
  roundsLost: z.boolean().default(false),
  tasks: z.boolean().default(true),
  secondsBefore: z.number().int().min(2).max(60).default(8),
  secondsAfter: z.number().int().min(1).max(60).default(5),
  /** Neighbouring moments share a clip as long as it stays under this many seconds. */
  maxLength: z.number().int().min(15).max(300).default(60),
})

const gameSchema = z.object({
  /** Record whenever this game is open. */
  record: z.boolean().default(true),
  /** Keep the whole session after the game closes, or only the clips made from it. */
  keepRecording: z.boolean().default(true),
  /** Leaves out the time when the player is away. */
  pauseWhenIdle: z.boolean().default(true),
  /** Leaves out what is left and right of a 16:9 picture in the middle of a wider screen. */
  cropSides: z.boolean().default(true),
  /** Left out until the player decides, see `showsOverlay`. */
  showOverlay: z.boolean().optional(),
  autoClip: autoClipSchema.prefault({}),
})

/** Something about each game, as far as it is known. */
const perGame = <Value extends z.ZodType>(value: Value) =>
  z.object({
    valorant: value.optional(),
    cs2: value.optional(),
    tarkov: value.optional(),
    overwatch: value.optional(),
    siege: value.optional(),
    fortnite: value.optional(),
    deadlock: value.optional(),
    league: value.optional(),
    tft: value.optional(),
    rocketleague: value.optional(),
    minecraft: value.optional(),
    aimlabs: value.optional(),
  })

/** What the window can be colored with, see `app.css`. */
export const COLORS = ['lavender', 'sky', 'mint', 'peach', 'rose', 'graphite', 'mono'] as const

export const settingsSchema = z.object({
  /** Where recordings and clips are kept. Empty until the app picks the Videos folder. */
  libraryFolder: z.string().default(''),
  storageCapGB: z.number().int().min(1).max(20_000).default(50),
  /** When the cap is reached, delete full recordings before any clip. */
  recordingsFirst: z.boolean().default(false),
  /** After how many days clips and recordings are deleted. With 0, they stay. */
  keepClipsDays: z.number().int().min(0).default(0),
  keepRecordingsDays: z.number().int().min(0).default(0),

  maxHeight: z
    .union([z.literal(720), z.literal(1080), z.literal(1440), z.literal(2160)])
    .default(1080),
  fps: z.union([z.literal(30), z.literal(60), z.literal(120)]).default(60),
  quality: z.enum(['small', 'balanced', 'high']).default('balanced'),
  /** "auto" goes by the version of Windows, see `chooseSource`. */
  captureMethod: z.enum(['auto', 'window', 'screen']).default('auto'),
  recordSound: z.boolean().default(true),
  /** Whether the game itself is heard, if `recordSound` is on. */
  recordGameSound: z.boolean().default(true),
  /** Apps whose sound isn't recorded, such as "spotify". See `SoundApp`. */
  leftOutApps: z.array(z.string().max(260)).default([]),
  recordMicrophone: z.boolean().default(false),

  /** Saves the last few seconds of play as a clip. Empty turns it off. */
  clipHotkey: z.string().max(40).default('F8'),
  clipHotkeySeconds: z.number().int().min(5).max(300).default(30),
  /** Starts and stops a recording of the whole screen. Empty turns it off. */
  desktopHotkey: z.string().max(40).default('Ctrl+F8'),
  playSounds: z.boolean().default(true),

  /** The largest file that the player can send there. */
  discordLimitMB: z
    .union([z.literal(10), z.literal(20), z.literal(50), z.literal(1000)])
    .default(20),

  /** Lets the player's friends on Discord see which game is being recorded. */
  showOnDiscord: z.boolean().default(true),

  startWithWindows: z.boolean().default(true),
  autoUpdate: z.boolean().default(true),
  /** Tells the player on top of a game that its recording has started, or that there is a clip. */
  showOverlay: z.boolean().default(true),
  /** "system" follows Windows. */
  theme: z.enum(['light', 'dark', 'system']).default('light'),
  color: z.enum(COLORS).default('lavender'),

  /** The games that the player has downloaded. */
  games: perGame(gameSchema).default({}),
  /** When each game was last opened, downloaded or not. In milliseconds since 1970. */
  lastPlayed: perGame(z.number()).default({}),
})

export type Settings = z.infer<typeof settingsSchema>
export type Color = Settings['color']
export type AutoClipRules = z.infer<typeof autoClipSchema>
export type GameSettings = z.infer<typeof gameSchema>

/** Whether the overlay may be on top of a game, if it isn't turned off for all of them. */
export function showsOverlay(game: GameId, settings: GameSettings | undefined): boolean {
  return settings?.showOverlay ?? !GAMES[game].isOverlayUnclear
}

/** What each game starts with once the player has downloaded it. */
export const DEFAULT_GAME_SETTINGS: Record<GameId, GameSettings> = {
  valorant: gameSchema.parse({}),
  cs2: gameSchema.parse({}),
  // There are only a few kills in a raid, and often one at a time. It's the same in Fortnite.
  tarkov: gameSchema.parse({ autoClip: { minKills: 1 } }),
  overwatch: gameSchema.parse({}),
  siege: gameSchema.parse({}),
  fortnite: gameSchema.parse({ autoClip: { minKills: 1 } }),
  deadlock: gameSchema.parse({}),
  league: gameSchema.parse({}),
  tft: gameSchema.parse({}),
  rocketleague: gameSchema.parse({}),
  // There is nothing else to clip but achievements, and some deaths are worth it.
  minecraft: gameSchema.parse({ autoClip: { deaths: true } }),
  // Most of the time, nobody needs a clip of every task. And nothing happens before one.
  aimlabs: gameSchema.parse({ autoClip: { enabled: false, secondsBefore: 3 } }),
}
