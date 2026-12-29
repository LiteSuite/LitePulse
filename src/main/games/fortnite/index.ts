import type { EventDetector, GamePack } from '../detector.ts'
import { readScreen, VIEW } from './screen.ts'
import { CounterTracker, REPORT_DELAY } from './tracker.ts'

function createDetector(): EventDetector {
  const tracker = new CounterTracker()
  return {
    look: (image, time) => tracker.add(readScreen(image), time),
    flush: () => [],
  }
}

export default {
  createDetector,
  view: VIEW,
  looksPerSecond: 4,
  reportDelay: REPORT_DELAY,
} satisfies GamePack
