import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { connect, disconnect } from '../src/main/games/rocketleague/integration.ts'
import { MatchStats } from '../src/main/games/rocketleague/matchStats.ts'
import { MessageReader } from '../src/main/games/rocketleague/messages.ts'
import type { GameEvent } from '../src/shared/events.ts'
import { OWN_SETTINGS, RocketLeague, write, writeLog } from './support/rocketLeague.ts'

const IMAGE = { width: 0, height: 0, data: new Uint8Array() }

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'litepulse-'))
})
afterEach(() => rm(folder, { recursive: true }))

describe('events in Rocket League', () => {
  let port: number
  let game: RocketLeague
  let detector: MatchStats
  let recordingSince: number

  const videoTime = () => (performance.now() - recordingSince) / 1000
  const look = (now = videoTime()) => detector.look(IMAGE, now, now)
  const kinds = (events: GameEvent[]) => events.map(({ kind }) => kind)
  const arrive = () => sleep(60)

  beforeEach(async () => {
    port = await findPort()
  })
  afterEach(async () => {
    await game.stop()
    try {
      detector.flush()
    } catch {
      // One of the tests is about that.
    }
  })

  async function open(hasLog = true): Promise<void> {
    if (hasLog) await writeLog(folder)
    game = await RocketLeague.start(port)
    detector = new MatchStats(port, folder)
    recordingSince = performance.now()
    look()
    await expect.poll(() => game.listeners).toBe(1)
    await arrive()
  }

  it('are what the player does, and not the others', async () => {
    await open()
    game.start('first')
    game.add('Goals')
    game.add('Goals', 0)
    game.add('Saves')
    game.add('Assists')
    game.add('Demos', 2)
    game.add('Demos')
    game.end(1)
    await arrive()
    expect(kinds(look())).toEqual(['goal', 'save', 'assist', 'demolition', 'victory'])
    expect(look()).toEqual([])
  })

  it('include the goal that wins the match, and start again with the next one', async () => {
    await open()
    // The recording has begun in the middle of a match.
    game.players[1].Goals = 2
    game.update()
    game.end(1)
    game.add('Goals')
    game.start('second')
    game.add('Saves')
    game.end(0)
    await arrive()
    expect(kinds(look())).toEqual(['victory', 'goal', 'save'])
  })

  it('have the time at which the game has told about them', async () => {
    await open()
    game.start('first')
    await sleep(300)
    const time = videoTime()
    game.add('Goals')
    await sleep(500)
    const [goal] = look()
    expect(Math.abs(goal.time - time)).toBeLessThan(0.1)
  })

  it('are found without a log, by the car that the camera follows', async () => {
    await open(false)
    game.start('first')
    game.isReplay = true
    game.target = 0
    game.add('Goals', 0)
    game.isReplay = false
    game.target = 1
    game.update()
    game.add('Goals')
    // From now on, it's clear who the player is.
    game.target = 0
    game.add('Saves', 0)
    game.add('Saves')
    await arrive()
    expect(kinds(look())).toEqual(['goal', 'save'])
  })

  it('are found without a log if nobody else is on the team', async () => {
    await open(false)
    game.players.shift()
    game.start('first')
    game.add('Goals', 0)
    game.add('Goals', 1)
    await arrive()
    expect(kinds(look())).toEqual(['goal'])
  })

  it("aren't those of a match that the player only watches", async () => {
    await open()
    game.start('first')
    game.add('Goals')
    game.players.splice(1, 1)
    game.target = 0
    game.start('second')
    game.add('Goals', 0)
    game.end(1)
    await arrive()
    expect(kinds(look())).toEqual(['goal'])
  })

  it('go on after the game has been closed and opened again', async () => {
    await open()
    game.start('first')
    game.add('Goals')
    await arrive()
    await game.stop()
    await arrive()
    game = await RocketLeague.start(port)
    const events = look(20)
    await expect.poll(() => game.listeners).toBe(1)
    game.start('second')
    game.add('Saves')
    await arrive()
    expect(kinds([...events, ...look(21)])).toEqual(['goal', 'save'])
  })

  it("say so if they can't be found", async () => {
    await open(false)
    game.start('first')
    await arrive()
    expect(() => detector.flush()).toThrow("doesn't say who is playing")

    const unreachable = new MatchStats(await findPort(), folder)
    expect(unreachable.look(IMAGE, 1, 1)).toEqual([])
    await arrive()
    expect(() => unreachable.look(IMAGE, 301, 301)).toThrow("Can't reach the game")
    unreachable.flush()
  })
})

it('takes messages apart, wherever they are cut', () => {
  const messages = [{ a: '}{"\\' }, { b: { c: [1, { d: 'é' }] } }, {}]
  const text = messages.map((message) => JSON.stringify(message)).join('')
  for (let cut = 0; cut <= text.length; cut++) {
    const reader = new MessageReader()
    expect([...reader.add(text.slice(0, cut)), ...reader.add(text.slice(cut))]).toEqual(messages)
  }
})

describe('the settings of Rocket League', () => {
  const file = (name: string) => join(folder, 'game', 'TAGame', 'Config', name)
  const settings = (rate: string) =>
    `[TAGame.MatchStatsExporter_TA]\r\nPort=49123\r\n${rate}WebPort=49124\r\n`
  const read = (path: string) => readFile(path, 'utf8')
  const change = (isOn: boolean) =>
    (isOn ? connect : disconnect)(join(folder, 'game'), join(folder, 'home'))

  it('are changed once, and back again', async () => {
    const own = join(folder, 'home', OWN_SETTINGS)
    await write(file('DefaultStatsAPI.ini'), settings('PacketSendRate=0.0\r\n'))
    await write(own, settings(''))
    expect(await change(true)).toBe(true)
    expect(await read(file('DefaultStatsAPI.ini'))).toBe(settings('PacketSendRate=4\r\n'))
    expect(await read(own)).toContain('[TAGame.MatchStatsExporter_TA]\r\nPacketSendRate=4\r\n')
    expect(await change(true)).toBe(false)
    await change(false)
    expect(await read(file('DefaultStatsAPI.ini'))).toBe(settings('PacketSendRate=0\r\n'))
  })

  it('stay as they are if another program needs them', async () => {
    await write(file('TAStatsAPI.ini'), settings('PacketSendRate=30\r\n'))
    expect(await change(true)).toBe(false)
    await change(false)
    expect(await read(file('TAStatsAPI.ini'))).toBe(settings('PacketSendRate=30\r\n'))
  })

  it('have to be there', async () => {
    await expect(change(true)).rejects.toThrow("doesn't have the settings")
  })
})

async function findPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return port
}
