import { type GamePack, NO_VIEW } from '../detector.ts'
import { GameLogs } from './gameLogs.ts'

export default {
  createDetector: () => new GameLogs(),
  view: NO_VIEW,
  looksPerSecond: 2,
  reportDelay: 2,
} satisfies GamePack
