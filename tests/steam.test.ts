import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { findEpicGame } from '../src/main/windows/epic.ts'
import { findSteamGame } from '../src/main/windows/steam.ts'
import { addPlace, addSteamGame } from './support/steam.ts'

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'litepulse-'))
})
afterEach(() => rm(folder, { recursive: true }))

it('finds a game in the folder of Steam, or wherever else it keeps games', async () => {
  const steam = join(folder, 'Steam')
  // Every path on Windows has a backslash. On other systems, it is a part of this name.
  const place = join(folder, 'My\\games')
  expect(findSteamGame(steam, 730)).toBeUndefined()

  const counterStrike = await addSteamGame(place, 730, 'Counter-Strike Global Offensive')
  expect(findSteamGame(steam, 730)).toBeUndefined()
  await addPlace(steam, place)
  expect(findSteamGame(steam, 730)).toBe(counterStrike)
  expect(findSteamGame(steam, 73)).toBeUndefined()

  const aimLab = await addSteamGame(steam, 714010, 'Aim Lab')
  expect(findSteamGame(steam, 714010)).toBe(aimLab)
})

it('finds a game from Epic', async () => {
  const files = join(folder, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  expect(findEpicGame(folder, 'Sugar')).toBeUndefined()
  await mkdir(files, { recursive: true })
  await writeFile(join(files, '1.item'), '{ "AppName": "Sug')
  const game = { AppName: 'Sugar', InstallLocation: 'D:\\Games\\rocketleague' }
  await writeFile(join(files, '2.item'), JSON.stringify(game))
  expect(findEpicGame(folder, 'Sugar')).toBe('D:\\Games\\rocketleague')
  expect(findEpicGame(folder, 'Fortnite')).toBeUndefined()
})
