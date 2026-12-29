import type { EventDetector, GamePack } from '../detector.ts'
import { readScreen, VIEW } from './screen.ts'
import { BadgeTracker } from './tracker.ts'

function createDetector(): EventDetector {
  const tracker = new BadgeTracker()
  return {
    look: (image, time) => tracker.add(readScreen(image), time),
    flush: () => [],
  }
}

export default {
  createDetector,
  view: VIEW,
  looksPerSecond: 3,
  reportDelay: 2,
} satisfies GamePack
