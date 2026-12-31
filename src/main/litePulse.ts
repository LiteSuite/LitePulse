import { rm } from 'node:fs/promises'
import { homedir, uptime } from 'node:os'
import { join } from 'node:path'
import packFiles from 'virtual:game-packs'
import {
  app,
  type BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Notification,
  nativeImage,
  nativeTheme,
  net,
  screen,
  shell,
} from 'electron'
import icon from '../../resources/icon.png?asset'
import type { ApiHandlers, AppState, HotkeyName, Messages, SavingVideo } from '../shared/api.ts'
import { GAME_IDS, GAMES, type GameId, nameOf } from '../shared/games.ts'
import type { Video } from '../shared/library.ts'
import {
  DEFAULT_GAME_SETTINGS,
  type Settings,
  settingsSchema,
  showsOverlay,
} from '../shared/settings.ts'
import type { SoundInput, SoundProblem } from '../shared/status.ts'
import { storageRules } from '../shared/storage.ts'
import { DiscordStatus } from './discord.ts'
import { ENCODER_NAMES, type Encoder, findEncoder, SOFTWARE_ENCODER } from './ffmpeg/encoders.ts'
import { Ffmpeg } from './ffmpeg/ffmpeg.ts'
import { ffmpegPath } from './ffmpeg/path.ts'
import { findScaler, type Scaler } from './ffmpeg/scalers.ts'
import { EMPTY_PACK, type GamePack } from './games/detector.ts'
import { GamePacks } from './games/packs.ts'
import { Copies, TooLongError } from './library/copies.ts'
import { Library } from './library/library.ts'
import { type SaveTools, saveClip } from './library/saveClip.ts'
import { LOG_FILE, log } from './log.ts'
import { serveMedia } from './media.ts'
import { type OverlayMessage, openMainWindow, openOverlay, paintWindow } from './pages.ts'
import { chooseSource } from './recording/chooseSource.ts'
import type { SoundDevices } from './recording/computerSound.ts'
import type { RecordingResult } from './recording/liveRecording.ts'
import { listenToMicrophone } from './recording/microphone.ts'
import type { SoundSource } from './recording/recorder.ts'
import { RecordingService } from './recording/recordingService.ts'
import type { FindDesktop, FindGames, GameWindow } from './recording/runningGame.ts'
import { createSoundSource } from './recording/soundCapture.ts'
import { setStartWithWindows, startsWithWindows } from './startup.ts'
import { Store } from './store.ts'
import { createTestGame } from './testGame.ts'
import { TrayIcon } from './tray.ts'
import { releaseAddress, shouldReopen, Updater } from './updater.ts'
import type { ReadAppIcon } from './windows/appIcons.ts'
import type { InstalledGames } from './windows/installedGames.ts'
import { isFromStore } from './windows/store.ts'

const UPDATE_INTERVAL = 60 * 60_000
/** How often to delete videos that are too old. */
const EXPIRY_INTERVAL = 60 * 60_000
/** There may be no network yet when Windows has just started. */
const FIRST_UPDATE = 20_000
/** Pressing a hotkey again this soon does nothing. In milliseconds. */
const HOTKEY_PAUSE = 1000
/** How long the player gets to answer when Windows asks about the microphone. */
const MICROPHONE_TIMEOUT = 60_000
/** What earlier versions kept for montages. */
const LEFTOVERS = ['montage.json', 'songs']

export interface WindowsParts {
  findGames: FindGames
  findDesktop: FindDesktop
  /** For how many seconds the player hasn't touched the mouse or the keyboard. */
  idleTime: () => number
  installedGames: InstalledGames
  /** Puts a file on the clipboard. The window is the one that does it. */
  copyFile: (files: string[], window: Buffer) => Promise<void>
  soundDevices?: SoundDevices
  readAppIcon?: ReadAppIcon
  playChime?: () => void
}

/** Ties the parts of the app together. */
export class LitePulse {
  private readonly settings: Store<Settings>
  private readonly packs = new GamePacks({
    folder: join(app.getPath('userData'), 'games'),
    files: packFiles,
    source: releaseAddress,
    fetch: (address, options) => net.fetch(address, options),
    onProgress: () => this.publish(),
  })
  private readonly ffmpeg = new Ffmpeg(ffmpegPath())
  private readonly copies = new Copies(join(app.getPath('userData'), 'copies'), this.ffmpeg)
  private readonly service: RecordingService
  private readonly updater = new Updater(() => this.publish())
  private readonly tray: TrayIcon
  private readonly installedGames: InstalledGames
  private readonly soundDevices: SoundDevices | undefined
  private readonly readAppIcon: ReadAppIcon | undefined
  private readonly copyFile: WindowsParts['copyFile']
  private readonly playChime: (() => void) | undefined
  private readonly scalerSearch: Promise<Scaler>
  private readonly encoderSearch: Promise<Encoder>
  private encoder: Encoder | undefined
  private library!: Library
  /** Resolves when the library can be used. */
  private opening!: Promise<void>
  private readonly discord: DiscordStatus
  private libraryProblem: string | undefined
  private window: BrowserWindow | undefined
  private notification: Notification | undefined
  private soundProblems: AppState['soundProblems'] = {}
  private highlightsProblem: string | undefined
  private takenHotkeys: HotkeyName[] = []
  private clipAskedAt = 0
  private desktopAskedAt = 0
  private isPublishing = false
  private saving: AbortController | undefined
  private copying: AbortController | undefined

  constructor(parts: WindowsParts) {
    const { findGames, findDesktop, idleTime, installedGames, copyFile } = parts
    const { soundDevices, readAppIcon, playChime } = parts
    this.soundDevices = soundDevices
    this.readAppIcon = readAppIcon
    this.playChime = playChime
    this.copyFile = copyFile
    this.settings = new Store(join(app.getPath('userData'), 'settings.json'), settingsSchema, {
      libraryFolder: join(findVideosFolder(), 'LitePulse'),
    })

    const { LITEPULSE_TEST_GAME } = process.env
    const testGame = !app.isPackaged && LITEPULSE_TEST_GAME && createTestGame(LITEPULSE_TEST_GAME)
    const { findFolder } = testGame || installedGames
    this.installedGames = { ...installedGames, findFolder }

    this.scalerSearch = findScaler(this.ffmpeg).then((scaler) => {
      log(`Scaler: ${scaler}`)
      return scaler
    })
    this.encoderSearch = findEncoder(this.ffmpeg).then((encoder) => {
      this.encoder = encoder
      log(`Encoder: ${encoder.codec} (${encoder.input})`)
      this.publish()
      return encoder
    })
    const { discordAddresses } = testGame || {}
    this.discord = new DiscordStatus({ addresses: discordAddresses, log })
    this.service = new RecordingService({
      findGames,
      findDesktop,
      idleTime,
      chooseSource,
      ...testGame,
      settings: () => this.settings.get(),
      loadPack: (game) => this.loadPack(game),
      tools: () => this.recordingTools(),
      chooseSound: (gameProcess) => this.chooseSound(gameProcess),
      onStatus: () => this.publish(),
      onLaunched: (game) => this.notePlaying(game),
      onStarted: (game, window) => this.greet(game, window),
      onClipSaved: (clip) => this.send('clipSaved', clip),
      onFinished: (result) => this.announce(result),
      onBlind: (game, error) =>
        this.noteBlind(`Can't find highlights in ${GAMES[game].name}`, error),
      onProblem: (message, details) => this.warn(message, details),
    })
    this.tray = new TrayIcon({
      open: () => this.openWindow(),
      clip: () => this.clipNow(),
      stop: () => this.service.stopRecording(),
      resume: () => this.service.resumeRecording(),
      recordDesktop: () => this.service.recordDesktop(),
      quit: () => app.quit(),
    })
  }

  /** @param args What the app was started with. */
  start(args: string[]): void {
    const isHidden = args.includes('--hidden')
    // The installer starts the app like this after an update.
    const isUpdated = args.includes('--updated')
    const reason = isUpdated ? 'after an update' : isHidden ? 'by Windows' : 'by the player'
    log(`Started ${reason}, ${Math.round(uptime() / 60)} min after the computer`)
    void this.settings.update({})
    void this.followWindows()
    this.openLibrary()
    const { readAppIcon } = this
    const { readIcon } = this.installedGames
    serveMedia({ library: () => this.library, readIcon, readAppIcon })
    this.handleCalls()
    nativeTheme.on('updated', () => this.paint())
    this.applySettings()
    this.service.start()
    void this.updatePacks()
    void this.copies.clear().catch((error) => log("Couldn't delete old copies.", error))
    void this.deleteLeftovers().catch((error) => log("Couldn't delete old files.", error))
    this.publish()

    if (isUpdated ? shouldReopen() : !isHidden) this.openWindow()
    // An update that doesn't work must not be installed over and over.
    if (!isUpdated) setTimeout(() => this.update(), FIRST_UPDATE)
    setInterval(() => {
      void this.update()
      void this.updatePacks()
    }, UPDATE_INTERVAL)
    setInterval(() => this.library.removeExpired(), EXPIRY_INTERVAL)
  }

  private async deleteLeftovers(): Promise<void> {
    for (const name of LEFTOVERS) {
      await rm(join(app.getPath('userData'), name), { recursive: true, force: true })
    }
  }

  async shutDown(): Promise<void> {
    globalShortcut.unregisterAll()
    await this.service.shutDown()
    // The last changes can still be on their way to the disk.
    await this.settings.whenSaved()
  }

  openWindow(): void {
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore()
      this.window.focus()
      return
    }
    void this.followWindows()
    void this.update()
    this.window = openMainWindow(icon, this.settings.get().color)
    // The player may come back from the settings of Windows.
    this.window.on('focus', () => {
      if (this.soundProblems.microphone && !this.service.isBusy) this.tryMicrophone()
    })
    // A closed window uses no memory, which matters while a game is running.
    this.window.on('closed', () => {
      this.window = undefined
    })
  }

  private get state(): AppState {
    const { encoder, highlightsProblem, libraryProblem, soundProblems, takenHotkeys } = this
    return {
      version: app.getVersion(),
      update: this.updater.status,
      canUpdate: this.canUpdate,
      isFromStore,
      settings: this.settings.get(),
      downloads: this.packs.status,
      videos: this.library.list().filter((video) => !video.unfinished),
      live: this.live,
      saving: this.unsaved,
      folders: this.library.folders,
      recorder: this.service.status,
      soundProblems,
      highlightsProblem,
      libraryProblem,
      takenHotkeys,
      hasWideScreen: screen.getAllDisplays().some(({ size }) => size.width / size.height > 1.8),
      encoder: encoder && {
        name: ENCODER_NAMES[encoder.codec],
        isHardware: encoder !== SOFTWARE_ENCODER,
      },
    }
  }

  private showOnDiscord(): void {
    const { status } = this.service
    const isShown = status.state === 'recording' && this.settings.get().showOnDiscord
    // Nobody else has to know about a recording of the desktop.
    const { game, since } = isShown ? status : {}
    this.discord.show(game && since ? { game, since } : undefined)
  }

  private get live(): Video | undefined {
    const { live } = this.service
    const video = live?.isWanted ? this.library.get(live.videoId) : undefined
    return video && live && { ...video, duration: live.duration, events: live.events }
  }

  private get unsaved(): SavingVideo[] {
    return this.service.unsaved.flatMap(({ videoId, isKept, duration, events, progress }) => {
      const video = this.library.get(videoId)
      // It is ready slightly before the recorder is done with it.
      return video?.unfinished && isKept ? [{ ...video, duration, events, progress }] : []
    })
  }

  /** Shows the latest state. Changes that follow each other quickly are sent together. */
  private publish(): void {
    if (this.isPublishing) return
    this.isPublishing = true
    setTimeout(() => {
      this.isPublishing = false
      this.tray.update(this.service.status)
      this.showOnDiscord()
      this.send('state', this.state)
    }, 50)
  }

  private send<Name extends keyof Messages>(name: Name, message: Messages[Name]): void {
    this.window?.webContents.send(name, message)
  }

  private openLibrary(): void {
    const library = new Library({
      folder: this.settings.get().libraryFolder,
      ffmpeg: this.ffmpeg,
      rules: () => storageRules(this.settings.get()),
      onChange: () => this.publish(),
    })
    this.library = library
    this.opening = library.load()
    this.opening.then(
      () => {
        this.libraryProblem = undefined
        library.mend().catch((error) => log('Mending the library failed.', error))
      },
      (error) => {
        this.libraryProblem = `Can't open ${library.folder}`
        log(this.libraryProblem, error)
        this.publish()
      },
    )
  }

  private async recordingTools() {
    // A drive that was missing before may be back.
    if (this.libraryProblem) this.openLibrary()
    await this.opening
    return {
      ffmpeg: this.ffmpeg,
      scaler: await this.scalerSearch,
      encoder: await this.encoderSearch,
      library: this.library,
      log,
    }
  }

  /** Tells the player once in every recording when something can't be heard. */
  private chooseSound(gameProcess: number | undefined): SoundSource | undefined {
    this.soundProblems = {}
    return createSoundSource({
      settings: this.settings.get(),
      devices: this.soundDevices,
      gameProcess,
      choice: () => {
        const { recordGameSound, leftOutApps } = this.settings.get()
        const hearsGame = recordGameSound || gameProcess === undefined
        return { hearsGame, leftOut: leftOutApps }
      },
      onProblem: (input, problem) => {
        const isNew = this.noteSound(input, problem)
        if (isNew && problem) this.notify('LitePulse', problem.message)
      },
    })
  }

  /** Remembers whether something can be heard, and tells whether that is news. */
  private noteSound(input: SoundInput, problem?: SoundProblem): boolean {
    if (this.soundProblems[input]?.message === problem?.message) return false
    this.soundProblems = { ...this.soundProblems, [input]: problem }
    this.publish()
    return true
  }

  /**
   * Listens to the microphone for a moment. The first time, Windows may ask the player for
   * permission. That should happen now, and not in the middle of a game.
   */
  private tryMicrophone(): void {
    const end = () => {
      clearTimeout(timer)
      stop()
    }
    const timer = setTimeout(end, MICROPHONE_TIMEOUT)
    const stop = listenToMicrophone(
      () => {},
      (problem) => {
        this.noteSound('microphone', problem)
        end()
      },
    )
  }

  private paint(): void {
    if (this.window) paintWindow(this.window, this.settings.get().color)
  }

  private applySettings(): void {
    const { clipHotkey, desktopHotkey, theme } = this.settings.get()
    nativeTheme.themeSource = theme
    this.paint()
    globalShortcut.unregisterAll()
    const isTaken = (hotkey: string, press: () => void) => {
      try {
        return hotkey !== '' && !globalShortcut.register(hotkey, press)
      } catch {
        return true
      }
    }
    this.takenHotkeys = [
      ...(isTaken(clipHotkey, () => this.clipNow()) ? (['clip'] as const) : []),
      ...(isTaken(desktopHotkey, () => this.toggleDesktop()) ? (['desktop'] as const) : []),
    ]
  }

  /**
   * Makes Windows start LitePulse from the first time it runs. After that, whoever turns
   * this off in Windows also turns it off here, instead of having to do it every day.
   */
  private async followWindows(): Promise<void> {
    if (!app.isPackaged) return
    try {
      const isOn = await startsWithWindows()
      const { startWithWindows } = this.settings.get()
      if (isOn === undefined) await setStartWithWindows(startWithWindows)
      else if (isOn !== startWithWindows) {
        log(`Starting with Windows is turned ${isOn ? 'on' : 'off'} in Windows`)
        await this.settings.update({ startWithWindows: isOn })
        this.publish()
      }
    } catch (error) {
      log("Couldn't ask Windows whether it starts LitePulse.", error)
    }
  }

  private async changeStart(startWithWindows: boolean): Promise<void> {
    if (!app.isPackaged || (await setStartWithWindows(startWithWindows))) return
    await this.settings.update({ startWithWindows: false })
    this.publish()
    void shell.openExternal('ms-settings:startupapps')
    throw new Error('Turn on LitePulse in the settings of Windows')
  }

  /**
   * Downloads a new version if there is one. It is only installed while nobody uses the app.
   * As long as the window is open, there is a button for it instead.
   */
  private async update(): Promise<void> {
    if (!this.settings.get().autoUpdate || !this.canUpdate) return
    const isReady = await this.updater.check().catch(() => false)
    if (isReady && !this.window) await this.installUpdate()
  }

  private async installUpdate(): Promise<void> {
    if (!this.canUpdate) return
    // The installer doesn't wait long for the app to close.
    await this.shutDown()
    this.updater.install({ isWindowOpen: this.window !== undefined })
  }

  private async addGame(game: GameId): Promise<void> {
    const { name } = GAMES[game]
    try {
      await this.packs.download(game)
    } catch (error) {
      log(`Downloading ${name} failed.`, error)
      throw new Error(`Couldn't download ${name}. Check your connection.`)
    }
    const { games } = this.settings.get()
    await this.updateSettings({
      games: { ...games, [game]: games[game] ?? DEFAULT_GAME_SETTINGS[game] },
    })
    log(`Added ${name}`)
    await this.connect(game)
  }

  private async removeGame(game: GameId): Promise<void> {
    await this.disconnect(game)
    await this.updateSettings({ games: { ...this.settings.get().games, [game]: undefined } })
    await this.updatePacks()
    log(`Removed ${GAMES[game].name}`)
  }

  /** Gets what the player's games need. That changes with some of the updates of the app. */
  private async updatePacks(): Promise<void> {
    const { games } = this.settings.get()
    const own = GAME_IDS.filter((game) => games[game])
    try {
      await this.packs.keepOnly(own)
    } catch (error) {
      log("Couldn't get everything for the games.", error)
    }
    for (const game of own) await this.connect(game)
  }

  /** Makes sure that a game will tell what happens in it, if it has to be asked for that. */
  private async connect(game: GameId): Promise<void> {
    const { name } = GAMES[game]
    const isOpen = this.service.isOpen(game)
    // The player hears about a missing pack once the game is being recorded.
    const { connect } = await this.packs.load(game).catch(() => EMPTY_PACK)
    const folder = connect && this.installedGames.findFolder(game)
    if (!connect || (!folder && !isOpen)) return
    try {
      if (!folder) throw new Error("It isn't clear where it is installed.")
      if (!(await connect(folder))) return
      log(`Connected to ${name}`)
      if (isOpen) this.noteBlind(`Restart ${name} so LitePulse can find highlights`)
    } catch (error) {
      if (isOpen) this.noteBlind(`Can't find highlights in ${name}`, error)
      else log(`Couldn't connect to ${name}.`, error)
    }
  }

  private async disconnect(game: GameId): Promise<void> {
    try {
      const { disconnect } = await this.packs.load(game)
      const folder = disconnect && this.installedGames.findFolder(game)
      if (folder) await disconnect(folder)
    } catch (error) {
      log(`Couldn't disconnect from ${GAMES[game].name}.`, error)
    }
  }

  /** A game is still worth recording when there is no way to tell what happens in it. */
  private async loadPack(game: GameId): Promise<GamePack> {
    try {
      return await this.packs.load(game)
    } catch (error) {
      const { name } = GAMES[game]
      this.noteBlind(`Can't find highlights in ${name}. Check your connection.`, error)
      return EMPTY_PACK
    }
  }

  /** Tells the player why there won't be any highlights from the game that is open. */
  private noteBlind(problem: string, details?: unknown): void {
    if (this.highlightsProblem === problem) return
    this.highlightsProblem = problem
    this.publish()
    this.warn(problem, details)
  }

  private notePlaying(game: GameId): void {
    const { lastPlayed, games } = this.settings.get()
    this.highlightsProblem = undefined
    if (games[game]) void this.connect(game)
    void this.settings.update({ lastPlayed: { ...lastPlayed, [game]: Date.now() } })
    this.publish()
  }

  /** A download could slow down a game, and closing the app would interrupt the rest. */
  private get canUpdate(): boolean {
    return !isFromStore && !this.service.isBusy && !this.saving && !this.copying
  }

  /** Clips what just happened. The player hears and sees at once that it worked. */
  private clipNow(): void {
    // Windows repeats a key for as long as the player holds it down.
    const isRepeated = Date.now() - this.clipAskedAt < HOTKEY_PAUSE
    this.clipAskedAt = Date.now()
    const clip = isRepeated ? undefined : this.service.clipNow()
    if (!clip) return
    const { playSounds } = this.settings.get()
    const seconds = Math.ceil(clip.seconds)
    this.send('clipped', seconds)
    try {
      if (playSounds) this.playChime?.()
    } catch (error) {
      // There may be no speakers.
      log("Couldn't play the sound for a clip.", error)
    }
    // The window shows it too, and nobody needs to see it twice.
    if (this.window?.isFocused()) return
    const title = `Clipped the last ${seconds} seconds`
    this.showOverlay(clip.game, clip.window, { kind: 'done', title })
  }

  /** Starts to record the desktop, or stops that. The recording of a game isn't touched. */
  private toggleDesktop(): void {
    const isRepeated = Date.now() - this.desktopAskedAt < HOTKEY_PAUSE
    this.desktopAskedAt = Date.now()
    if (isRepeated) return
    const { isOnDesktop, status, recordedWindow } = this.service
    if (isOnDesktop) this.service.stopRecording()
    else this.service.recordDesktop()
    if (!recordedWindow || this.window?.isFocused()) return
    const game = 'game' in status ? status.game : undefined
    this.showOverlay(
      game,
      recordedWindow,
      isOnDesktop
        ? { kind: 'done', title: 'Recording stopped' }
        : { kind: 'recording', title: `Already recording ${nameOf(game)}` },
    )
  }

  /** Leaves it out if any game that is open shouldn't have it, even if that isn't recorded. */
  private showOverlay(
    game: GameId | undefined,
    { screen }: GameWindow,
    message: OverlayMessage,
  ): void {
    const { showOverlay, games } = this.settings.get()
    const open = GAME_IDS.filter((id) => id === game || this.service.isOpen(id))
    if (!showOverlay || !open.every((id) => showsOverlay(id, games[id]))) return
    openOverlay(screen, game ? GAMES[game].overlayCorner : 'bottom right', message)
  }

  private handleCalls(): void {
    const handlers = this.apiHandlers()
    ipcMain.handle('call', (event, name: string, ...args: unknown[]) => {
      if (event.sender !== this.window?.webContents || !Object.hasOwn(handlers, name)) {
        throw new Error(`Unknown call: ${name}`)
      }
      const handler = handlers[name as keyof ApiHandlers] as (...args: unknown[]) => unknown
      return handler(...args)
    })
  }

  private apiHandlers(): ApiHandlers {
    return {
      getState: () => this.state,
      updateSettings: (changes) => this.updateSettings(changes),
      chooseFolder: () => this.chooseFolder(),
      openFolder: async () => void (await shell.openPath(this.library.folder)),
      openLog: () => shell.showItemInFolder(LOG_FILE),
      listSoundApps: () => this.soundDevices?.listApps(this.settings.get().leftOutApps),
      openMicrophoneSettings: () => shell.openExternal('ms-settings:privacy-microphone'),

      addGame: (game) => this.addGame(game),
      removeGame: (game) => this.removeGame(game),

      checkForUpdate: () => this.updater.check(),
      installUpdate: () => this.installUpdate(),

      updateVideo: (id, { title, starred }) =>
        this.library.update(id, {
          ...(title?.trim() && { title: title.trim() }),
          ...(starred !== undefined && { starred }),
        }),
      deleteVideo: (id, isForGood) =>
        this.library.remove(id, isForGood ? undefined : (path) => shell.trashItem(path)),
      revealVideo: (id) => {
        const video = this.library.get(id)
        if (video) shell.showItemInFolder(this.library.pathOf(video))
      },

      dragVideo: (id) => {
        const video = this.library.get(id)
        const picture = nativeImage.createFromPath(this.library.picturePathOf(id))
        if (!video || picture.isEmpty()) return
        const file = this.library.pathOf(video)
        this.window?.webContents.startDrag({ file, icon: picture.resize({ width: 160 }) })
      },

      copyForDiscord: (id) => this.copyForDiscord(id),
      cancelCopy: () => this.copying?.abort(),
      copyVideos: (ids) => this.copyVideos(ids),

      createFolder: (name) => this.library.createFolder(name),
      renameFolder: (folder, name) => this.library.renameFolder(folder, name),
      deleteFolder: (folder) => this.library.deleteFolder(folder),
      putInFolder: (ids, folder, isIn) => this.library.putInFolder(ids, folder, isIn),

      saveClip: (request) => this.save((tools) => saveClip(request, tools)),
      cancelSave: () => this.saving?.abort(),
      clipNow: () => this.clipNow(),
      stopRecording: () => this.service.stopRecording(),
      resumeRecording: () => this.service.resumeRecording(),
      recordDesktop: () => this.service.recordDesktop(),
    }
  }

  /** Makes a new video. Returns its ID, or nothing if the player has cancelled it. */
  private async save(make: (tools: SaveTools) => Promise<Video>) {
    const saving = new AbortController()
    const { signal } = saving
    this.saving = saving
    this.publish()
    try {
      const video = await make({
        ffmpeg: this.ffmpeg,
        encoder: await this.encoderSearch,
        library: this.library,
        settings: this.settings.get(),
        onProgress: (progress) => this.send('saveProgress', progress),
        signal,
      })
      return video.id
    } catch (error) {
      if (signal.aborted) return undefined
      log('Saving a clip failed.', error)
      throw new Error(`Couldn't save the clip. Check the log for details.`)
    } finally {
      if (this.saving === saving) this.saving = undefined
      this.publish()
    }
  }

  private async copyVideos(ids: string[]): Promise<void> {
    const videos = ids.map((id) => this.library.get(id)).filter((video) => video !== undefined)
    if (videos.length === 0 || !this.window) return
    // Otherwise a smaller copy that is still being made would take their place.
    this.copying?.abort()
    const files = videos.map((video) => this.library.pathOf(video))
    try {
      await this.copyFile(files, this.window.getNativeWindowHandle())
    } catch (error) {
      log('Copying videos failed.', error)
      throw new Error("Couldn't copy the videos. Check the log for details.")
    }
  }

  /** Copies a video, or a smaller one of it. Returns whether the player can paste it now. */
  private async copyForDiscord(id: string): Promise<boolean> {
    const video = this.library.get(id)
    if (!video || !this.window) return false
    this.copying?.abort()
    const copying = new AbortController()
    const { signal } = copying
    this.copying = copying
    this.publish()
    const limitMB = this.settings.get().discordLimitMB
    try {
      const file = await this.copies.make(video, {
        source: this.library.pathOf(video),
        limitMB,
        onProgress: (progress) => this.send('copyProgress', { id, progress }),
        signal,
      })
      if (signal.aborted || !this.window) return false
      await this.copyFile([file], this.window.getNativeWindowHandle())
      return true
    } catch (error) {
      if (signal.aborted) return false
      if (error instanceof TooLongError) {
        throw new Error(`“${video.title}” is too long for ${limitMB} MB. Trim it first.`)
      }
      log('Copying a video failed.', error)
      throw new Error(`Couldn't copy “${video.title}”. Check the log for details.`)
    } finally {
      if (this.copying === copying) this.copying = undefined
      this.publish()
    }
  }

  private async updateSettings(changes: Partial<Settings>): Promise<void> {
    const { state } = this.service.status
    if ('libraryFolder' in changes && state !== 'waiting' && state !== 'stopped') {
      throw new Error('Stop recording before you change the folder')
    }
    const { startWithWindows, recordMicrophone } = await this.settings.update(changes)
    if ('recordMicrophone' in changes) {
      this.noteSound('microphone')
      if (recordMicrophone) this.tryMicrophone()
    }
    if ('libraryFolder' in changes) this.openLibrary()
    this.applySettings()
    this.publish()
    await this.library.enforceCap()
    if ('keepClipsDays' in changes || 'keepRecordingsDays' in changes) {
      await this.library.removeExpired()
    }
    if ('startWithWindows' in changes) await this.changeStart(startWithWindows)
  }

  private async chooseFolder(): Promise<void> {
    if (!this.window) return
    const { filePaths } = await dialog.showOpenDialog(this.window, {
      title: 'Choose a folder for your videos',
      defaultPath: this.library.folder,
      properties: ['openDirectory', 'createDirectory'],
    })
    if (filePaths[0]) await this.updateSettings({ libraryFolder: filePaths[0] })
  }

  /** Tells the player on top of everything else what is being recorded. */
  private greet(game: GameId | undefined, window: GameWindow): void {
    const { clipHotkey, desktopHotkey } = this.settings.get()
    // Whoever has just clicked the button for the desktop sees it in the window.
    if (!game && this.window?.isFocused()) return
    const isTaken = this.takenHotkeys.includes(game ? 'clip' : 'desktop')
    this.showOverlay(game, window, {
      kind: 'recording',
      title: `Recording ${game ? nameOf(game) : 'your desktop'}`,
      hotkey: isTaken ? '' : game ? clipHotkey : desktopHotkey,
      action: game ? 'save a clip' : 'stop',
    })
  }

  private announce({ game, duration, clips, isKept }: RecordingResult): void {
    log(`Recorded ${nameOf(game)}: ${Math.round(duration)} s, ${clips} clips, kept: ${isKept}`)
    if (clips === 0 && !isKept) return
    const minutes = Math.max(1, Math.round(duration / 60))
    this.notify(
      clips === 0 ? 'Recording saved' : clips === 1 ? '1 new clip' : `${clips} new clips`,
      `From ${minutes} min of ${game ? nameOf(game) : 'your desktop'}`,
    )
  }

  private warn(message: string, details?: unknown): void {
    log(message, details)
    this.notify('LitePulse', message)
  }

  private notify(title: string, body: string): void {
    // Kept in a field, because the click is lost once the notification is garbage collected.
    this.notification = new Notification({ title, body, silent: true })
    this.notification.on('click', () => this.openWindow())
    this.notification.show()
  }
}

/** Windows only names the folder for videos while it is there, so not without its drive. */
function findVideosFolder(): string {
  try {
    return app.getPath('videos')
  } catch (error) {
    log("Windows doesn't say where videos go.", error)
    return join(homedir(), 'Videos')
  }
}
