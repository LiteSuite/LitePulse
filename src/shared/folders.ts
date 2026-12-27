import type { Video } from './library.ts'

/** The folder that is always there. A star is all it takes to put a video in it. */
export const FAVORITES = 'Favorites'

export const FOLDER_NAME_LENGTH = 40

/** A video can be in several folders, the way a song can be in several playlists. */
export function foldersOf({ starred, folders }: Video): string[] {
  return starred ? [FAVORITES, ...folders] : folders
}

/** Whether the player wants to keep a video. Those are never deleted to free up space. */
export function isKept(video: Video): boolean {
  return foldersOf(video).length > 0
}

/** Finds a folder, no matter how its name is written. */
export function findFolder(folders: string[], name: string): string | undefined {
  const plain = name.trim().toLowerCase()
  return [FAVORITES, ...folders].find((folder) => folder.toLowerCase() === plain)
}
