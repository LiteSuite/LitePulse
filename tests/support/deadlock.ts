import { type Badge, DIGITS } from '../../src/main/games/deadlock/screen.ts'
import { Canvas, type Rgb } from './canvas.ts'
import { drawScenery, drawShape } from './shape.ts'

/** What Deadlock shows in the middle of the screen. */
export interface DeadlockPage {
  /** From left to right. */
  badges?: Array<{ kind: Badge['kind']; souls: number }>
  /** The player is dead, and comes back in this many seconds. */
  returnsIn?: number
  /** Everything around the badges is red, and things in the color of the souls fly by. */
  isFight?: boolean
}

const LEFT = 636
const TOP = 270
const MINT: Rgb = [150, 245, 205]
const COLORS = {
  kill: { label: [225, 70, 25], inside: [45, 8, 3] },
  assist: { label: [240, 200, 60], inside: [120, 25, 10] },
} satisfies Record<string, { label: Rgb; inside: Rgb }>

export function drawDeadlock(page: DeadlockPage, time: number): Canvas {
  const canvas = new Canvas(648, 594, page.isFight ? [150, 40, 30] : [80, 75, 70])
  drawScenery(canvas, time)
  if (page.isFight) {
    for (let i = 0; i < 4; i++) {
      canvas.fill((i * 190 + Math.floor(time * 90)) % 600, 28 + i * 6, 40, 16, MINT)
    }
  }
  const { badges = [], returnsIn } = page
  for (const [i, badge] of badges.entries()) {
    drawBadge(canvas, badge, 960 - LEFT + Math.round((i - (badges.length - 1) / 2) * 103))
  }
  if (returnsIn !== undefined) drawBox(canvas, returnsIn)
  return canvas
}

function drawBadge(
  canvas: Canvas,
  { kind, souls }: { kind: Badge['kind']; souls: number },
  middle: number,
) {
  const { label, inside } = COLORS[kind]
  for (let y = -40; y <= 40; y++) {
    for (let x = -40; x <= 40; x++) {
      const distance = Math.hypot(x, y)
      if (distance > 39) continue
      canvas.blend(middle + x, 302 - TOP + y, distance > 31 ? [220, 30, 20] : inside, 1)
    }
  }
  for (let x = -22; x < 22; x += 9) canvas.fill(middle + x, 286 - TOP, 6, 9, label)

  // The sign, and digits with the lines of a clock.
  const digits = String(souls)
  let left = middle - Math.round((digits.length * 10 + 9) / 2)
  canvas.fill(left, 308 - TOP, 5, 10, MINT)
  for (const digit of digits) {
    left += 10
    drawDigit(canvas, Number(digit), left, 308 - TOP)
  }
}

/** Which lines each digit has: top, both on the left, middle, both on the right, bottom. */
const LINES = ['1110111', '0000110', '1011101', '1001111', '0101110', '1101011', '1111011'].concat(
  ...['1000110', '1111111', '1101111'],
)

function drawDigit(canvas: Canvas, value: number, x: number, y: number): void {
  const [top, upperLeft, lowerLeft, middle, upperRight, lowerRight, bottom] = LINES[value]
  const line = (isThere: string, at: [number, number, number, number]) => {
    if (isThere === '1') canvas.fill(...at, MINT)
  }
  line(top, [x, y, 8, 2])
  line(middle, [x, y + 4, 8, 2])
  line(bottom, [x, y + 8, 8, 2])
  line(upperLeft, [x, y, 3, 5])
  line(lowerLeft, [x, y + 5, 3, 5])
  line(upperRight, [x + 5, y, 3, 5])
  line(lowerRight, [x + 5, y + 5, 3, 5])
}

function drawBox(canvas: Canvas, seconds: number): void {
  canvas.fill(810 - LEFT, 796 - TOP, 200, 50, [254, 86, 86])
  canvas.fill(1010 - LEFT, 796 - TOP, 100, 50, [20, 20, 20])
  for (let x = 830; x < 980; x += 14) canvas.fill(x - LEFT, 811 - TOP, 9, 20, [60, 10, 10])
  const shapes = [...String(seconds)].map((digit) => DIGITS[Number(digit)])
  const width = shapes.reduce((sum, [{ length }]) => sum + length + 3, -3)
  let left = 1060 - LEFT - Math.round(width / 2)
  for (const shape of shapes) {
    drawShape(canvas, shape, [left, 809 - TOP], { '#': [240, 240, 235] })
    left += shape[0].length + 3
  }
}
