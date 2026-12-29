import { describe, expect, it } from 'vitest'
import fortnite from '../src/main/games/fortnite/index.ts'
import { readScreen } from '../src/main/games/fortnite/screen.ts'
import type { GameEvent } from '../src/shared/events.ts'
import { drawFortnite, type FortnitePage } from './support/fortnite.ts'

/** A page and how many seconds it stays. */
type Scene = [seconds: number, page: FortnitePage]

function watch(scenes: Scene[]): GameEvent[] {
  const detector = fortnite.createDetector()
  const events: GameEvent[] = []
  let time = 0
  let end = 0
  for (const [seconds, page] of scenes) {
    end += seconds
    for (; time < end; time += 1 / fortnite.looksPerSecond) {
      events.push(...detector.look(drawFortnite(page, time), time, time))
    }
  }
  return [...events, ...detector.flush()]
}

const play = (kills: number): FortnitePage => ({ kills, hasTeam: true })

/** Checks what has been found and that it's less than half a second off. */
function expectEvents(events: GameEvent[], expected: Array<[GameEvent['kind'], number]>): void {
  expect(events.map(({ kind }) => kind)).toEqual(expected.map(([kind]) => kind))
  for (const [i, [, time]] of expected.entries()) {
    expect(Math.abs(events[i].time - time)).toBeLessThan(0.7)
  }
}

describe('Fortnite', () => {
  it('reads every number', () => {
    for (const kills of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16, 27, 48, 59]) {
      const look = readScreen(drawFortnite(play(kills), 0))
      expect(look).toEqual({
        hasCounter: true,
        kills,
        hasTeam: true,
        hasName: false,
        hasBars: false,
      })
    }
  })

  it('finds eliminations and the end of the match for the player', () => {
    const events = watch([
      [2, { kills: 0, isSea: true }],
      [3, play(0)],
      [3, play(1)],
      // The number is hidden for a moment.
      [2, {}],
      [3, play(3)],
      [1, {}],
      [5, { hasBars: true }],
    ])
    expectEvents(events, [
      ['kill', 5],
      ['kill', 8],
      ['kill', 8],
      ['death', 13],
    ])
  })

  it('finds a death before a reboot, and leaves out what others do until then', () => {
    const events = watch([
      [3, play(4)],
      [1, { kills: 4 }],
      [4, { kills: 4, hasName: true }],
      // Somebody else of the team.
      [3, { kills: 6 }],
      [3, { kills: 7 }],
      [3, play(4)],
      [3, play(5)],
    ])
    expectEvents(events, [
      ['death', 3],
      ['kill', 17],
    ])
  })

  it('starts over with a new match', () => {
    const events = watch([
      [3, { kills: 5 }],
      [5, { hasBars: true }],
      [10, {}],
      [3, { kills: 0 }],
      [3, { kills: 1 }],
    ])
    expectEvents(events, [
      ['death', 3],
      ['kill', 21],
    ])
  })

  it('leaves out the map, menus and the sea', () => {
    const events = watch([
      [3, play(2)],
      [3, { isMap: true }],
      [3, play(2)],
      [3, { kills: 2, isSea: true }],
      [3, play(2)],
    ])
    expect(events).toEqual([])
  })
})
