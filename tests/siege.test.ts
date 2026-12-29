import { describe, expect, it } from 'vitest'
import siege from '../src/main/games/siege/index.ts'
import { DIGITS, ICON } from '../src/main/games/siege/screen.ts'
import type { GameEvent } from '../src/shared/events.ts'
import { Canvas, type Rgb } from './support/canvas.ts'
import { drawScenery, drawShape } from './support/shape.ts'

/** The part of a widescreen that LitePulse looks at in Siege. */
const LEFT = 792
const TOP = 252
const WIDTH = 1128
const HEIGHT = 756

const WHITE: Rgb = [235, 235, 235]
const BLUE: Rgb = [40, 110, 170]
const RED: Rgb = [190, 50, 40]

interface Moment {
  from: number
  to: number
  /** Points beside the crosshair. */
  score?: number
  /** The newest row of the feed: whose kill it was, and how long the names are. */
  row?: { team: 'blue' | 'red'; width: number }
  isDead?: boolean
}

function draw(moments: Moment[], time: number): Canvas {
  const canvas = new Canvas(WIDTH, HEIGHT, [90, 85, 75])
  drawScenery(canvas, time)
  for (const { from, to, score, row, isDead } of moments) {
    if (time < from || time >= to) continue
    if (score) drawScore(canvas, score)
    if (row) {
      const left = 1826 - LEFT - row.width
      canvas.fill(left, 286 - TOP, row.width, 24, [25, 28, 32])
      const [killer, victim] = row.team === 'blue' ? [BLUE, RED] : [RED, BLUE]
      canvas.fill(left, 286 - TOP, 110, 24, killer)
      canvas.fill(1826 - LEFT - 110, 286 - TOP, 110, 24, victim)
    }
    if (isDead) {
      const icon = ICON.map((line) => line + [...line].reverse().join(''))
      canvas.fill(830 - LEFT, 942 - TOP, 48, 54, [30, 30, 30])
      drawShape(canvas, icon, [838 - LEFT, 950 - TOP], { '#': WHITE })
    }
  }
  return canvas
}

function drawScore(canvas: Canvas, score: number): void {
  canvas.fill(1000 - LEFT, 455 - TOP, 90, 36, [30, 30, 30])
  canvas.fill(1012 - LEFT, 471 - TOP, 12, 3, WHITE)
  canvas.fill(1016 - LEFT, 466 - TOP, 3, 12, WHITE)
  let x = 1027
  for (const digit of String(score)) {
    const shape = DIGITS[Number(digit)]
    if (!shape) throw new Error(`No shape for ${digit}`)
    drawShape(canvas, shape, [x - LEFT, 463 - TOP], { '#': WHITE })
    x += shape[0].length + 2
  }
}

function watch(moments: Moment[]): GameEvent[] {
  const detector = siege.createDetector()
  const events: GameEvent[] = []
  for (let time = 0; time < 14; time += 1 / siege.looksPerSecond) {
    events.push(...detector.look(draw(moments, time), time, time))
  }
  return [...events, ...detector.flush()]
}

const kinds = (events: GameEvent[]) => events.map(({ kind }) => kind)

describe('Rainbow Six Siege', () => {
  it('finds kills, assists and deaths', () => {
    const events = watch([
      { from: 2, to: 4, score: 120, row: { team: 'blue', width: 300 } },
      { from: 6, to: 8, score: 75, row: { team: 'blue', width: 340 } },
      { from: 10, to: 14, isDead: true, row: { team: 'red', width: 320 } },
    ])
    expect(kinds(events)).toEqual(['kill', 'assist', 'death'])
    for (const [i, time] of [2, 6, 10].entries()) {
      expect(Math.abs(events[i].time - time)).toBeLessThan(0.6)
    }
  })

  it('adds up two kills in a row', () => {
    const events = watch([
      { from: 2, to: 3.2, score: 100, row: { team: 'blue', width: 300 } },
      { from: 3.2, to: 5, score: 200, row: { team: 'blue', width: 350 } },
    ])
    expect(kinds(events)).toEqual(['kill', 'kill'])
  })

  it("leaves out points for something else, and other people's kills", () => {
    const events = watch([
      // Such as for planting the defuser.
      { from: 2, to: 4, score: 100 },
      { from: 6, to: 8, row: { team: 'blue', width: 300 } },
      { from: 10, to: 12, score: 100, row: { team: 'red', width: 300 } },
    ])
    expect(events).toEqual([])
  })
})
