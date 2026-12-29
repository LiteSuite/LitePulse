import { type GamePack, NO_VIEW } from '../detector.ts'
import { connect, disconnect } from './integration.ts'
import { MatchStats } from './matchStats.ts'

export default {
  createDetector: () => new MatchStats(),
  view: NO_VIEW,
  looksPerSecond: 1,
  reportDelay: 3,
  connect,
  disconnect,
} satisfies GamePack
