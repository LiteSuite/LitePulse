import { describe, expect, it } from 'vitest'
import deadlock from '../src/main/games/deadlock/index.ts'
import { readScreen } from '../src/main/games/deadlock/screen.ts'
import type { GameEvent } from '../src/shared/events.ts'
import { type DeadlockPage, drawDeadlock } from './support/deadlock.ts'

/** A page and how many seconds it stays. A countdown goes on in the meantime. */
type Scene = [seconds: number, page: DeadlockPage]

function watch(scenes: Scene[]): Array<[GameEvent['kind'], number]> {
  const detector = deadlock.createDetector()
  const events: GameEvent[] = []
  let start = 0
  let time = 0
  for (const [seconds, page] of scenes) {
    for (; time < start + seconds; time += 1 / deadlock.looksPerSecond) {
      const { returnsIn } = page
      const left = returnsIn && returnsIn - Math.floor(time - start)
      events.push(...detector.look(drawDeadlock({ ...page, returnsIn: left }, time), time, time))
    }
    start += seconds
  }
  return [...events, ...detector.flush()].map(({ kind, time: at }) => [kind, Math.round(at)])
}

const kill = (souls: number) => ({ kind: 'kill' as const, souls })
const assist = (souls: number) => ({ kind: 'assist' as const, souls })

describe('Deadlock', () => {
  it('reads every number until the player comes back', () => {
    for (let returnsIn = 0; returnsIn <= 99; returnsIn++) {
      const look = readScreen(drawDeadlock({ returnsIn }, 0))
      expect(look).toEqual({ badges: [], isDead: true, returnsIn })
    }
  })

  it('finds kills and assists, also several at once', () => {
    const events = watch([
      [5, {}],
      [4.5, { badges: [kill(801)] }],
      [5, {}],
      [2, { badges: [assist(140)] }],
      [2, { badges: [assist(140), kill(1219)] }],
      [2.5, { badges: [kill(1219), kill(305)] }],
      [2, { badges: [kill(305)] }],
      [5, {}],
    ])
    expect(events).toEqual([
      ['kill', 5],
      ['assist', 14],
      ['kill', 16],
      ['kill', 18],
    ])
  })

  it('counts a badge once, even if something hides it for a moment', () => {
    const events = watch([
      [5, {}],
      [2, { badges: [kill(801)] }],
      [1, {}],
      [1.5, { badges: [kill(801)] }],
    ])
    expect(events).toEqual([['kill', 5]])
  })

  it('counts a death once, even if the player opens the shop meanwhile', () => {
    const events = watch([
      [5, {}],
      [5, { returnsIn: 28 }],
      [4, {}],
      [19, { returnsIn: 19 }],
      [10, {}],
      [10, { returnsIn: 30 }],
    ])
    expect(events).toEqual([
      ['death', 5],
      ['death', 43],
    ])
  })

  it('leaves out what a teammate does that the player watches', () => {
    const events = watch([
      [5, {}],
      [1, { returnsIn: 28 }],
      // Whoever the player had hit before can still die right after.
      [4, { returnsIn: 27, badges: [assist(261)] }],
      [6, { returnsIn: 23 }],
      [4, { returnsIn: 17, badges: [kill(801)] }],
      [13, { returnsIn: 13 }],
      [2, {}],
      [5, { badges: [kill(305)] }],
    ])
    expect(events).toEqual([
      ['death', 5],
      ['assist', 6],
      ['kill', 35],
    ])
  })

  it("isn't confused by everything that happens in a fight", () => {
    expect(watch([[30, { isFight: true }]])).toEqual([])
    const events = watch([
      [5, { isFight: true }],
      [4.5, { isFight: true, badges: [kill(801)] }],
    ])
    expect(events).toEqual([['kill', 5]])
  })
})
