import { describe, expect, it } from 'vitest'
import overwatch from '../src/main/games/overwatch/index.ts'
import { type MessageKind, SIGNS } from '../src/main/games/overwatch/messages.ts'
import type { GameEvent } from '../src/shared/events.ts'
import { Canvas, type Rgb } from './support/canvas.ts'
import { drawScenery, drawShape } from './support/shape.ts'

const WIDTH = 540
const HEIGHT = 810
const RED: Rgb = [190, 40, 50]
const WHITE: Rgb = [235, 235, 235]
const BLACK: Rgb = [20, 20, 25]

interface Message {
  kind: MessageKind
  from: number
  to: number
  /** Half of the width of its box, which depends on the name. */
  reach?: number
}

/** Draws the newest message at the top, as the game does. */
function draw(messages: Message[], time: number, isWatching = false): Canvas {
  const canvas = new Canvas(WIDTH, HEIGHT, [70, 90, 110])
  drawScenery(canvas, time)
  if (isWatching) {
    canvas.fill(0, 0, WIDTH, 30, [30, 35, 45])
    canvas.fill(0, 30, WIDTH, 2, [150, 170, 200])
  }
  const shown = messages.filter(({ from, to }) => time >= from && time < to).toReversed()
  for (const [row, { kind, reach = 130 }] of shown.entries()) {
    const sign = SIGNS.find((it) => it.kind === kind)
    if (!sign) throw new Error(`No sign for ${kind}`)
    const y = 650 + row * 40
    const [box, ink] = kind === 'death' ? [WHITE, BLACK] : [RED, WHITE]
    canvas.fill(WIDTH / 2 - reach, y - 16, 2 * reach, 32, box)
    const place: [number, number] = [WIDTH / 2 - reach + 8, y - Math.floor(sign.shape.length / 2)]
    drawShape(canvas, sign.shape, place, { '#': ink, '.': box })
    // The name.
    for (let x = 270 - reach + 45; x < 270 + reach - 12; x += 11) canvas.fill(x, y - 7, 6, 14, ink)
  }
  return canvas
}

function watch(messages: Message[], isWatching = false): GameEvent[] {
  const detector = overwatch.createDetector()
  const events: GameEvent[] = []
  for (let time = 0; time < 12; time += 1 / overwatch.looksPerSecond) {
    events.push(...detector.look(draw(messages, time, isWatching), time, time))
  }
  return [...events, ...detector.flush()]
}

describe('Overwatch', () => {
  it('finds each message once, although a new one moves the others down', () => {
    const events = watch([
      { kind: 'kill', from: 2, to: 5 },
      { kind: 'assist', from: 3, to: 6, reach: 90 },
      { kind: 'kill', from: 4, to: 7, reach: 160 },
      { kind: 'death', from: 9, to: 12 },
    ])
    expect(events.map(({ kind }) => kind)).toEqual(['kill', 'assist', 'kill', 'death'])
    for (const [i, time] of [2, 3, 4, 9].entries()) {
      expect(Math.abs(events[i].time - time)).toBeLessThan(0.3)
    }
  })

  it('leaves out what others do in the play of the game', () => {
    expect(watch([{ kind: 'kill', from: 2, to: 5 }], true)).toEqual([])
  })

  it('finds nothing in the scenery', () => {
    expect(watch([])).toEqual([])
  })
})
