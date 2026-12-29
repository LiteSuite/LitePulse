import { DIGITS, SKULL, TEAM } from '../../src/main/games/fortnite/screen.ts'
import { Canvas, type Rgb } from './canvas.ts'
import { drawScenery, drawShape } from './shape.ts'

/** What Fortnite shows at the top of the screen. */
export interface FortnitePage {
  kills?: number
  /** Those of the team show for as long as the player is in the game, and not alone. */
  hasTeam?: boolean
  /** The name of who has eliminated the player. */
  hasName?: boolean
  /** The match is over for the player. */
  hasBars?: boolean
  /** The player looks at the map, or at a menu. */
  isMap?: boolean
  /** The bus flies over the sea. */
  isSea?: boolean
}

const LEFT = 480
const WIDTH = 1440
const HEIGHT = 144
const WHITE: Rgb = [240, 240, 240]
const RED: Rgb = [240, 50, 70]
const DARK_BLUE: Rgb = [4, 6, 70]

export function drawFortnite(page: FortnitePage, time: number): Canvas {
  const canvas = new Canvas(WIDTH, HEIGHT, page.isMap || page.isSea ? DARK_BLUE : [90, 110, 150])
  if (page.isMap) {
    canvas.fill(0, 70, WIDTH, HEIGHT - 70, [100, 30, 160])
    // The player and their level.
    canvas.fill(1385 - LEFT, 12, 46, 50, [200, 160, 130])
    canvas.fill(1443 - LEFT, 48, 300, 9, [110, 140, 230])
    return canvas
  }
  if (!page.isSea) drawScenery(canvas, time)
  if (page.kills !== undefined) {
    drawIcon(canvas, SKULL, 38, page.kills > 2 ? RED : WHITE)
    if (page.hasTeam) drawIcon(canvas, TEAM, 76, WHITE)
    drawNumber(canvas, page.kills)
  }
  if (page.hasName) {
    for (let x = 800; x < 1120; x += 20) {
      canvas.fill(x - LEFT, 62, 5, 36, [240, 215, 40])
      canvas.fill(x - LEFT, 62, 12, 7, [240, 215, 40])
      canvas.fill(x - LEFT, 91, 12, 7, [240, 215, 40])
    }
  }
  if (page.hasBars) canvas.fill(0, 0, WIDTH, 80, DARK_BLUE)
  return canvas
}

function drawIcon(canvas: Canvas, icon: string[], top: number, color: Rgb): void {
  canvas.fill(1586 - LEFT, top, 34, 30, [30, 35, 50], 0.7)
  drawShape(canvas, icon, [1586 - LEFT, top], { '#': color })
}

function drawNumber(canvas: Canvas, value: number): void {
  let right = 1577
  for (const digit of String(value).split('').reverse()) {
    const shape = DIGITS[Number(digit)]
    // There is an empty column on both sides of each shape.
    drawShape(canvas, shape, [right - shape[0].length - LEFT, 44], { '#': WHITE })
    right -= shape[0].length
  }
}
