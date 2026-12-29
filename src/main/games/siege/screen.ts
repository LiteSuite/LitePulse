/**
 * Finds what Rainbow Six Siege shows when the player is in on something. None of it depends on the
 * language, or on the player's name:
 *
 *   the score   shows beside the crosshair, such as "+120" for a kill
 *   the feed    has a row for every kill of the match, with the newest at the bottom
 *   the icon    of a body, below the middle, shows while the player looks at their own one
 */

import type { RgbImage, View } from '../detector.ts'

/**
 * From left of the icon to the right edge of the screen, and from above the feed to below the
 * icon. For every common resolution, these are whole and even numbers of pixels.
 */
export const VIEW: View = { left: -7 / 45, top: 7 / 30, height: 7 / 10 }

/** Where that is on a widescreen with 1080 lines. All positions in this file are for one. */
const LEFT = 960 + VIEW.left * 1080
const TOP = VIEW.top * 1080
/** The feed keeps its distance from the right edge, so this is where it is on wider ones. */
const WIDTH = 1920 - LEFT

export interface Look {
  /** The points beside the crosshair. */
  score?: number
  /** Where the newest row of the feed begins, if the player's team got that kill. */
  teamKill?: number
  /** Whether the icon of a body is there. */
  isDead: boolean
}

export function readScreen(image: RgbImage): Look {
  return { score: readScore(image), teamKill: findTeamKill(image), isDead: hasIcon(image) }
}

/** The digits of the score, which are as high as each other. `#` is white. */
export const DIGITS = [
  [
    '   ######   ',
    ' ########## ',
    '############',
    '#####  #####',
    ...Array<string>(12).fill('####    ####'),
    '#####  #####',
    '############',
    ' ########## ',
    '   ######   ',
  ],
  ['#######', '#######', '#######', ...Array<string>(17).fill('   ####')],
  [
    '   #######  ',
    '  ##########',
    ' ###########',
    '#####  #####',
    '####    ####',
    ' ##     ####',
    '        ####',
    '       #### ',
    '       #### ',
    '      ####  ',
    '     #####  ',
    '    #####   ',
    '   #####    ',
    '  #####     ',
    '  ####      ',
    ' #####      ',
    '####        ',
    '############',
    '############',
    '############',
  ],
  [
    '   ######   ',
    '  ######### ',
    ' ###########',
    '#####   ####',
    '####    ####',
    ' ##     ####',
    '        ####',
    '        ####',
    '       #### ',
    '    ######  ',
    '    ######  ',
    '    ####### ',
    '        ####',
    '        ####',
    ' ##     ####',
    '####    ####',
    '#####   ####',
    ' ###########',
    '  ######### ',
    '   ######   ',
  ],
  [
    '      ####   ',
    '      ####   ',
    '     #####   ',
    '     #####   ',
    '    ######   ',
    '    ######   ',
    '   #######   ',
    '   ### ###   ',
    '  ###  ###   ',
    '  ###  ###   ',
    ' ###   ###   ',
    ' ###   ###   ',
    '####   ###   ',
    '############ ',
    '#############',
    '############ ',
    '       ###   ',
    '       ###   ',
    '       ###   ',
    '       ###   ',
  ],
  [
    ' ########## ',
    ' ########## ',
    ' ########## ',
    ' ####       ',
    ' ####       ',
    ' ####       ',
    ' ####       ',
    ' #########  ',
    '########### ',
    '########### ',
    ' ###   #####',
    '        ####',
    '        ####',
    '        ####',
    ' ##     ####',
    '#####   ####',
    ' ####  #####',
    ' ###########',
    '  ######### ',
    '   ######   ',
  ],
  undefined,
  [
    '###########',
    '###########',
    '###########',
    '      #####',
    '      #### ',
    '      #### ',
    '     ##### ',
    '     ##### ',
    '     ####  ',
    '    #####  ',
    '    #####  ',
    '    ####   ',
    '   #####   ',
    '   #####   ',
    '   ####    ',
    '   ####    ',
    '  #####    ',
    '  #####    ',
    '  ####     ',
    '  ####     ',
  ],
]

const DIGIT_TOP = 463
const DIGIT_HEIGHT = 20
/** The middle of the plus sign and where its left end can be, as the text is centered. */
const PLUS_Y = 472
const PLUS_LEFT = 1008
const PLUS_RIGHT = 1026
/** The widest space between two of its characters. */
const MAX_SPACE = 6
const WHITE = 165

/** Reads the score, once it has settled. It's larger when it comes in. */
function readScore(image: RgbImage): number | undefined {
  const isInk = (x: number, y: number) => darkest(image, x, y) > WHITE
  for (let left = PLUS_LEFT; left <= PLUS_RIGHT; left++) {
    if (!isPlus(left, isInk)) continue
    let text = ''
    let x = left + 12
    for (let gap = 0; gap <= MAX_SPACE; ) {
      const digit = readDigit(x, isInk)
      if (digit) {
        text += digit.value
        // The last column of a digit can be blurred.
        x = digit.end + 1
        gap = 0
      } else {
        x++
        gap++
      }
    }
    const score = Number(text)
    // There is nothing else in white next to it, and all scores are round.
    if (score > 0 && score % 5 === 0 && inkIn(x - MAX_SPACE, 10, isInk) <= 50) return score
  }
}

/** How much white there is in some columns. */
function inkIn(left: number, width: number, isInk: IsInk): number {
  let ink = 0
  for (let y = 0; y < DIGIT_HEIGHT; y++) {
    for (let x = 0; x < width; x++) if (isInk(left + x, DIGIT_TOP + y)) ink++
  }
  return ink
}

type IsInk = (x: number, y: number) => boolean

function isPlus(left: number, isInk: IsInk): boolean {
  let misses = 0
  for (let i = 1; i < 11; i++) {
    if (!isInk(left + i, PLUS_Y)) misses++
    if (!isInk(left + 5.5, PLUS_Y - 5.5 + i)) misses++
    // The corners are empty.
    if (Math.abs(i - 5.5) > 3 && isInk(left + i, PLUS_Y - 4)) misses++
    if (Math.abs(i - 5.5) > 3 && isInk(left + i, PLUS_Y + 5)) misses++
    if (misses > 4) return false
  }
  return !isInk(left - 2, PLUS_Y)
}

/** Finds the digit that begins at a column, or close to it. */
function readDigit(column: number, isInk: IsInk) {
  if (inkIn(column, 1, isInk) < 3) return
  let best = { value: 0, end: 0, misses: 0.08 }
  for (const [value, shape] of DIGITS.entries()) {
    if (!shape) continue
    const [{ length: width }] = shape
    for (const left of [column, column - 1, column + 1]) {
      const limit = best.misses * width * DIGIT_HEIGHT
      let misses = 0
      for (let y = 0; y < DIGIT_HEIGHT && misses < limit; y++) {
        for (let x = 0; x < width; x++) {
          // The text can be off by a part of a pixel, so the one next to it will do.
          const isRight = (at: number) => isInk(at, DIGIT_TOP + y) === (shape[y][x] === '#')
          if (!isRight(left + x) && !isRight(left + x - 1) && !isRight(left + x + 1)) misses++
        }
      }
      if (misses >= limit) continue
      best = { value, end: left + width, misses: misses / (width * DIGIT_HEIGHT) }
    }
  }
  // There is space behind it.
  const isWhole = Math.min(inkIn(best.end, 1, isInk), inkIn(best.end + 1, 1, isInk)) <= 5
  return best.end > 0 && isWhole ? best : undefined
}

/** Above and below the text in the newest row of the feed. */
const ROW_LINES = [287, 288, 307, 308]
const ROW_RIGHT = 1826
const ROW_LEFT = 1420
/** How much of the row's ends has to have its team's color. */
const MIN_COLOR = 0.8

/**
 * The newest row has the killer's team at its left end and the victim's at its right one: blue for
 * the player's team and red for the other one. The right end always stays in its place.
 */
function findTeamKill(image: RgbImage): number | undefined {
  const share = (from: number, to: number, isRight: (at: number) => boolean) => {
    let hits = 0
    for (const y of ROW_LINES) {
      for (let x = from; x < to; x += 2) if (isRight(at(image, x, y))) hits++
    }
    return hits / (ROW_LINES.length * Math.ceil((to - from) / 2))
  }
  const { data } = image
  const isRed = (i: number) => data[i] - Math.max(data[i + 1], data[i + 2]) > 45
  const isBlue = (i: number) => data[i + 2] - data[i] > 14 && data[i + 1] - data[i] > 4
  if (share(ROW_RIGHT - 36, ROW_RIGHT, isRed) < MIN_COLOR) return

  // Its left end is a thin blue line, with blue to the right of it and anything to the left.
  const line = (x: number) => {
    let hits = 0
    for (let y = 287; y < 309; y++) if (isBlue(at(image, x, y))) hits++
    return hits / 22
  }
  for (let x = ROW_LEFT; x < ROW_RIGHT - 150; x++) {
    if (line(x) < 0.9 || share(x, x + 36, isBlue) < MIN_COLOR) continue
    // Between its ends, the row is dark.
    return share(x - 14, x - 2, isBlue) < 0.5 || isBrighter(image, x) ? x : undefined
  }
}

/** Whether the line at the left end of a row stands out against what is to the left of it. */
function isBrighter(image: RgbImage, x: number): boolean {
  let hits = 0
  for (let y = 287; y < 309; y++) {
    const i = at(image, x, y)
    const j = at(image, x - 4, y)
    let difference = 0
    for (let c = 0; c < 3; c++) difference += Math.abs(image.data[i + c] - image.data[j + c])
    if (difference > 24) hits++
  }
  return hits > 15
}

/** Half of the icon, as both are alike. `#` is white, `.` is dark, and a space can be either. */
export const ICON = [
  '         .....##',
  '      .......###',
  '     ...... ####',
  '   .......######',
  '  ........######',
  ' ........ ######',
  '..........######',
  '.. ...... ######',
  '.. #..... ######',
  '... # ... ######',
  '.... # .. ######',
  '.....###.. #####',
  '..... ### . ####',
  '...... ### ..###',
  '....... #### . #',
  '........##### ..',
  '.........##### .',
  '......... ######',
  '...... # . #####',
  '.... #### . ####',
  '...#######..####',
  '. ########..####',
  '. #######..#####',
  '. ###### . #####',
  '.. #### . ######',
  '... ## ..##### .',
  '....##..##### . ',
  '....  .#### ..##',
  '...... ### ..###',
  '..... ### . ####',
  '.... ## ..######',
  '....## . #######',
  '...##.. ########',
  '..  ... ########',
  ' ...... ########',
  '  ..... ########',
  '   .....########',
  '    ....########',
]
const ICON_LEFT = 838
const ICON_TOP = 950
const ICON_WHITE = 150
const ICON_DARK = 135

function hasIcon(image: RgbImage): boolean {
  let hits = 0
  let places = 0
  for (const [y, line] of ICON.entries()) {
    for (let x = 0; x < line.length; x++) {
      if (line[x] === ' ') continue
      places += 2
      for (const column of [x, 31 - x]) {
        const lowest = darkest(image, ICON_LEFT + column, ICON_TOP + y)
        if (line[x] === '#' ? lowest > ICON_WHITE : lowest < ICON_DARK) hits++
      }
    }
  }
  return hits >= 0.88 * places
}

/** The number of a pixel's first byte. */
function at({ width }: RgbImage, x: number, y: number): number {
  // Whatever is right of the crosshair in the feed is measured from the right edge.
  const column = x < 1200 ? Math.round(x - LEFT) : Math.round(x - LEFT) + width - WIDTH
  return 3 * (Math.round(y - TOP) * width + column)
}

function darkest(image: RgbImage, x: number, y: number): number {
  const i = at(image, x, y)
  return Math.min(image.data[i], image.data[i + 1], image.data[i + 2])
}
