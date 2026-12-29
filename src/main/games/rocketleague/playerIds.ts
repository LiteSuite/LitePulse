import { globSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { OWN_FILES } from './integration.ts'

/** The player signs in right after the start of the game, so that is near the beginning. */
const MAX_START = 2 * 1024 ** 2

/**
 * Who is playing on this computer, going by the log of the game, such as "Steam|123|0". That's
 * how the game calls the player in its messages too.
 */
export async function findPlayerIds(home: string): Promise<string[]> {
  const logs = globSync(`${OWN_FILES}/Logs/Launch.log`, { cwd: home })
  const ids = await Promise.all(logs.map(async (log) => readIds(await readStart(join(home, log)))))
  return [...new Set(ids.flat())]
}

function readIds(log: string): string[] {
  const signedIn = log.matchAll(/\bPlayerID=(\w+\|[^|\s]+\|\d+)\b.*\bIsPrimary=True/gi)
  // Epic's launcher tells the game who it is.
  const epic = log.matchAll(/-epicuserid=(\w+)/gi)
  return [...[...signedIn].map(([, id]) => id), ...[...epic].map(([, id]) => `Epic|${id}|0`)]
}

async function readStart(path: string): Promise<string> {
  const file = await open(path, 'r')
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(MAX_START), 0, MAX_START, 0)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await file.close()
  }
}
