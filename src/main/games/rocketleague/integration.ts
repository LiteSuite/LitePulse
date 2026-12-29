import { globSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Where the game can be asked for its messages, on the player's own computer. */
export const PORT = 49123

/**
 * Rocket League tells other programs what happens in a match, if its settings say how often. This
 * is an official feature: https://www.rocketleague.com/developer/stats-api
 *
 * Few enough messages that nobody could notice them, but it's still clear when something happened.
 */
const RATE = 4

/** The game reads the first of these, or the second one if that isn't there. */
const FILES = ['TAStatsAPI.ini', 'DefaultStatsAPI.ini']
const SECTION = '[TAGame.MatchStatsExporter_TA]'

/** The player's own files of the game. OneDrive can have the documents, under any name. */
export const OWN_FILES = '{Documents,OneDrive*/*}/My Games/Rocket League/TAGame'

/** Returns whether that is news to the game, which only reads its settings when it starts. */
export async function connect(folder: string, home = homedir()): Promise<boolean> {
  const files = findFiles(folder, home)
  if (files.length === 0) throw new Error("The game doesn't have the settings for this.")
  // Another program may have asked for more messages, and needs them.
  const changes = files.map((file) => changeRate(file, (rate) => rate || RATE))
  return (await Promise.all(changes)).includes(true)
}

export async function disconnect(folder: string, home = homedir()): Promise<void> {
  const files = findFiles(folder, home)
  await Promise.all(files.map((file) => changeRate(file, (rate) => (rate === RATE ? 0 : rate))))
}

/** Some versions of the game go by a copy among the player's own files. */
function findFiles(folder: string, home: string): string[] {
  return [
    ...globSync(`TAGame/Config/{${FILES}}`, { cwd: folder }).map((file) => join(folder, file)),
    ...globSync(`${OWN_FILES}/Config/${FILES[0]}`, { cwd: home }).map((file) => join(home, file)),
  ]
}

/** Returns whether it has changed. Everything else in the file stays as it is. */
async function changeRate(file: string, change: (rate: number) => number): Promise<boolean> {
  // This way, no byte is lost, whatever the encoding.
  const text = await readFile(file, 'latin1')
  const line = /^([ \t]*PacketSendRate[ \t]*=[ \t]*)([\d.]*)/im
  const [, , value] = text.match(line) ?? []
  const rate = Number(value ?? 0)
  const wanted = change(rate)
  if (wanted === rate) return false
  await writeFile(
    file,
    value === undefined ? addRate(text, wanted) : text.replace(line, `$1${wanted}`),
    'latin1',
  )
  return true
}

function addRate(text: string, rate: number): string {
  const line = `PacketSendRate=${rate}`
  return text.includes(SECTION)
    ? text.replace(SECTION, `${SECTION}\r\n${line}`)
    : `${text.trimEnd()}\r\n\r\n${SECTION}\r\n${line}\r\n`.trimStart()
}
