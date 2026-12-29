/**
 * Finds what Deadlock shows about the player. None of it depends on the language or on names:
 *
 *   a badge  takes the place of an enemy's picture above the crosshair, with the souls that the
 *            player gets in mint, and "kill" in orange or "assist" in yellow above that
 *   the box  below the middle says in how many seconds the player comes back
 */

import type { RgbImage, View } from '../detector.ts'

/**
 * From above the badges to below the box. For every common resolution, these are whole and even
 * numbers of pixels.
 */
export const VIEW: View = { left: -0.3, right: 0.3, top: 0.25, height: 0.55 }

/** Where that is on a widescreen with 1080 lines. All positions in this file are for one. */
const LEFT = 960 + VIEW.left * 1080
const TOP = VIEW.top * 1080

export interface Badge {
  kind: 'kill' | 'assist'
  /** Which pixels of its number are bright, to tell one badge from another. */
  souls: boolean[]
}

export interface Look {
  /** From left to right. */
  badges: Badge[]
  /** The player waits to come back. */
  isDead: boolean
  /** In how many seconds that is, if it can be read. */
  returnsIn?: number
}

export function readScreen(image: RgbImage): Look {
  const isDead = hasBox(image)
  return { badges: findBadges(image), isDead, returnsIn: isDead ? readNumber(image) : undefined }
}

const SOULS_TOP = 305
const SOULS_HEIGHT = 17
/** The number of souls and its sign are at least this wide, and never wider than the badge. */
const MIN_SOULS = 24
export const SOULS_WIDTH = 76
/** The widest space between two of its characters. */
const MAX_SPACE = 13

const LABEL_TOP = 284
const LABEL_HEIGHT = 13
/** How far the label reaches to both sides at most. */
const LABEL_REACH = 32
/** How many pixels of the label have to be in its color. */
const MIN_LABEL = 60

const BADGE_Y = 302
/** The glow around the badge is this far from its middle. */
const GLOW = [33, 38]
const MIN_GLOW = 0.55

type Test = (r: number, g: number, b: number) => boolean
const isMint: Test = (r, g, b) => g > 130 && g - r > 32 && b - r > 8 && g > b
const isYellow: Test = (r, g, b) => r > 170 && g > 125 && b < 130 && r - b > 80 && r - g < 95
const isOrange: Test = (r, g, b) => r > 165 && r - g > 90 && g - b > 12 && g > 45
const isRed: Test = (r, g, b) => r > 90 && r - g > 45 && r - b > 30

function findBadges(image: RgbImage): Badge[] {
  const badges: Badge[] = []
  let start = -1
  let last = -1
  // The number is the only thing in this color, so its columns show where a badge could be.
  for (let x = LEFT; x <= LEFT + image.width; x++) {
    const isInk =
      x < LEFT + image.width && countIn(image, x, SOULS_TOP, 1, SOULS_HEIGHT, isMint) > 1
    if (isInk) {
      if (start < 0) start = x
      last = x
    } else if (start >= 0 && x - last > MAX_SPACE) {
      const badge = readBadge(image, start, last + 1)
      if (badge) badges.push(badge)
      start = -1
    }
  }
  return badges
}

function readBadge(image: RgbImage, start: number, end: number): Badge | undefined {
  const width = end - start
  if (width < MIN_SOULS || width > SOULS_WIDTH) return
  // Everything in a badge is centered.
  const middle = Math.round((start + end) / 2)
  if (glowAround(image, middle) < MIN_GLOW) return

  const left = middle - LABEL_REACH
  const count = (test: Test) => countIn(image, left, LABEL_TOP, 2 * LABEL_REACH, LABEL_HEIGHT, test)
  const isAssist = count(isYellow) >= MIN_LABEL
  if (!isAssist && count(isOrange) < MIN_LABEL) return
  const souls: boolean[] = []
  for (let y = 0; y < SOULS_HEIGHT; y++) {
    for (let x = -SOULS_WIDTH / 2; x < SOULS_WIDTH / 2; x++) {
      souls.push(matches(image, middle + x, SOULS_TOP + y, isMint))
    }
  }
  return { kind: isAssist ? 'assist' : 'kill', souls }
}

/** How much of the ring around a badge is red. */
function glowAround(image: RgbImage, middle: number): number {
  let hits = 0
  const steps = 32
  for (let i = 0; i < steps; i++) {
    const angle = (2 * Math.PI * i) / steps
    const isGlow = GLOW.some((distance) =>
      matches(
        image,
        middle + distance * Math.cos(angle),
        BADGE_Y + distance * Math.sin(angle),
        isRed,
      ),
    )
    if (isGlow) hits++
  }
  return hits / steps
}

const BOX_TOP = 796
const BOX_LEFT = 810
/** Where its red part ends and the dark one begins. */
const BOX_BORDER = 1010
const BOX_RIGHT = 1110
/** Lines above and below the text. */
const BOX_LINES = [4, 7, 42, 45]

const isBoxRed: Test = (r, g, b) =>
  r > 190 && g > 45 && g < 135 && Math.abs(g - b) < 40 && r - g > 100
const isBoxDark: Test = (r, g, b) => Math.max(r, g, b) < 60

function hasBox(image: RgbImage): boolean {
  let hits = 0
  let places = 0
  for (const line of BOX_LINES) {
    for (let x = BOX_LEFT + 4; x < BOX_RIGHT - 4; x += 6) {
      if (Math.abs(x - BOX_BORDER) < 5) continue
      places++
      if (matches(image, x, BOX_TOP + line, x < BOX_BORDER ? isBoxRed : isBoxDark)) hits++
    }
  }
  return hits > 0.92 * places
}

/** The digits in the box. `#` is white, `.` is dark, and a space can be either. */
export const DIGITS = [
  [
    '....... #####  ......',
    '.... ########### ....',
    '... ############# ...',
    '.. ############### ..',
    '..#################..',
    '. #######.. #######..',
    '.###### .....###### .',
    ' ##### .......######.',
    '######........ ##### ',
    '######.........##### ',
    '######.........######',
    '######.........##### ',
    '##### ......... #### ',
    '######.........##### ',
    '######.........##### ',
    '######.........#####.',
    ' ##### .......######.',
    '.######.......######.',
    '.######...... ######.',
    '. #################..',
    '..#################..',
    '...###############...',
    '....#############....',
    '......#########......',
    '.......#######.......',
  ],
  [
    '......# ',
    '....####',
    '..######',
    ' #######',
    '########',
    ' #######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '..######',
    '...#### ',
  ],
  [
    '.. ######## .....',
    ' #############...',
    ' ############# ..',
    ' ############## .',
    ' ###############.',
    ' #### ..########.',
    '..........###### ',
    '..........###### ',
    '..........######.',
    '..........######.',
    '..........##### .',
    '......... ##### .',
    '.........######..',
    '........######...',
    '.......######....',
    '...... ##### ....',
    '..... ##### .....',
    '.... ##### ......',
    '....######.......',
    '...############# ',
    '..###############',
    '.################',
    ' ################',
    '#################',
    '################ ',
  ],
  [
    '.. ######### ....',
    '.##############..',
    ' ##############..',
    ' ###############.',
    ' ############### ',
    ' ####.....#######',
    '...........##### ',
    '...........##### ',
    '...........#####.',
    '......... #####..',
    '.... #########...',
    '....######### ...',
    '....########## ..',
    '....############.',
    '..........###### ',
    '...........######',
    '...........######',
    '...........######',
    '.........########',
    ' ###############.',
    '################.',
    '###############..',
    '############# ...',
    '########## ......',
    ' #### ...........',
  ],
  [
    '....#### ...........',
    '...######...........',
    '...######...........',
    '...######...#####...',
    '...#####....##### ..',
    '...#####....######..',
    '.. #####....##### ..',
    '..######....##### ..',
    '..#####.....##### ..',
    '..#####.....######..',
    '..#####.....##### ..',
    '.##### .....##### ..',
    '.######.....######..',
    '.##################.',
    '.###################',
    ' ###################',
    '####################',
    '####################',
    ' ################## ',
    '........... ######..',
    '............##### ..',
    '............##### ..',
    '............##### ..',
    '............#####...',
    '............ ####...',
  ],
  [
    '.. ############ .',
    '.############### ',
    '.############### ',
    '. ############## ',
    '.###############.',
    '.############## .',
    '.######..........',
    '.##### ..........',
    '.##### ..........',
    '.######..........',
    '.#############...',
    '.############## .',
    '.############### ',
    '. ###############',
    '...........######',
    '........... #####',
    '........... #####',
    '...........######',
    '.........########',
    '.############### ',
    '################.',
    '############## ..',
    '#############....',
    '########## ......',
    '.###  ...........',
  ],
  [
    '.............  #...',
    '........ ########..',
    '...... ##########..',
    '.....########### ..',
    '....############ ..',
    '...#############...',
    '..########.........',
    '.#######...........',
    '.######............',
    ' ##### ... ## .....',
    '################...',
    '#################..',
    '##################.',
    '####### ...#######.',
    '##### ...... ##### ',
    '#####........######',
    '#####........######',
    '######.......##### ',
    '###### ..... ##### ',
    '.########  #######.',
    '.################ .',
    '..###############..',
    '...#############...',
    '....###########....',
    '......#######......',
  ],
  [
    '  ############  .',
    '#################',
    '#################',
    '################ ',
    '################.',
    ' #####   #######.',
    '..........##### .',
    '......... #####..',
    '.........######..',
    '.........##### ..',
    '........ #####...',
    '........######...',
    '........##### ...',
    '.......######....',
    '.......##### ....',
    '...... ##### ....',
    '......######.....',
    '......######.....',
    '..... #####......',
    '.....######......',
    '.... ##### ......',
    '....###### ......',
    '....######.......',
    '... ##### .......',
    '....#####........',
  ],
  [
    '...... ##### ......',
    '...############....',
    '.. ############# ..',
    '..###############..',
    '.################ .',
    '.#######.. #######.',
    '.##### .....######.',
    '.#####.......#### .',
    '.##### ......####..',
    '.###### ....#####..',
    '..############# ...',
    '...############....',
    '....###########....',
    '...##############..',
    '..####....####### .',
    '.####....... #####.',
    ' ####........######',
    '#####........######',
    '##### .......######',
    '#########  ########',
    '##################.',
    '.################ .',
    '..###############..',
    '.. ############ ...',
    '.....########......',
  ],
  [
    '......###### ......',
    '...############....',
    '..##############...',
    '.################..',
    '.################ .',
    '####### ..########.',
    '######..... ######.',
    '#####....... ######',
    '#####........######',
    '#####........######',
    '##### .......######',
    ' ######    ########',
    '.##################',
    '. ################ ',
    '.. ####### .######.',
    '............######.',
    '...........###### .',
    '..........#######..',
    '........######## ..',
    '..#############....',
    '..############ ....',
    '..########### .....',
    '..######### .......',
    '..########.........',
    '...# ..............',
  ],
]
const DIGITS_TOP = 809
const isWhite: Test = (r, g, b) => Math.min(r, g, b) > 130
/** How much of a digit's shape has to be there. */
const MIN_DIGIT = 0.86

function readNumber(image: RgbImage): number | undefined {
  let text = ''
  let start = -1
  for (let x = BOX_BORDER + 5; x < BOX_RIGHT - 5; x++) {
    const isInk = countIn(image, x, DIGITS_TOP, 1, DIGITS[0].length, isWhite) > 0
    if (isInk && start < 0) start = x
    if (isInk || start < 0) continue
    text += readDigit(image, start, x) ?? '?'
    start = -1
  }
  return /^\d\d?$/.test(text) ? Number(text) : undefined
}

function readDigit(image: RgbImage, start: number, end: number): number | undefined {
  let best = { value: -1, hits: MIN_DIGIT }
  for (const [value, shape] of DIGITS.entries()) {
    const [{ length: width }] = shape
    if (Math.abs(end - start - width) > 4) continue
    const middle = Math.round((start + end - width) / 2)
    for (const left of [middle - 1, middle, middle + 1]) {
      let hits = 0
      let places = 0
      for (const [y, line] of shape.entries()) {
        for (let x = 0; x < width; x++) {
          if (line[x] === ' ') continue
          places++
          if (matches(image, left + x, DIGITS_TOP + y, isWhite) === (line[x] === '#')) hits++
        }
      }
      if (hits / places > best.hits) best = { value, hits: hits / places }
    }
  }
  return best.value < 0 ? undefined : best.value
}

function countIn(
  image: RgbImage,
  left: number,
  top: number,
  width: number,
  height: number,
  test: Test,
): number {
  let hits = 0
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) if (matches(image, x, y, test)) hits++
  }
  return hits
}

function matches({ width, height, data }: RgbImage, x: number, y: number, test: Test): boolean {
  const column = Math.round(x - LEFT)
  const row = Math.round(y - TOP)
  if (column < 0 || column >= width || row < 0 || row >= height) return false
  const i = 3 * (row * width + column)
  return test(data[i], data[i + 1], data[i + 2])
}
