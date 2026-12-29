import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Where Epic's launcher keeps a file about every game, going by the folder for all programs. */
const FILES = 'Epic/EpicGamesLauncher/Data/Manifests/*.item'

/** Finds the folder of a game from Epic. */
export function findEpicGame(programData: string, id: string): string | undefined {
  for (const file of globSync(FILES, { cwd: programData })) {
    try {
      const game = JSON.parse(readFileSync(join(programData, file), 'utf8'))
      if (game.AppName === id && game.InstallLocation) return game.InstallLocation
    } catch {
      // The launcher is just writing it.
    }
  }
  return undefined
}
