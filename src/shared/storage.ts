import { isKept } from './folders.ts'
import type { Video } from './library.ts'
import type { Settings } from './settings.ts'

export const GIGABYTE = 1024 ** 3
const DAY = 24 * 60 * 60_000

export interface StorageRules {
  /** Bytes. */
  cap: number
  /** Delete full recordings before any clip. */
  recordingsFirst: boolean
  /** For how many days to keep each kind of video. With 0, they stay. */
  keepDays: Record<Video['kind'], number>
}

export function storageRules(settings: Settings): StorageRules {
  const { storageCapGB, recordingsFirst, keepClipsDays, keepRecordingsDays } = settings
  return {
    cap: storageCapGB * GIGABYTE,
    recordingsFirst,
    keepDays: { clip: keepClipsDays, recording: keepRecordingsDays },
  }
}

/**
 * Picks the videos to delete to get back under the cap, oldest first. Videos
 * in a folder are never picked, and neither is the one being recorded.
 */
export function planCleanup(videos: Video[], { cap, recordingsFirst }: StorageRules): Video[] {
  const rank = (video: Video) => (recordingsFirst && video.kind === 'recording' ? 0 : 1)
  const candidates = videos
    .filter((video) => !isKept(video) && !video.unfinished)
    .sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt)

  let excess = totalSize(videos) - cap
  return candidates.filter((video) => {
    if (excess <= 0) return false
    excess -= video.size
    return true
  })
}

/** Picks the videos that have been kept for long enough. Again, those in a folder stay. */
export function findExpired(videos: Video[], { keepDays }: StorageRules, now: number): Video[] {
  return videos.filter((video) => {
    const days = keepDays[video.kind]
    const age = now - (video.addedAt ?? video.createdAt)
    return days > 0 && !isKept(video) && !video.unfinished && age >= days * DAY
  })
}

export function totalSize(videos: Video[]): number {
  return videos.reduce((sum, video) => sum + video.size, 0)
}
