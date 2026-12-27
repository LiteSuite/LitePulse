import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { endOf } from '../../shared/events.ts'
import { FAVORITES, FOLDER_NAME_LENGTH, findFolder } from '../../shared/folders.ts'
import { GAME_IDS, GAMES } from '../../shared/games.ts'
import { type Video, videoSchema } from '../../shared/library.ts'
import { findExpired, planCleanup, type StorageRules } from '../../shared/storage.ts'
import { repair, savePicture } from '../ffmpeg/edit.ts'
import type { Ffmpeg } from '../ffmpeg/ffmpeg.ts'
import { TEMPORARY_NAME, writeSafely } from '../files.ts'

const FOLDERS: Record<Video['kind'], string> = {
  recording: 'Recordings',
  clip: 'Clips',
}
const KINDS = ['recording', 'clip'] as const
const DETAILS_FOLDER = '.litepulse'
/** The names of the player's folders, among the details of the videos. */
const FOLDER_LIST = 'folders.json'

type NewVideo = Omit<Video, 'id' | 'size' | 'starred' | 'folders'> &
  Partial<Pick<Video, 'starred' | 'folders'>>

export interface LibraryOptions {
  folder: string
  ffmpeg: Ffmpeg
  /** How much the library may hold. */
  rules: () => StorageRules
  onChange?: () => void
}

/**
 * The recordings, and clips, kept as ordinary files in one folder.
 *
 * What the app knows about each video, such as its folders, sits next to it in a
 * hidden folder. There is no database, so the folder can be moved or copied freely.
 * Whenever something is added, the oldest videos make room for it.
 */
export class Library {
  readonly folder: string
  private readonly ffmpeg: Ffmpeg
  private readonly rules: () => StorageRules
  private readonly onChange: () => void
  private readonly videos = new Map<string, Video>()
  /** File names that have been handed out, whether or not the file exists yet. */
  private readonly takenNames = new Set<string>()
  private folderNames: string[] = []
  private saving: Promise<unknown> = Promise.resolve()

  constructor({ folder, ffmpeg, rules, onChange = () => {} }: LibraryOptions) {
    this.folder = folder
    this.ffmpeg = ffmpeg
    this.rules = rules
    this.onChange = onChange
  }

  /** Reads the folder. */
  async load(): Promise<void> {
    for (const name of [...Object.values(FOLDERS), DETAILS_FOLDER]) {
      const folder = join(this.folder, name)
      await mkdir(folder, { recursive: true })
      for (const file of await readdir(folder)) {
        if (TEMPORARY_NAME.test(file)) await rm(join(folder, file), { force: true })
      }
    }

    for (const name of await readdir(join(this.folder, DETAILS_FOLDER))) {
      if (!name.endsWith('.json') || name === FOLDER_LIST) continue
      const video = await readDetails(join(this.folder, DETAILS_FOLDER, name))
      if (video && existsSync(this.pathOf(video))) this.videos.set(video.id, video)
      else if (video) await this.forget(video.id)
    }
    // The videos know their folders too, so a lost list doesn't matter much.
    const lists = [await this.readFolderList(), ...this.list().map((video) => video.folders)]
    for (const name of lists.flat()) {
      if (!findFolder(this.folderNames, name)) this.folderNames.push(name)
    }
    this.onChange()
  }

  /**
   * Repairs recordings that were cut short by a crash, and adds videos that were
   * copied into the folder. This can take a while, and the library works meanwhile.
   */
  async mend(): Promise<void> {
    const found = this.list()
    await this.adoptNewFiles()
    for (const video of found) {
      if (video.unfinished) await this.finish(video.id, { needsRepair: true })
      else if (!existsSync(this.picturePathOf(video.id))) await this.savePicture(video)
    }
    await this.enforceCap()
    await this.removeExpired()
  }

  /** Newest first. */
  list(): Video[] {
    return [...this.videos.values()].sort((a, b) => b.createdAt - a.createdAt)
  }

  /** The names of the player's folders, from A to Z. */
  get folders(): string[] {
    return this.folderNames.toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  }

  async createFolder(name: string): Promise<void> {
    await this.saveFolders([...this.folderNames, this.checkFolderName(name)])
  }

  async renameFolder(folder: string, name: string): Promise<void> {
    if (!this.folderNames.includes(folder)) return
    const next = this.checkFolderName(name, folder)
    if (next === folder) return
    // The new one is there before the old one goes, so that no video is without a folder.
    await this.saveFolders(this.folderNames.map((other) => (other === folder ? next : other)))
    await this.changeFolders(folder, [next])
  }

  /** The videos in it stay. */
  async deleteFolder(folder: string): Promise<void> {
    await this.saveFolders(this.folderNames.filter((other) => other !== folder))
    await this.changeFolders(folder, [])
  }

  /** Puts videos into a folder, or takes them out. */
  async putInFolder(ids: string[], folder: string, isIn: boolean): Promise<void> {
    if (folder !== FAVORITES && !this.folderNames.includes(folder)) {
      throw new Error("This folder doesn't exist anymore")
    }
    const changes = ids.map((id) => {
      if (folder === FAVORITES) return this.update(id, { starred: isIn })
      const others = this.videos.get(id)?.folders.filter((other) => other !== folder) ?? []
      return this.update(id, { folders: isIn ? [...others, folder] : others })
    })
    await Promise.all(changes)
  }

  private async changeFolders(folder: string, replacement: string[]): Promise<void> {
    const inside = this.list().filter((video) => video.folders.includes(folder))
    const changes = inside.map(({ id, folders }) =>
      this.update(id, {
        folders: folders.flatMap((other) => (other === folder ? replacement : other)),
      }),
    )
    await Promise.all(changes)
  }

  /** A folder may keep its name, or only change how it is written. */
  private checkFolderName(name: string, current?: string): string {
    const next = name.trim().slice(0, FOLDER_NAME_LENGTH)
    if (!next) throw new Error('A folder needs a name')
    const taken = findFolder(this.folderNames, next)
    if (taken && taken !== current) throw new Error(`You already have a folder called “${taken}”`)
    return next
  }

  private get folderList(): string {
    return join(this.folder, DETAILS_FOLDER, FOLDER_LIST)
  }

  private async readFolderList(): Promise<string[]> {
    try {
      const names = JSON.parse(await readFile(this.folderList, 'utf8'))
      return Array.isArray(names) ? names.filter((name) => typeof name === 'string') : []
    } catch {
      return []
    }
  }

  private saveFolders(names: string[]): Promise<void> {
    this.folderNames = names
    this.onChange()
    return this.write(this.folderList, names)
  }

  get(id: string): Video | undefined {
    return this.videos.get(id)
  }

  pathOf(video: Video): string {
    return join(this.folder, video.file)
  }

  picturePathOf(id: string): string {
    return join(this.folder, DETAILS_FOLDER, `${id}.jpg`)
  }

  /** A free file name for a new video, such as "Clips/VALORANT 2026-01-31 20-15-04 Double kill.mp4". */
  newFile(kind: Video['kind'], name: string): string {
    const safeName = name.replace(/[<>:"/\\|?*]/g, '-').slice(0, 120)
    for (let n = 1; ; n++) {
      const file = `${FOLDERS[kind]}/${safeName}${n > 1 ? ` (${n})` : ''}.mp4`
      if (this.takenNames.has(file) || existsSync(join(this.folder, file))) continue
      this.takenNames.add(file)
      return file
    }
  }

  async add(details: NewVideo): Promise<Video> {
    const video = { starred: false, folders: [], ...details, id: randomUUID(), size: 0 }
    video.size = await this.sizeOf(video)
    if (!video.unfinished) await this.savePicture(video)
    await this.save(video)
    await this.enforceCap()
    return video
  }

  async update(id: string, changes: Partial<Omit<Video, 'id' | 'file'>>): Promise<void> {
    const video = this.videos.get(id)
    if (video) await this.save({ ...video, ...changes })
  }

  /** Completes a recording: from here on it can be played, edited and deleted. */
  async finish(id: string, { needsRepair }: { needsRepair: boolean }): Promise<void> {
    const video = this.videos.get(id)
    if (!video) return
    // Without the repair a recording still plays, so this is no reason to give up on it.
    if (needsRepair) await repair(this.ffmpeg, this.pathOf(video)).catch(() => {})
    const info = await this.ffmpeg.probe(this.pathOf(video)).catch(() => undefined)
    const duration = info?.duration ?? video.duration
    await this.savePicture({ ...video, duration })
    await this.update(id, { duration, size: await this.sizeOf(video), unfinished: undefined })
    await this.enforceCap()
  }

  /**
   * Deletes a video. The file goes first, because it may be in use, and then the
   * video has to stay in the library.
   */
  async remove(id: string, removeFile: (path: string) => Promise<void> = rm): Promise<void> {
    const video = this.videos.get(id)
    if (!video) return
    if (existsSync(this.pathOf(video))) await removeFile(this.pathOf(video))
    this.videos.delete(id)
    await this.forget(id)
    this.onChange()
  }

  /** Measures the files of a recording in progress, so that it counts towards the storage cap. */
  async measure(id: string, files: string[]): Promise<void> {
    const sizes = await Promise.all(files.map((file) => stat(join(this.folder, file))))
    await this.update(id, { size: sizes.reduce((sum, { size }) => sum + size, 0) })
    await this.enforceCap()
  }

  /** Deletes old videos until the library fits the cap. */
  async enforceCap(): Promise<void> {
    await this.removeAll(planCleanup(this.list(), this.rules()))
  }

  /** Deletes videos that are older than the player wants. */
  async removeExpired(): Promise<void> {
    await this.removeAll(findExpired(this.list(), this.rules(), Date.now()))
  }

  private async removeAll(videos: Video[]): Promise<void> {
    for (const { id } of videos) {
      // A file that is in use is tried again next time.
      await this.remove(id).catch(() => {})
    }
  }

  /** Adds videos that have no details, such as ones copied into the folder. */
  private async adoptNewFiles(): Promise<void> {
    const isKnown = (file: string) =>
      this.takenNames.has(file) || this.list().some((video) => video.file === file)
    for (const kind of KINDS) {
      for (const name of await readdir(join(this.folder, FOLDERS[kind]))) {
        const file = `${FOLDERS[kind]}/${name}`
        if (!name.toLowerCase().endsWith('.mp4') || isKnown(file)) continue
        const path = join(this.folder, file)
        const info = await this.ffmpeg.probe(path).catch(() => undefined)
        if (!info) continue
        await this.add({
          kind,
          file,
          title: basename(name, '.mp4'),
          game: GAME_IDS.find((game) => name.startsWith(GAMES[game].name)),
          createdAt: (await stat(path)).mtimeMs,
          addedAt: Date.now(),
          duration: info.duration,
          events: [],
        })
      }
    }
  }

  private async savePicture(video: Video): Promise<void> {
    const highlight = video.events.find((event) => event.kind === 'kill') ?? video.events[0]
    const time = highlight ? (highlight.time + endOf(highlight)) / 2 : video.duration / 2
    const target = this.picturePathOf(video.id)
    // The library works without pictures.
    await savePicture(this.ffmpeg, this.pathOf(video), time, target).catch(() => {})
  }

  private async sizeOf(video: Video): Promise<number> {
    return (await stat(this.pathOf(video))).size
  }

  private save(video: Video): Promise<void> {
    this.videos.set(video.id, video)
    this.onChange()
    return this.write(join(this.folder, DETAILS_FOLDER, `${video.id}.json`), video)
  }

  private write(target: string, content: unknown): Promise<void> {
    const text = JSON.stringify(content, null, 2)
    // One at a time, so that the last change is also the last one written.
    const save = this.saving.then(() => writeSafely(target, (file) => writeFile(file, text)))
    this.saving = save.catch(() => {})
    return save
  }

  private async forget(id: string): Promise<void> {
    await rm(join(this.folder, DETAILS_FOLDER, `${id}.json`), { force: true })
    await rm(this.picturePathOf(id), { force: true })
  }
}

async function readDetails(file: string): Promise<Video | undefined> {
  try {
    return videoSchema.parse(JSON.parse(await readFile(file, 'utf8')))
  } catch {
    return undefined
  }
}
