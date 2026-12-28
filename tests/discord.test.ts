import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DiscordStatus } from '../src/main/discord.ts'
import { Discord, discordAddress } from './support/discord.ts'

let folder: string
let discord: Discord
let status: DiscordStatus
const logged: string[] = []
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'litepulse-'))
  discord = new Discord()
  logged.length = 0
  const addresses = [join(folder, 'nobody'), discordAddress(folder)]
  status = new DiscordStatus({ addresses, retry: 200, log: (line) => logged.push(line) })
})
afterEach(async () => {
  status.show(undefined)
  await discord.close()
  await rm(folder, { recursive: true, force: true })
})

const since = 1_800_000_000_400
const shows = (activity: unknown) =>
  vi.waitFor(() => expect(discord.shown).toEqual(activity), { timeout: 5000 })
const VALORANT = expect.objectContaining({
  name: 'Clipping VALORANT',
  state: 'with LitePulse',
  timestamps: { start: 1_800_000_000 },
})

it('shows the game while it is recorded, and nothing afterwards', async () => {
  await discord.open(discordAddress(folder))
  status.show({ game: 'valorant', since })
  status.show({ game: 'valorant', since })
  await shows(VALORANT)
  expect(discord.hellos).toEqual([{ v: 1, client_id: expect.stringMatching(/^\d+$/) }])

  status.show({ game: 'league', since })
  await shows(expect.objectContaining({ name: 'Clipping League of Legends' }))
  status.show(undefined)
  await shows(undefined)
  expect(discord.asked).toHaveLength(2)
  expect(logged).toEqual([])
})

it('puts the game below the title if Discord has its own', async () => {
  discord.hasOwnTitles = false
  await discord.open(discordAddress(folder))
  status.show({ game: 'valorant', since })
  await vi.waitFor(() => expect(discord.asked).toHaveLength(2))
  expect(discord.shown).toMatchObject({ details: 'Clipping VALORANT' })
  expect(discord.shown).not.toHaveProperty('name')
  expect(logged).toHaveLength(1)
  // It knows that by now.
  status.show({ game: 'league', since })
  await vi.waitFor(() => expect(discord.asked).toHaveLength(3))
})

it('waits for Discord, and comes back after a restart of it', async () => {
  status.show({ game: 'valorant', since })
  await new Promise((resolve) => setTimeout(resolve, 300))
  await discord.open(discordAddress(folder))
  await shows(VALORANT)
  await discord.close()
  discord = new Discord()
  await discord.open(discordAddress(folder))
  await shows(VALORANT)
})

it('shows nothing if the game is over before Discord is there', async () => {
  await discord.open(discordAddress(folder))
  status.show({ game: 'valorant', since })
  status.show(undefined)
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(discord.asked).toEqual([])
})
