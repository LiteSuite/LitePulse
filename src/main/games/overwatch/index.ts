import type { EventDetector, GamePack } from '../detector.ts'
import { findMessages, isWatching, VIEW } from './messages.ts'
import { MessageTracker } from './tracker.ts'

function createDetector(): EventDetector {
  const tracker = new MessageTracker()
  return {
    look: (image, time) => tracker.add(findMessages(image), time, isWatching(image)),
    flush: () => [],
  }
}

export default {
  createDetector,
  view: VIEW,
  looksPerSecond: 4,
  reportDelay: 1,
} satisfies GamePack
