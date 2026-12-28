import { spawn, spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GAME_SETTINGS } from '../../src/shared/settings.ts'
import { TestApp } from '../e2e/testApp.ts'
import { PATIENCE } from '../support/patience.ts'
import { PretendGame } from './pretendGame.ts'

/** The programs that Windows starts, and the ones that were turned off in its settings. */
const PROGRAMS = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
const SWITCHES = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
const NAME = 'app.litepulse'

/** The app from the Store does this in another way, see `store.test.ts`. */
describe.skipIf(process.env.LITEPULSE_STORE)('starting with Windows', () => {
  let app: TestApp
  beforeEach(async () => {
    for (const key of [PROGRAMS, SWITCHES]) registry('delete', key, '/f')
    app = await TestApp.create()
    await app.open()
  })
  afterEach(() => app.remove())

  const toggle = () => app.page.getByRole('checkbox', { name: 'Start with Windows' })
  const openSettings = async () => {
    await app.page.getByRole('button', { name: 'Settings' }).click()
    await app.page.getByRole('button', { name: 'General' }).click()
  }
  const restart = async () => {
    await app.close()
    await app.open()
    await openSettings()
  }

  it('stays off once it is turned off in the app', async () => {
    await openSettings()
    expect(await toggle().isChecked()).toBe(true)
    await toggle().click()
    await expect.poll(startCommand).toBeUndefined()
    await restart()
    expect(await toggle().isChecked()).toBe(false)
    expect(startCommand()).toBeUndefined()
  })

  // This uses the app's real folder, which only a computer for tests can do without.
  it.runIf(process.env.CI)('records a game although nobody has opened the window', async () => {
    const command = startCommand() ?? ''
    await app.close()
    const folder = join(process.env.APPDATA ?? '', 'LitePulse')
    const log = () => readFile(join(folder, 'logs', 'litepulse.log'), 'utf8').catch(() => '')
    const { valorant } = DEFAULT_GAME_SETTINGS
    const settings = { libraryFolder: app.libraryFolder, games: { valorant }, autoUpdate: false }
    await rm(folder, { recursive: true, force: true })
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'settings.json'), JSON.stringify(settings))
    await cp('dist/games', join(folder, 'games'), { recursive: true })
    const game = await PretendGame.create(app.folder, 40, [])
    const patience = { timeout: 60_000 * PATIENCE }
    try {
      spawn(command, { shell: true, detached: true, stdio: 'ignore' }).unref()
      await expect.poll(log, patience).toContain('Started by Windows')
      await expect.poll(log, patience).toContain('Encoder:')
      game.open()
      await expect.poll(log, patience).toContain('Recording VALORANT')
      await sleep(25_000)
      await game.close()
      await expect.poll(log, patience).toMatch(/Recorded VALORANT: .* kept: true/)
    } finally {
      await game.close()
      spawnSync('taskkill', ['/IM', 'LitePulse.exe', '/T', '/F'])
      console.log(await log())
      await rm(folder, { recursive: true, force: true, maxRetries: 5 })
    }
  })

  // This comes last, because the workflow then checks that uninstalling cleans up.
  it('is on from the first start, and follows the switch that Windows has for it', async () => {
    const program = realpathSync.native(process.env.LITEPULSE_APP ?? '')
    const command = `"${program}" --hidden`.toLowerCase()
    expect(startCommand()).toBe(command)

    // Some versions of Windows have another mark for "on".
    registry('add', SWITCHES, '/t', 'REG_BINARY', '/d', '060000000000000000000000', '/f')
    await restart()
    await sleep(2000)
    expect(await toggle().isChecked()).toBe(true)

    // This is what the settings of Windows write: a 3 for "off", and the time.
    registry('add', SWITCHES, '/t', 'REG_BINARY', '/d', '030000008096980000000000', '/f')
    await restart()
    expect(await toggle().isChecked()).toBe(false)
    expect(isTurnedOff()).toBe(true)

    await toggle().click()
    await expect.poll(isTurnedOff).toBe(false)
    expect(startCommand()).toBe(command)
  })
})

function registry(action: 'add' | 'delete' | 'query', key: string, ...args: string[]): string {
  return spawnSync('reg', [action, key, '/v', NAME, ...args], { encoding: 'utf8' }).stdout
}

/** What Windows runs when the player logs in, in lower case, which is all the same to it. */
function startCommand(): string | undefined {
  return registry('query', PROGRAMS)
    .match(/REG_SZ\s+(.*?)\s*$/m)?.[1]
    .toLowerCase()
}

function isTurnedOff(): boolean {
  return /REG_BINARY\s+03/.test(registry('query', SWITCHES))
}
