import type { GameEventKind } from './events.ts'

/** The games that LitePulse supports. The player downloads what is needed for each of them. */
export const GAME_IDS = [
  'valorant',
  'cs2',
  'tarkov',
  'overwatch',
  'siege',
  'fortnite',
  'deadlock',
  'league',
  'tft',
  'rocketleague',
  'minecraft',
  'aimlabs',
] as const

export type GameId = (typeof GAME_IDS)[number]

export interface Game {
  name: string
  /** What players also call it, or what it used to be called. */
  nickname?: string
  /** The program that runs while the game is open. */
  process: string
  /** What that is called with other settings for the graphics. */
  otherProcesses?: string[]
  /** What the title of its window looks like, if other programs run under the same name. */
  title?: RegExp
  /** The program in its folder that starts it, and has its icon. */
  starter: string
  /** What Windows calls the program that starts it, if that isn't the name of the game. */
  launcher?: string
  /** What Riot calls the game in its own files. */
  riotId?: string
  /** The number of the game on Steam, if it is there. */
  steamId?: number
  /** What Epic calls the game in its own files. */
  epicId?: string
  /** Whether LitePulse hasn't been tried much with this game. */
  isBeta: boolean
  /** What LitePulse can find in this game. */
  detects: GameEventKind[]
  /** The same in words. */
  finds: string
  /** What the player has to do for that. */
  hint?: string
  /** What it counts while recording, by the name of the number. */
  counts: Record<string, GameEventKind[]>
  hasHeadshots: boolean
  /** What one kill, two kills and so on are called, if the game has its own names for that. */
  streaks?: string[]
  /** Where the overlay goes. Riot doesn't want the maps in its games to be covered. */
  overlayCorner: 'top left' | 'bottom right'
  /**
   * Set if its anti-cheat is strict, and its maker doesn't say whether other programs may show
   * something on top of the game. The overlay is off then, until the player turns it on.
   */
  isOverlayUnclear?: true
  /** What the maker of the game wants its players to read. */
  notice: string
}

const RIOT_NOTICE =
  "LitePulse isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc."

export const GAMES: Record<GameId, Game> = {
  valorant: {
    name: 'VALORANT',
    process: 'VALORANT-Win64-Shipping.exe',
    starter: 'VALORANT.exe',
    riotId: 'valorant.live',
    isBeta: false,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: true,
    overlayCorner: 'bottom right',
    notice: RIOT_NOTICE,
  },
  cs2: {
    name: 'Counter-Strike 2',
    nickname: 'CS2',
    process: 'cs2.exe',
    starter: 'game/bin/win64/cs2.exe',
    steamId: 730,
    isBeta: true,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: true,
    overlayCorner: 'bottom right',
    notice:
      "LitePulse isn't endorsed by or affiliated with Valve. Counter-Strike is a trademark of Valve Corporation.",
  },
  tarkov: {
    name: 'Escape from Tarkov',
    nickname: 'EFT',
    process: 'EscapeFromTarkov.exe',
    starter: 'EscapeFromTarkov.exe',
    steamId: 3932890,
    isBeta: true,
    detects: ['kill', 'death'],
    finds: 'kills and deaths',
    hint: "After each raid, look through your whole kill list. That's how LitePulse finds your kills.",
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'bottom right',
    isOverlayUnclear: true,
    notice:
      "LitePulse isn't endorsed by or affiliated with Battlestate Games. Escape from Tarkov is a trademark of its owner.",
  },
  overwatch: {
    name: 'Overwatch',
    nickname: 'Overwatch 2',
    process: 'Overwatch.exe',
    starter: 'Overwatch Launcher.exe',
    steamId: 2357570,
    isBeta: true,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'bottom right',
    isOverlayUnclear: true,
    notice:
      "LitePulse isn't endorsed by or affiliated with Blizzard Entertainment. Overwatch is a trademark of Blizzard Entertainment, Inc.",
  },
  siege: {
    name: 'Rainbow Six Siege',
    nickname: 'R6',
    process: 'RainbowSix.exe',
    otherProcesses: ['RainbowSix_DX11.exe', 'RainbowSix_Vulkan.exe'],
    starter: 'RainbowSix.exe',
    launcher: "Tom Clancy's Rainbow Six Siege",
    steamId: 359550,
    isBeta: true,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'bottom right',
    isOverlayUnclear: true,
    notice:
      "LitePulse isn't endorsed by or affiliated with Ubisoft. Tom Clancy's Rainbow Six Siege is a trademark of Ubisoft Entertainment.",
  },
  fortnite: {
    name: 'Fortnite',
    process: 'FortniteClient-Win64-Shipping.exe',
    starter: 'FortniteGame/Binaries/Win64/FortniteClient-Win64-Shipping.exe',
    epicId: 'Fortnite',
    isBeta: true,
    detects: ['kill', 'death'],
    finds: 'kills and deaths',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'top left',
    isOverlayUnclear: true,
    notice:
      "LitePulse isn't endorsed by or affiliated with Epic Games. Fortnite is a trademark of Epic Games, Inc.",
  },
  deadlock: {
    name: 'Deadlock',
    process: 'deadlock.exe',
    starter: 'game/bin/win64/deadlock.exe',
    steamId: 1422450,
    isBeta: true,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'top left',
    notice:
      "LitePulse isn't endorsed by or affiliated with Valve. Deadlock is a trademark of Valve Corporation.",
  },
  league: {
    name: 'League of Legends',
    nickname: 'LoL',
    process: 'League of Legends.exe',
    starter: 'LeagueClient.exe',
    riotId: 'league_of_legends.live',
    isBeta: true,
    detects: ['kill', 'death', 'assist'],
    finds: 'kills, deaths and assists',
    counts: { Kills: ['kill'], Deaths: ['death'] },
    hasHeadshots: false,
    streaks: ['Kill', 'Double kill', 'Triple kill', 'Quadra kill', 'Pentakill'],
    overlayCorner: 'top left',
    notice: RIOT_NOTICE,
  },
  tft: {
    name: 'Teamfight Tactics',
    nickname: 'TFT',
    process: 'TFTClient-Win64-Shipping.exe',
    starter: 'TFTClient.exe',
    isBeta: true,
    detects: ['victory', 'knockout', 'win', 'loss'],
    finds: 'won and lost rounds, and the end of the match',
    counts: { Won: ['win', 'victory'], Lost: ['loss', 'knockout'] },
    hasHeadshots: false,
    overlayCorner: 'top left',
    notice: RIOT_NOTICE,
  },
  rocketleague: {
    name: 'Rocket League',
    nickname: 'RL',
    process: 'RocketLeague.exe',
    starter: 'Binaries/Win64/RocketLeague.exe',
    steamId: 252950,
    epicId: 'Sugar',
    isBeta: true,
    detects: ['goal', 'save', 'assist', 'demolition', 'victory'],
    finds: 'goals, saves and assists',
    counts: { Goals: ['goal'], Saves: ['save'] },
    hasHeadshots: false,
    overlayCorner: 'top left',
    notice:
      "LitePulse isn't endorsed by or affiliated with Psyonix or Epic Games. Rocket League is a trademark of Psyonix LLC.",
  },
  minecraft: {
    name: 'Minecraft',
    nickname: 'Java Edition',
    // Runs everything that is written in Java, such as servers and some of the launchers.
    process: 'javaw.exe',
    title: /^(?!Minecraft (server|launcher)\b).*\bMinecraft\b|^(Lunar|Badlion) Client\b/i,
    starter: 'MinecraftLauncher.exe',
    launcher: 'Minecraft Launcher',
    isBeta: true,
    detects: ['achievement', 'death'],
    finds: 'achievements and deaths',
    hint: 'Works with Java Edition, as long as the game is in English',
    counts: { Achievements: ['achievement'], Deaths: ['death'] },
    hasHeadshots: false,
    overlayCorner: 'bottom right',
    notice:
      'NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.',
  },
  aimlabs: {
    name: 'Aimlabs',
    nickname: 'Aim Lab',
    process: 'AimLab_tb.exe',
    starter: 'AimLab_tb.exe',
    steamId: 714010,
    isBeta: true,
    detects: ['task'],
    finds: 'the start and end of each task',
    counts: { Tasks: ['task'] },
    hasHeadshots: false,
    overlayCorner: 'bottom right',
    notice:
      "LitePulse isn't endorsed by or affiliated with Statespace. Aimlabs is a trademark of State Space Labs, Inc.",
  },
}

/** What a video is called at first. Without a game, it shows the desktop. */
export const nameOf = (game?: GameId) => (game ? GAMES[game].name : 'Desktop')
