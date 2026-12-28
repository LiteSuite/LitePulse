import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { GameId } from '../shared/games.ts'
import type { CaptureSource } from './ffmpeg/capture.ts'
import type { FindDesktop, FindGames, GameWindow } from './recording/runningGame.ts'

const SIZE = { width: 1280, height: 720 }
/** What the desktop shows. */
const DESKTOP = 'testsrc2=size=1280x720:rate=30'

/**
 * Stands in for a game, to try the app without one. The "game" is open for as long as a
 * text file exists. The first line in it is the path of the video that the game shows, and
 * the second one can be the ID of a game other than VALORANT. With "idle" as the third one, the
 * player is away. The folder of the file is also the one of the game.
 */
export function createTestGame(file: string) {
  const read = () => {
    const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
    const [video, game = 'valorant', idle] = text.trim().split(/\r?\n/)
    return { video, game: game as GameId, isIdle: idle === 'idle' }
  }
  const screen = { x: 0, y: 0, ...SIZE, output: 0 }
  const window = { handle: 1, isMinimized: false, isActive: true, size: SIZE, screen }
  return {
    findGames: ((): ReturnType<FindGames> => {
      const { video, game } = read()
      return video ? [{ game, processId: 1, window }] : []
    }) satisfies FindGames,
    findDesktop: (() => ({ ...window, handle: 0 })) satisfies FindDesktop,
    idleTime: () => (read().isIdle ? 1000 : 0),
    idleAfter: 3,
    discordAddresses: [
      process.platform === 'win32'
        ? `\\\\?\\pipe\\${basename(dirname(file))}`
        : join(dirname(file), 'discord'),
    ],
    findFolder: () => dirname(file),
    chooseSource: ({ handle }: GameWindow): CaptureSource => {
      const input = handle ? ['-i', read().video] : ['-f', 'lavfi', '-i', DESKTOP]
      return { method: 'input', args: ['-re', ...input], capture: SIZE }
    },
  }
}
