import type { EventDetector, GamePack } from '../detector.ts'
import { readScreen, VIEW } from './screen.ts'
import { REPORT_DELAY, ScreenTracker } from './tracker.ts'

function createDetector(): EventDetector {
  const tracker = new ScreenTracker()
  return {
    look: (image, time) => tracker.add(readScreen(image), time),
    flush: () => [],
  }
}

export default {
  createDetector,
  view: VIEW,
  looksPerSecond: 5,
  reportDelay: REPORT_DELAY,
} satisfies GamePack
