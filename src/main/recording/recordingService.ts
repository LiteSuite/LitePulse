import { statfs } from 'node:fs/promises'
import { countEvents } from '../../shared/events.ts'
import { type GameId, nameOf } from '../../shared/games.ts'
import type { Video } from '../../shared/library.ts'
import { DEFAULT_GAME_SETTINGS, type Settings } from '../../shared/settings.ts'
import type { RecorderStatus } from '../../shared/status.ts'
import { GIGABYTE } from '../../shared/storage.ts'
import { type CaptureSource, fitInside, type Size, sidesOf } from '../ffmpeg/capture.ts'
import { SOFTWARE_ENCODER } from '../ffmpeg/encoders.ts'
import { EMPTY_PACK, type GamePack } from '../games/detector.ts'
import type { SourceSettings } from './chooseSource.ts'
import { LiveRecording, type RecordingResult, type RecordingTools } from './liveRecording.ts'
import type { SoundSource } from './recorder.ts'
import type { FindDesktop, FindGames, GameWindow, RunningGame } from './runningGame.ts'

export interface ServiceOptions {
  findGames: FindGames
  findDesktop: FindDesktop
  /** Picks what to record, given how often recording this game has failed already. */
  chooseSource: (window: GameWindow, settings: SourceSettings, failures: number) => CaptureSource
  settings: () => Settings
  /** For how many seconds the player hasn't touched the mouse or the keyboard. */
  idleTime: () => number
  /** After how many seconds a player is away. */
  idleAfter?: number
  loadPack: (game: GameId) => Promise<GamePack>
  /** Waits until it is known what the graphics card can do, and the library is open. */
  tools: () => Promise<Pick<RecordingTools, 'ffmpeg' | 'scaler' | 'encoder' | 'library' | 'log'>>
  /** Called before each recording, and returns what to listen to. */
  chooseSound: (gameProcess: number | undefined) => SoundSource | undefined
  onStatus: () => void
  /** Called when a game has been opened, even if it isn't recorded. */
  onLaunched: (game: GameId) => void
  /** Called when the recording of a newly launched game has started, or one of the desktop. */
  onStarted: (game: GameId | undefined, window: GameWindow) => void
  /** Called when a clip that the player asked for with `clipNow` is ready. */
  onClipSaved: (clip: Video) => void
  /** Called when a game has ended and all its clips are ready. */
  onFinished: (result: RecordingResult) => void
  /** Called when there is no way to tell what happens in the game that is being recorded. */
  onBlind: (game: GameId, error: unknown) => void
  /** Called for anything else that the player should know about. */
  onProblem: (message: string, error?: unknown) => void
}

const LOOK_INTERVAL = 2000
/** During a pause, every moment counts once the player is back. */
const WAKE_INTERVAL = 250
/** Moving the mouse all the time in another window is no reason to look. In seconds. */
const WAKE_AFTER = 5
/** Long enough to watch the others until the next round. In seconds. */
const IDLE_AFTER = 180
const STORAGE_INTERVAL = 10_000
/** A recording needs this much space on the disk to start, and stops at half of it. */
const FREE_SPACE = 2 * GIGABYTE
/** A recording that ends by itself this soon counts as a failure. In milliseconds. */
const EARLY_END = 10_000

/** How often to try to go on with a recording before a new one is worth a try. */
const RESUME_ATTEMPTS = 3
/** While a game changes its mode, its window can be hidden briefly. */
const MISSED_LOOKS = 2

/**
 * For how many looks a window has to have a new size before the recording follows it. When the
 * player comes back to the game from another window, it can take a moment to get its size back.
 */
const RESIZED_LOOKS = 3
/**
 * For how long a recording in which nothing has happened yet can start over, if the game gets
 * another shape. That is common while it starts and in its settings. In milliseconds.
 */
const START_OVER = 120_000

/** How often to try to record the desktop. */
const DESKTOP_ATTEMPTS = 3
/** No program has this number. */
const DESKTOP = -1
/** The player decides when it is recorded, and there is nothing to find. */
const DESKTOP_RULES = {
  keepRecording: true,
  cropSides: false,
  autoClip: { ...DEFAULT_GAME_SETTINGS.valorant.autoClip, enabled: false },
}

/** What the service remembers about a game for as long as it is open. */
interface Launch {
  processId?: number
  game?: GameId
  /** The player stopped the recording, so the game is left alone until its next launch. */
  isStopped: boolean
  hasStarted: boolean
  failures: number
  retryAt: number
}

/** Watches for games and records them from start to end, one at a time. */
export class RecordingService {
  private readonly options: ServiceOptions
  private timers: NodeJS.Timeout[] = []
  private looking: Promise<void> | undefined
  /** The games that were open at the last look, recorded or not. */
  private open: RunningGame[] = []
  private launch: Launch = newLaunch()
  /** Set while the player wants a recording of the desktop. Games have to wait for that. */
  private desktop: { running: RunningGame; launchBefore: Launch } | undefined
  private isStarting = false
  private current:
    | {
        recording: LiveRecording
        processId: number
        window: GameWindow
        source: CaptureSource
        /** When the recorder was started last, in milliseconds since 1970. */
        startedAt: number
        /** How often going on has failed in a row. */
        failures: number
        isCropped: boolean
        /** When the player last did something in the game, in milliseconds since 1970. */
        activeAt: number
        /** For how many looks the window has been gone. */
        misses: number
        /** For how many looks it has had another size. */
        resized: number
        /** What the log says about it. */
        noted: string
      }
    | undefined
  /** The recordings that have ended, until they are safely in the library. */
  private readonly saving = new Map<LiveRecording, Promise<void>>()
  private storageCheckAt = 0
  private problem: string | undefined

  constructor(options: ServiceOptions) {
    this.options = options
  }

  start(): void {
    let lastIdle = 0
    const wake = () => {
      if (!this.current?.recording.isPaused) return
      const idle = this.options.idleTime()
      if (idle < lastIdle && lastIdle > WAKE_AFTER) this.look()
      lastIdle = idle
    }
    this.timers = [setInterval(() => this.look(), LOOK_INTERVAL), setInterval(wake, WAKE_INTERVAL)]
    this.look()
  }

  /** Stops watching, and waits until everything is safely in the library. */
  async shutDown(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer)
    await this.looking
    this.finish()
    await Promise.all(this.saving.values())
  }

  stopRecording(): void {
    this.launch.isStopped = true
    this.finish()
    this.leaveDesktop()
  }

  /** Records the desktop until the player stops that. The recording of a game goes on instead. */
  recordDesktop(): void {
    if (this.current || this.isStarting || this.desktop) return
    const running = { processId: DESKTOP, window: this.options.findDesktop() }
    this.desktop = { running, launchBefore: this.launch }
    this.launch = newLaunch(running)
    this.problem = undefined
    this.options.onStatus()
    void Promise.resolve(this.looking).then(() => this.look())
  }

  /** Where the recording that is going on shows something. */
  get recordedWindow(): GameWindow | undefined {
    return this.current?.window
  }

  get isOnDesktop(): boolean {
    return this.desktop !== undefined
  }

  /** Goes back to the game that was there before, if it still is. */
  private leaveDesktop(): void {
    if (!this.desktop) return
    this.launch = this.desktop.launchBefore
    this.desktop = undefined
    this.options.onStatus()
  }

  resumeRecording(): void {
    this.launch = { ...this.launch, isStopped: false, failures: 0, retryAt: 0 }
    this.look()
  }

  /** Makes a clip of the last seconds, and tells of which ones. There may be nothing to clip. */
  clipNow(): { game?: GameId; window: GameWindow; seconds: number } | undefined {
    if (!this.current || this.current.recording.isPaused) return undefined
    const { recording, window } = this.current
    const seconds = recording.clipLastSeconds(this.options.settings().clipHotkeySeconds)
    return { game: recording.game, window, seconds }
  }

  get status(): RecorderStatus {
    const { problem, current, launch } = this
    if (current) {
      const { game, since, isPaused, clipCount: clips } = current.recording
      if (isPaused) return { state: 'paused', game, problem }
      const events = Object.fromEntries(countEvents(current.recording.events))
      return { state: 'recording', game, since, events, clips, problem }
    }
    if (this.desktop) return { state: 'starting', problem }
    if (launch.game && this.isStarting) return { state: 'starting', game: launch.game, problem }
    if (launch.game && launch.isStopped) return { state: 'stopped', game: launch.game, problem }
    return { state: this.saving.size > 0 ? 'saving' : 'waiting', problem }
  }

  /** The recording that is going on, or paused. */
  get live(): LiveRecording | undefined {
    return this.current?.recording
  }

  /** The recordings that are being saved. */
  get unsaved(): LiveRecording[] {
    return [...this.saving.keys()]
  }

  isOpen(game: GameId): boolean {
    return this.open.some((running) => running.game === game)
  }

  /** Whether something is recorded or being saved, or a game is open that isn't recorded. */
  get isBusy(): boolean {
    return this.launch.processId !== undefined || this.saving.size > 0
  }

  private look(): void {
    this.looking ??= this.followGame()
      .catch((error) => this.warn("Couldn't check for running games", error))
      .finally(() => {
        this.looking = undefined
      })
  }

  private async followGame(): Promise<void> {
    const games = this.options.findGames()
    const known = this.open.map(({ processId }) => processId)
    const launched = games.filter(({ processId }) => !known.includes(processId))
    this.open = games
    for (const { game } of launched) this.options.onLaunched(game)

    const running = this.desktop?.running ?? this.choose(games)
    if (running?.processId !== this.launch.processId) {
      this.launch = newLaunch(running)
      if (running) this.problem = undefined
      this.options.onStatus()
    }
    if (this.current && this.hasEnded(this.current, running)) this.finish()
    if (this.current && running) await this.noteWindow(this.current, running)
    if (this.current && running) await this.followWindow(this.current, running)
    if (this.current && running) await this.followPlayer(this.current, running)
    if (this.current && Date.now() >= this.storageCheckAt) await this.checkStorage()
    if (!this.current && running?.window && !running.window.isMinimized) {
      await this.record(running, running.window)
    }
  }

  /** Picks the game to follow: one that should be recorded, and rather the same as before. */
  private choose(games: ReturnType<FindGames>): RunningGame | undefined {
    const wanted = games.filter(({ game }) => this.options.settings().games[game]?.record)
    const isSame = ({ processId }: RunningGame) => processId === this.launch.processId
    return wanted.find(isSame) ?? wanted[0] ?? games.find(isSame) ?? games[0]
  }

  /**
   * Whether the game is closed, or the player has removed it. As long as it's open, all of it is
   * one recording. Only a game that gets its real size soon after its launch starts over.
   */
  private hasEnded(current: NonNullable<typeof this.current>, running?: RunningGame): boolean {
    const { game } = current.recording
    if (game && !this.options.settings().games[game]) return true
    if (running?.processId !== current.processId) return true
    const { window } = running
    const isThere = window?.handle === current.window.handle
    current.misses = isThere ? 0 : current.misses + 1
    // A game can also have another size for as long as the player is in another window.
    const { width, height } = current.window.size
    const hasSize = window?.size.width === width && window.size.height === height
    const isResized = window?.isActive && !window.isMinimized && !hasSize
    current.resized = isResized ? current.resized + 1 : 0
    if (!window || current.resized < RESIZED_LOOKS) return false
    const age = Date.now() - current.recording.startedAt
    if (age < EARLY_END && (current.isCropped || !isThere)) return true
    const { events } = current.recording
    return age < START_OVER && events.length === 0 && hasNewShape(current, window)
  }

  /** Writes down what becomes of the window, to find out why a recording looks odd. */
  private async noteWindow(
    current: NonNullable<typeof this.current>,
    { window }: RunningGame,
  ): Promise<void> {
    const now = describe(window)
    if (now === current.noted) return
    current.noted = now
    const { log } = await this.options.tools()
    log?.(`The window of ${nameOf(current.recording.game)}: ${now}`)
  }

  /**
   * Pauses the recording while the game has no window, and finds the new one afterwards. It also
   * does that if the window gets another shape, or if more or less of its sides has to go.
   */
  private async followWindow(
    current: NonNullable<typeof this.current>,
    { window }: RunningGame,
  ): Promise<void> {
    const { recording } = current
    const isGone = current.misses >= MISSED_LOOKS
    const isResized = current.resized >= RESIZED_LOOKS
    if (!isGone && !(isResized && window && isOutdated(current, window))) return
    if (!recording.isPaused) {
      await this.pause(current, isGone ? 'its window is gone' : 'its window has a new size')
    }
    if (!window || window.isMinimized) return
    const { width, height } = current.window.size
    const hasSize = window.size.width === width && window.size.height === height
    if (!hasSize && !isResized) return

    const { chooseSource, settings } = this.options
    const { method } = current.source
    // All parts have to be made in the same way, and their pictures have to be as large.
    const source = chooseSource(
      window,
      {
        ...settings(),
        cropSides: current.isCropped,
        ...(method !== 'input' && { captureMethod: method }),
      },
      this.launch.failures,
    )
    const { capture } = current.source
    const size = 'whole' in current.source ? { capture, whole: current.source.whole } : { capture }
    const inside = pictureInside(current, window)
    current.source = {
      ...source,
      ...size,
      ...(source.method === 'window' && inside && { inside }),
    }
    current.window = window
    current.misses = 0
    current.resized = 0
  }

  private async pause(current: NonNullable<typeof this.current>, reason: string): Promise<void> {
    const { log } = await this.options.tools()
    log?.(`Paused ${nameOf(current.recording.game)}, because ${reason}`)
    try {
      await current.recording.pause()
    } catch (error) {
      log?.(`Pausing failed. ${error}`)
      if (this.current === current) this.finish()
    }
  }

  /** What is recorded can end before the game does, such as when it changes its mode. */
  private watchEnd(current: NonNullable<typeof this.current>): void {
    const { launch } = this
    current.startedAt = Date.now()
    current.recording.ended.then(async ({ wasStopped, log }) => {
      if (this.current !== current || wasStopped) return
      const isEarly = Date.now() - current.startedAt < EARLY_END
      current.failures = isEarly ? current.failures + 1 : 0
      const isFirst = Date.now() - current.recording.startedAt < EARLY_END
      if (isFirst || current.failures >= RESUME_ATTEMPTS) {
        this.finish()
        this.countFailure(launch, log)
        return
      }
      await this.pause(current, 'there is no picture')
      this.look()
    })
  }

  /** Pauses the recording while the player is away, and goes on when they are back. */
  private async followPlayer(
    current: NonNullable<typeof this.current>,
    { processId, window }: RunningGame,
  ): Promise<void> {
    const { chooseSound, idleTime, idleAfter = IDLE_AFTER } = this.options
    const { recording } = current
    // What the player does in other windows doesn't count.
    if (window?.isActive) {
      current.activeAt = Math.max(current.activeAt, Date.now() - idleTime() * 1000)
    }
    const activeAt = Math.max(current.activeAt, recording.lastEventAt)
    const { game } = recording
    const { pauseWhenIdle } = (game && this.options.settings().games[game]) ?? {}
    const isAway = pauseWhenIdle && Date.now() - activeAt >= idleAfter * 1000
    if (isAway && !recording.isPaused) return recording.pause(activeAt)
    if (isAway || !recording.isPaused || !window || window.isMinimized) return
    // The game may not have its size back yet, see `RESIZED_LOOKS`.
    if (current.resized > 0 && isOutdated(current, window)) return
    if (window.handle !== current.window.handle || this.current !== current) return

    const { launch } = this
    try {
      await recording.resume(chooseSound(game && processId), current.source)
      this.watchEnd(current)
    } catch (error) {
      if (this.current !== current || ++current.failures < RESUME_ATTEMPTS) return
      this.finish()
      this.countFailure(launch, error)
    }
  }

  private async record({ game, processId }: RunningGame, window: GameWindow): Promise<void> {
    const { chooseSource, chooseSound, loadPack, tools } = this.options
    const { onBlind, onProblem, onStatus, onStarted, onClipSaved } = this.options
    const { launch } = this
    const settings = this.options.settings()
    const own = game && settings.games[game]
    if (launch.isStopped || Date.now() < launch.retryAt || (game && !own?.record)) return
    const rules = own || DESKTOP_RULES
    const isWhole = !game && ({ captureMethod: 'screen' } as const)

    this.isStarting = true
    onStatus()
    try {
      const [found, pack] = await Promise.all([tools(), game ? loadPack(game) : EMPTY_PACK])
      if ((await freeSpace(found.library.folder)) < FREE_SPACE) {
        launch.retryAt = Date.now() + 60_000
        this.warn('Not enough disk space. Free up at least 2 GB to record.')
        this.leaveDesktop()
        return
      }
      found.log?.(`Recording ${nameOf(game)}, ${window.size.width}x${window.size.height}`)
      const { cropSides: isCropped } = rules
      const wanted = { ...settings, ...isWhole, cropSides: isCropped }
      const source = chooseSource(window, wanted, launch.failures)
      const recording = await LiveRecording.start(game, source, {
        ...found,
        // By the third attempt the graphics card may be to blame.
        ...(launch.failures >= 2 && { scaler: 'cpu', encoder: SOFTWARE_ENCODER }),
        pack,
        settings,
        sound: chooseSound(game && processId),
        rules: () => (game && this.options.settings().games[game]) ?? rules,
        onChange: onStatus,
        onClipSaved,
        onBlind: (error) => game && onBlind(game, error),
        onProblem,
      })
      const now = Date.now()
      const counts = { failures: 0, misses: 0, resized: 0 }
      const noted = describe(window)
      const times = { startedAt: now, activeAt: now }
      const running = { recording, processId, window, source, isCropped, noted }
      this.current = { ...running, ...times, ...counts }
      this.problem = undefined
      if (!launch.hasStarted && !launch.isStopped) onStarted(game, window)
      launch.hasStarted = true
      this.watchEnd(this.current)
      if (launch.isStopped) this.finish()
    } catch (error) {
      this.countFailure(launch, error)
    } finally {
      this.isStarting = false
      onStatus()
    }
  }

  private countFailure(launch: Launch, reason: unknown): void {
    launch.failures++
    launch.retryAt = Date.now() + Math.min(60_000, 3000 * launch.failures)
    // Once can happen, for example when the game has just closed its window.
    if (launch.failures > 1) {
      const isDesktop = launch.processId === DESKTOP
      this.warn(isDesktop ? "Couldn't record your desktop" : "Couldn't record your game", reason)
    }
    // Nobody would expect it to start by itself much later.
    if (launch === this.launch && launch.failures >= DESKTOP_ATTEMPTS) this.leaveDesktop()
  }

  /** Lets the recording complete in the background, so that a new one can start right away. */
  private finish(): void {
    const recording = this.current?.recording
    if (!recording) return
    this.current = undefined
    const saving = recording
      .finish()
      .then(this.options.onFinished)
      .catch((error) => this.warn("Couldn't save your last recording", error))
      .finally(() => {
        this.saving.delete(recording)
        this.options.onStatus()
      })
    this.saving.set(recording, saving)
    this.options.onStatus()
  }

  /** Makes room while the recording grows, and stops it before the disk is full. */
  private async checkStorage(): Promise<void> {
    this.storageCheckAt = Date.now() + STORAGE_INTERVAL
    const { library } = await this.options.tools()
    const recording = this.current?.recording
    if (recording) await library.measure(recording.videoId, recording.files)
    if ((await freeSpace(library.folder)) >= FREE_SPACE / 2) return
    this.stopRecording()
    this.warn('Recording stopped because your disk is almost full')
  }

  /** Shows a problem until it is solved or a game is launched. */
  private warn(message: string, error?: unknown): void {
    if (this.problem === message) return
    this.problem = message
    this.options.onProblem(message, error)
    this.options.onStatus()
  }
}

/** What is known about the picture of a game that is being recorded. */
interface Picture {
  window: GameWindow
  source: CaptureSource
  isCropped: boolean
}

/** How large the window's picture is in the recording, if it doesn't fill it. */
function pictureInside({ source, isCropped }: Picture, { size }: GameWindow): Size | undefined {
  // The screen always has the same shape.
  if (source.method === 'screen') return
  const { width, height } = size
  const sides = isCropped ? sidesOf(size) : 0
  return fitInside({ width: width - 2 * sides, height }, source.capture)
}

function hasNewShape(picture: Picture, window: GameWindow): boolean {
  const before = pictureInside(picture, picture.window)
  const after = pictureInside(picture, window)
  return before?.width !== after?.width || before?.height !== after?.height
}

/** Whether what is recorded of the window has to change, now that it has another size. */
function isOutdated(picture: Picture, window: GameWindow): boolean {
  const { size } = picture.window
  const hasOtherSides = picture.isCropped && sidesOf(window.size) !== sidesOf(size)
  return hasOtherSides || hasNewShape(picture, window)
}

function describe(window: GameWindow | undefined): string {
  if (!window) return 'gone'
  const { size, isMinimized, isActive } = window
  if (isMinimized) return 'minimized'
  return `${size.width}x${size.height}${isActive ? '' : ', in the background'}`
}

function newLaunch(running?: RunningGame): Launch {
  const { processId, game } = running ?? {}
  return { processId, game, isStopped: false, hasStarted: false, failures: 0, retryAt: 0 }
}

async function freeSpace(folder: string): Promise<number> {
  const { bavail, bsize } = await statfs(folder)
  return bavail * bsize
}
