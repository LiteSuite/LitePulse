import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GameLogs } from '../src/main/games/minecraft/gameLogs.ts'
import { readMessage } from '../src/main/games/minecraft/messages.ts'
import { GAMES } from '../src/shared/games.ts'
import { MinecraftLog } from './support/minecraftLog.ts'

const IMAGE = { width: 0, height: 0, data: new Uint8Array() }

describe('the messages of Minecraft', () => {
  const read = (message: string) => readMessage(message, 'Steve')

  it('tell of achievements in every version', () => {
    for (const [text, name] of [
      ['Steve has made the advancement [Stone Age]', 'Stone Age'],
      ['Steve has completed the challenge [How Did We Get Here?]', 'How Did We Get Here?'],
      ['Steve has reached the goal [Zombie Doctor]', 'Zombie Doctor'],
      ['Steve has just earned the achievement [Taking Inventory]', 'Taking Inventory'],
      ['[VIP] [Survival]Steve has made the advancement [Brackets [1]]', 'Brackets [1]'],
    ])
      expect(read(text)).toEqual({ kind: 'achievement', name })
  })

  it('tell of deaths of all kinds', () => {
    for (const how of [
      'died',
      'drowned whilst trying to escape Drowned',
      'was slain by Zombie',
      'was slain by Alex using [Excalibur]',
      'was shot by Skeleton',
      'was shot by a skull from Wither',
      'was blown up by Creeper',
      'blew up',
      'was killed by [Intentional Game Design]',
      'was killed by Witch using magic',
      'hit the ground too hard',
      'fell from a high place',
      'fell off a ladder',
      'fell out of the world',
      'was doomed to fall by Ghast',
      'tried to swim in lava',
      'burned to death',
      'was burned to a crisp while fighting Blaze',
      'walked into a cactus while trying to escape Spider',
      'was squashed by a falling anvil',
      'was impaled on a stalagmite',
      "didn't want to live in the same world as Wither",
      'was obliterated by a sonically-charged shriek',
      'left the confines of this world',
      'withered away',
    ])
      expect(read(`Steve ${how}`), how).toEqual({ kind: 'death' })
  })

  it('leave out everybody else, and what players write', () => {
    for (const text of [
      'Alex was slain by Steve',
      'Steve2 was slain by Zombie',
      'xSteve drowned',
      'Alex has made the advancement [Stone Age]',
      '<Steve> Steve drowned',
      '<Alex> Steve was slain by me',
      '[VIP] Alex: Steve drowned',
      '* Steve died',
      'Steve joined the game',
      'Steve fell asleep',
      'Steve was kicked',
      'Steve has made the advancement',
    ])
      expect(read(text), text).toBeUndefined()
  })
})

describe('the log of Minecraft', () => {
  let home: string
  let log: MinecraftLog
  let detector: GameLogs
  let now: number

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'litepulse-'))
    log = new MinecraftLog(home)
    detector = new GameLogs(home)
    now = 100
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  const look = (seconds = 0.5) => {
    now += seconds
    return detector.look(IMAGE, now, now)
  }

  it('has what happens during the recording, and when', () => {
    log.start()
    log.chat('Steve_1 drowned')
    expect(look()).toEqual([])
    log.chat('Steve_1 has made the advancement [Stone Age]')
    expect(look()).toEqual([{ kind: 'achievement', name: 'Stone Age', time: now }])
    log.chat('Steve_1 was slain by Zombie')
    log.chat('Alex was slain by Zombie')
    expect(look()).toEqual([{ kind: 'death', time: now }])
    expect(detector.flush()).toEqual([])
  })

  it('knows when something happened that is only read later', () => {
    log.start()
    look()
    log.chat('Steve_1 drowned', new Date(Date.now() - 40_000))
    const [{ time }] = look(60)
    expect(Math.abs(time - (now - 40))).toBeLessThanOrEqual(1)
  })

  it('counts a message once that the game and its own server write', () => {
    log.start()
    look()
    log.add('Server thread/INFO', 'Steve_1 blew up')
    expect(look()).toHaveLength(1)
    log.chat('Steve_1 blew up')
    expect(look()).toEqual([])
    look(10)
    log.chat('Steve_1 blew up', new Date(Date.now() + 10_000))
    expect(look()).toHaveLength(1)
  })

  it('can be written by any launcher, with mods, or in an old version', () => {
    log.start('Somebody')
    const prism = new MinecraftLog(home, 'AppData/Roaming/PrismLauncher/instances/Mods/.minecraft')
    prism.start('Alex')
    look()
    const clock = new Date().toTimeString().slice(0, 8)
    prism.write(
      `[28Dec2026 ${clock}.123] [Render thread/INFO] [net.minecraft.client.gui.components.ChatComponent/]: [System] [CHAT] Alex drowned\n`,
    )
    expect(look()).toHaveLength(1)
    prism.write(`[${clock}] [Client thread/INFO]: [CHAT] §cAlex§r fell from a high place\n`)
    expect(look()).toHaveLength(1)
    prism.write(`[${clock}] [Render thread/INFO]: [System] [CH`)
    expect(look()).toEqual([])
    prism.write('AT] Alex blew up\r\n')
    expect(look()).toHaveLength(1)
  })

  it('starts again when the game is opened', () => {
    log.start()
    for (let i = 0; i < 20; i++) log.chat('Something from the last time')
    look()
    log.start('Alex')
    log.chat('Alex drowned')
    expect(look()).toHaveLength(1)
  })

  it('complains when there is none, or none that helps', () => {
    look()
    expect(() => detector.flush()).toThrow('no log')
    log.start()
    look(20)
    expect(detector.flush()).toEqual([])
    look(400)
    expect(detector.flush()).toEqual([])
    // The player uses a launcher that LitePulse doesn't know.
    detector = new GameLogs(home)
    look()
    look(400)
    expect(() => detector.flush()).toThrow('no log')
  })
})

it('tells the window of Minecraft from other programs written in Java', () => {
  const isGame = (title: string) => GAMES.minecraft.title?.test(title)
  for (const title of [
    'Minecraft 1.8.9',
    'Minecraft* 1.21.4 - Singleplayer',
    'Minecraft 1.21 - Multiplayer (3rd-party Server)',
    'Lunar Client 1.21.4 (v2.19.0)',
    'All the Mods 10 - Minecraft 1.21.1',
  ])
    expect(isGame(title), title).toBe(true)
  for (const title of ['Minecraft server', 'Minecraft Launcher', 'Prism Launcher', '', 'IntelliJ'])
    expect(isGame(title), title).toBe(false)
})
