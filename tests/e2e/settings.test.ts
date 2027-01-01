import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GameEvent } from '../../src/shared/events.ts'
import { hasFfmpeg } from '../support/ffmpeg.ts'
import { TestApp } from './testApp.ts'

describe.skipIf(!hasFfmpeg)('the settings', () => {
  let app: TestApp
  beforeEach(async () => {
    app = await TestApp.create()
    const kill = (time: number): GameEvent => ({ kind: 'kill', time })
    const events: GameEvent[] = [
      kill(20),
      kill(24),
      kill(80),
      { kind: 'death', time: 130 },
      kill(200),
      kill(206),
      kill(209),
    ]
    await app.addVideos([{ kind: 'recording', title: 'Match', duration: 240, events }])
    await app.open()
    await app.page.getByRole('button', { name: 'Settings' }).click()
  })
  afterEach(() => app.remove())

  const field = (name: string) => app.page.getByRole('textbox', { name })
  const openGame = async () => {
    await app.page.getByRole('button', { name: 'Games', exact: true }).click()
    await app.page.getByRole('button', { name: /^VALORANT/ }).click()
  }
  const search = () => app.page.getByRole('searchbox', { name: 'Search settings' })
  const results = () => app.page.getByRole('region', { name: 'Search results' })
  const openPage = (name: string) =>
    app.page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name }).click()
  const forecast = (clips: string) =>
    app.page.getByText(`Your last recording would get ${clips}`, { exact: true }).waitFor()

  it('shows at once what the rules for clips would do, and remembers them', async () => {
    const { page } = app
    await openGame()
    await forecast('2 clips')
    await field('Kills in a row').fill('3')
    await page.keyboard.press('Enter')
    await forecast('1 clip')
    await page.getByRole('button', { name: 'Deaths' }).click()
    await forecast('2 clips')
    await field('Kills in a row').fill('99')
    await page.keyboard.press('Enter')
    await expect.poll(() => field('Kills in a row').inputValue()).toBe('5')
    await expect
      .poll(async () => (await app.savedSettings()).games.valorant?.autoClip)
      .toMatchObject({ minKills: 5, deaths: true, secondsBefore: 8 })

    await app.close()
    await app.open()
    await openGame()
    expect(await field('Kills in a row').inputValue()).toBe('5')
  })

  it('can be searched and changed right there, whatever section they are in', async () => {
    const { page } = app
    for (const [text, role, name] of [
      ['mic', 'checkbox', 'Microphone'],
      ['FPS', 'combobox', 'Frame rate'],
      ['startup', 'checkbox', 'Start with Windows'],
      ['dark mode', 'combobox', 'Theme'],
      ['hot key', 'button', 'Clip hotkey'],
      ['disk space', 'textbox', 'Storage limit'],
      ['black', 'combobox', 'Capture'],
      ['counterstrike', 'button', 'Open games'],
    ] as const) {
      await search().fill(text)
      await results().getByRole(role, { name, exact: true }).waitFor()
    }

    await search().fill('mic')
    await expect.poll(() => results().getByRole('checkbox').count()).toBe(1)
    expect(await results().getByRole('heading').allTextContents()).toEqual(['Audio'])
    await results().getByRole('checkbox', { name: 'Microphone' }).click()
    await expect.poll(async () => (await app.savedSettings()).recordMicrophone).toBe(true)

    // What a setting says can change with it, but it stays where it is.
    await search().fill('black')
    await results().getByRole('combobox', { name: 'Capture' }).selectOption('Whole screen')
    await results().getByText('Also records anything on top of the game').waitFor()

    await search().fill('valorant')
    await results().getByRole('button', { name: 'Open games' }).click()
    await page.getByRole('searchbox', { name: 'Search games' }).waitFor()
  })

  it('are all found by their titles, and belong to one', async () => {
    const { page } = app
    /** All fields in a part of the page, each with the title of its setting. */
    const fields = (part: string) =>
      page
        .getByRole('region', { name: part, exact: true })
        .locator('input, select, button')
        .evaluateAll((all) =>
          all.map((it) => {
            const name = it.ariaLabel ?? it.textContent
            const row = it.closest('label:has(p)') ?? it.parentElement?.closest('div')
            return { name, title: it.ariaLabel ?? row?.querySelector('p')?.textContent?.trim() }
          }),
        )
    const found: string[] = []
    for (const section of ['General', 'Video & audio', 'Storage', 'Hotkeys']) {
      await openPage(section)
      await page.getByRole('region', { name: section, exact: true }).waitFor()
      for (const field of await fields(section)) {
        await search().fill(field.title ?? '')
        await expect.poll(() => fields('Search results')).toContainEqual(field)
        found.push(field.title ?? '')
      }
      // Whatever isn't in a row can't be searched, and would still be there.
      await search().fill('chess')
      await results().getByText('No settings found').waitFor()
      expect(await fields('Search results')).toEqual([])
    }
    expect(found).toEqual(expect.arrayContaining(['Log', 'Save videos in', 'Play a sound']))
    expect(found.length).toBeGreaterThan(20)
  })

  it('go back to the same section after a search', async () => {
    const { page } = app
    await openPage('Storage')
    const storage = page.getByRole('region', { name: 'Storage', exact: true })
    const isBack = async () => {
      await results().waitFor({ state: 'detached' })
      await storage.getByRole('textbox', { name: 'Storage limit' }).waitFor()
      expect(await search().inputValue()).toBe('')
    }

    await search().fill('chess')
    await results().getByRole('status').getByText('No settings found').waitFor()
    await search().press('Escape')
    await isBack()

    // Also from one of the results, and with the keyboard alone.
    await page.keyboard.type('mic')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await isBack()
    await expect.poll(() => search().evaluate((it) => it === document.activeElement)).toBe(true)

    // The button at the end of the field.
    await search().fill('mic')
    await results().waitFor()
    const { width, height } = (await search().boundingBox()) ?? { width: 0, height: 0 }
    await search().click({ position: { x: width - 8, y: height / 2 } })
    await isBack()

    // While a key is being set, Escape only ends that.
    await search().fill('hotkey')
    const hotkey = results().getByRole('button', { name: 'Clip hotkey' })
    await hotkey.click()
    await page.keyboard.press('Escape')
    await expect.poll(() => hotkey.textContent()).toBe('F8')
    await openPage('General')
    await page.getByRole('region', { name: 'General' }).waitFor()
    expect(await search().inputValue()).toBe('')
  })

  it('takes a new key for clips by pressing it', async () => {
    const { page } = app
    await openPage('Hotkey')
    const hotkey = page.getByRole('button', { name: 'Clip hotkey' })
    await hotkey.click()
    await page.keyboard.press('Control+Shift+K')
    await expect.poll(() => hotkey.textContent()).toBe('Ctrl+Shift+K')
    const isRegistered = () =>
      app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Ctrl+Shift+K'))
    await expect.poll(isRegistered).toBe(true)

    // A letter on its own is needed for chatting.
    await hotkey.click()
    await page.keyboard.press('k')
    await page.keyboard.press('Escape')
    expect(await hotkey.textContent()).toBe('Ctrl+Shift+K')

    await hotkey.click()
    await page.keyboard.press('Backspace')
    await expect.poll(() => hotkey.textContent()).toBe('None')
    await expect.poll(async () => (await app.savedSettings()).clipHotkey).toBe('')
  })

  it('moves to another folder and back without losing anything', async () => {
    const other = `${app.folder}/other`
    const choose = (folder: string) =>
      app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
      }, folder)
    const count = () => app.page.getByRole('button', { name: /^Recordings/ }).textContent()

    await openPage('Storage')
    await expect.poll(count).toBe('Recordings1')
    await choose(other)
    await app.page.getByRole('button', { name: 'Change' }).click()
    await app.page.getByText(other).waitFor()
    await expect.poll(count).toBe('Recordings0')
    await choose(app.libraryFolder)
    await app.page.getByRole('button', { name: 'Change' }).click()
    await expect.poll(count).toBe('Recordings1')
  })

  it('is light at first, and switches to the dark theme at once', async () => {
    const isDark = () => app.page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)
    const background = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
    const page = () => app.page.evaluate(() => getComputedStyle(document.documentElement).color)

    expect(await isDark()).toBe(false)
    const light = { background: await background(), text: await page() }
    await openPage('General')
    await app.page.getByRole('combobox', { name: 'Theme' }).selectOption({ label: 'Dark' })
    await expect.poll(isDark).toBe(true)
    expect(await background()).not.toBe(light.background)
    expect(await page()).not.toBe(light.text)

    await app.close()
    await app.open()
    expect(await isDark()).toBe(true)
  })

  it('gives the window another color, in both themes', async () => {
    // Windows draws a part of the window itself, which has to look the same as the page.
    const colors = async () => ({
      window: await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase(),
      ),
      page: await app.page.evaluate(() => {
        const canvas = document.createElement('canvas').getContext('2d')
        if (!canvas) throw new Error('There is no canvas.')
        canvas.fillStyle = getComputedStyle(document.documentElement).backgroundColor
        canvas.fillRect(0, 0, 1, 1)
        const [red, green, blue] = canvas.getImageData(0, 0, 1, 1).data
        return `#${[red, green, blue].map((it) => it.toString(16).padStart(2, '0')).join('')}`
      }),
    })
    const seen = new Set<string>()
    await openPage('General')
    for (const theme of ['Light', 'Dark']) {
      await app.page.getByRole('combobox', { name: 'Theme' }).selectOption({ label: theme })
      for (const name of ['Sky', 'Mint', 'Peach', 'Rose', 'Graphite', 'Mono', 'Lavender']) {
        await app.page.getByRole('radio', { name }).click()
        await expect
          .poll(async () => {
            const { window, page } = await colors()
            return window === page && !seen.has(page) && seen.add(page)
          })
          .toBeTruthy()
      }
    }
    expect(seen.size).toBe(14)

    await app.page.getByRole('radio', { name: 'Mint' }).click()
    await expect.poll(async () => (await app.savedSettings()).color).toBe('mint')
    const { page } = await colors()
    await app.close()
    await app.open()
    expect(await colors()).toEqual({ window: page, page })
  })

  it('are saved before the app closes, even when the disk is slow', async () => {
    await app.evaluate(() => {
      const files = process.getBuiltinModule('node:fs/promises')
      const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')
      const { writeFile } = files
      files.writeFile = async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        await writeFile(...args)
      }
      syncBuiltinESMExports()
    })
    // Nobody waits for the answer.
    await app.page.evaluate(() => void window.litepulse.call('updateSettings', { fps: 30 }))
    await expect.poll(async () => (await app.state()).settings.fps).toBe(30)
    await app.close()
    expect((await app.savedSettings()).fps).toBe(30)
  })
})
