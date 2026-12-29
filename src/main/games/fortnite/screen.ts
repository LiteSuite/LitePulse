/**
 * Finds what Fortnite shows at the top of the screen. None of it depends on the language, or on
 * the player's name:
 *
 *   the counters  are left of the map: a skull with the player's eliminations, and below it three
 *                 people with those of the team, for as long as the player is in the game
 *   the name      of who has eliminated the player is large and yellow, until they are rebooted
 *   the bars      are dark blue, along the top and the bottom, once the match is over for them
 */

import type { RgbImage, View } from '../detector.ts'

/** For every common resolution, these are whole and even numbers of pixels. */
export const VIEW: View = { left: -4 / 9, top: 0, height: 2 / 15 }

/** Where that is on a widescreen with 1080 lines. All positions in this file are for one. */
const LEFT = 960 + VIEW.left * 1080
/** The counters keep their distance from the right edge, so this is where it is on wider ones. */
const WIDTH = 1920 - LEFT

export interface Look {
  /** Whether the counters are where they are during a match. */
  hasCounter: boolean
  /** The player's eliminations. */
  kills?: number
  /** Whether those of the team are there too. */
  hasTeam: boolean
  hasName: boolean
  hasBars: boolean
}

export function readScreen(image: RgbImage): Look {
  const hasCounter = matches(image, SKULL, SKULL_TOP)
  return {
    hasCounter,
    kills: hasCounter ? readKills(image) : undefined,
    hasTeam: hasCounter && matches(image, TEAM, TEAM_TOP),
    hasName: hasName(image),
    // The sea looks like the bars from above. But they come with the counters out of place.
    hasBars: !hasCounter && hasBars(image),
  }
}

/** The icons. `#` is white, or red after a few eliminations. A space can be anything. */
export const SKULL = [
  '............... ..................',
  '..............  #  ...............',
  '............. ##### ..............',
  '........... ########  ............',
  '.........  ###########  ..........',
  '.......  ###############  ........',
  '...... ##################  .......',
  '...... ##################  ......',
  '...... ################## ......',
  '...... ## ############ ## ......',
  '...... # . ########## . ##......',
  '...... # ..  ####### .. ##......',
  '...... # .... #### .... ##......',
  '...... # ..... ## ..... ##',
  '...... # ....  ### .... #',
  '...... ## ###############',
  '...... ##################',
  '....... ################',
  '........  #############',
  '......... ############',
  '......... ############',
  '..........## ###### ##',
]
export const TEAM = [
  '..............    ................',
  '.............  ##  ...............',
  '............        ..............',
  '...........   .... # .............',
  '...........## .... ##.............',
  '........... # .... # .............',
  '............  ....  ..............',
  '.............      ...............',
  '.............  ##  ...............',
  '.......  ......  .....   .........',
  '...... ###........... ###.........',
  '...... ### ...   ....####.........',
  '.......###... ### ... ###.........',
  '...... ### ..##### .. ###.........',
  '.... ######.. ####.. ##### .......',
  '....##### ....### ... ##### ......',
  '.... ####....  ## .... #### ......',
  '.....    .. ####### ...    .......',
  '.......... ##########.............',
  '.......... ##########.............',
  '........... ######## .............',
]
const ICON_LEFT = 1586
const SKULL_TOP = 38
const TEAM_TOP = 76
/** How much of an icon has to be right. */
const MIN_LIKENESS = 0.83

function matches(image: RgbImage, icon: string[], top: number): boolean {
  const isInk = findInk(image, iconLevel, ICON_LEFT, top, icon[0].length - 1, icon.length)
  if (!isInk) return false
  const likeness = (left: number, top: number) => {
    // Both parts count as much, so that a plain area isn't like the larger one.
    const hits = { '#': 0, '.': 0 }
    const places = { '#': 0, '.': 0 }
    for (const [y, line] of icon.entries()) {
      for (let x = 0; x < line.length; x++) {
        const part = line[x]
        if (part !== '#' && part !== '.') continue
        places[part]++
        if (isInk(ICON_LEFT + left + x, top + y) === (part === '#')) hits[part]++
      }
    }
    return Math.min(hits['#'] / places['#'], hits['.'] / places['.'])
  }
  return [0, -1, 1].some((y) => [0, -1, 1].some((x) => likeness(x, top + y) >= MIN_LIKENESS))
}

type IsInk = (x: number, y: number) => boolean

/** How much brighter than what is behind it a number or an icon has to be. */
const MIN_CONTRAST = 40

/** Finds out from which brightness on something counts as white, as the sky can be bright too. */
function findInk(
  image: RgbImage,
  level: (image: RgbImage, i: number) => number,
  left: number,
  top: number,
  width: number,
  height: number,
): IsInk | undefined {
  const levels: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) levels.push(level(image, at(image, left + x, top + y)))
  }
  levels.sort((a, b) => a - b)
  const dark = levels[Math.floor(0.3 * levels.length)]
  const bright = levels[Math.floor(0.95 * levels.length)]
  if (bright - dark < MIN_CONTRAST) return
  const limit = (dark + bright) / 2
  return (x, y) => level(image, at(image, x, y)) > limit
}

function whiteLevel({ data }: RgbImage, i: number): number {
  return Math.min(data[i], data[i + 1], data[i + 2])
}

function iconLevel(image: RgbImage, i: number): number {
  const { data } = image
  const isRed = data[i] - Math.max(data[i + 1], data[i + 2]) > 70
  return isRed ? data[i] : whiteLevel(image, i)
}

/** The digits of the counters. `#` is white, `.` isn't, and a space can be either. */
export const DIGITS = [
  [
    '.... #   .....',
    '... ###### ...',
    '.  #########..',
    '. ####  #### .',
    '.####... ####.',
    ' ####....####.',
    ' ####....####.',
    ' ### ....####.',
    ' ### ....####.',
    ' ### ....####.',
    '.####....####.',
    '.#### .. ####.',
    '. ########## .',
    '.. ######## ..',
    '... ###### ...',
  ],
  [
    '     #  ',
    '  ##### ',
    ' ###### ',
    '####### ',
    '####### ',
    ' ###### ',
    '   #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
    '.. #### ',
  ],
  [
    '.... ###  ...',
    '.. ######## .',
    '..##########.',
    '.#####  #### ',
    '.####...#### ',
    '.####...#### ',
    '...  ...####.',
    '.......#####.',
    '..... #####..',
    '... ##### ...',
    '..###### ....',
    '.#######    .',
    '.###########.',
    '.###########.',
    '. ######### .',
  ],
  [
    '.... ##### ...',
    '...#########..',
    '..###########.',
    '. #### . #### ',
    '..### ...#### ',
    '..... .. #### ',
    '..... ###### .',
    '.....#######..',
    '.....####### .',
    '....... ##### ',
    '.    ....#####',
    '.#####...#####',
    '.############ ',
    '..###########.',
    '...#########..',
  ],
  [
    '..... ##    ..',
    '.... #######..',
    '....########..',
    '... ########..',
    '...#### ####..',
    '.. ###  ####..',
    '..####. ####..',
    '. ### ..####..',
    '.####.. ####..',
    ' ############.',
    ' ############ ',
    ' ############ ',
    '.      ##### .',
    '....... ####..',
    '........### ..',
  ],
  [
    '..          ..',
    '.###########..',
    '.###########..',
    '.####      ...',
    '.####.........',
    '.####     ....',
    '.########## ..',
    '.##### ##### .',
    '. ### ..#####.',
    '.........####.',
    '.........####.',
    '. ### .. ####.',
    '.##### ##### .',
    '.. ######## ..',
    '... ###### ...',
  ],
  [
    '....      ....',
    '...########...',
    '. ######### ..',
    '.#####  ####..',
    '.#### ..   ...',
    '.####...   ...',
    ' ####  #### ..',
    ' ########### .',
    ' ############.',
    ' #### .. ####.',
    ' ####... ####.',
    '.#### .. ####.',
    '. ########## .',
    '. ######### ..',
    '... ###### ...',
  ],
  [
    '.          .',
    ' ########## ',
    ' ########## ',
    ' ########## ',
    '... . ##### ',
    '..... #####.',
    '.....#####..',
    '.... #### ..',
    '....#####...',
    '... #### ...',
    '... #### ...',
    '... ####....',
    '... ####....',
    '...#### ....',
    '... ### ....',
  ],
  [
    '..  ###### ...',
    '. ##########..',
    '.########### .',
    ' ####   #####.',
    ' ####... #### ',
    ' #### ..#####.',
    '.########### .',
    '. ######### ..',
    '. ########## .',
    '##### . #####.',
    '#####... ####.',
    '#####... ####.',
    '######  #####.',
    ' ########### .',
    '. ######### ..',
  ],
  [
    '..  ##### ....',
    '. ######### ..',
    ' ###########..',
    ' ##### ######.',
    '##### ..#####.',
    '#####... #### ',
    ' ####   ##### ',
    ' ############ ',
    '. ########### ',
    '... ##   #### ',
    '.     ..#####.',
    ' #####  #####.',
    '.########### .',
    '. ##########..',
    '.. ######## ..',
  ],
]
/** Where the number ends, and its first line. */
const NUMBER_RIGHT = 1580
const NUMBER_TOP = 43
const DIGIT_HEIGHT = 15
/** The widest space between two digits, and behind the last one. */
const MAX_SPACE = 5

function readKills(image: RgbImage): number | undefined {
  const isWhite = findInk(image, whiteLevel, NUMBER_RIGHT - 20, NUMBER_TOP, 20, DIGIT_HEIGHT)
  if (!isWhite) return
  const isEmpty = (x: number) => {
    let ink = 0
    for (let y = 0; y < DIGIT_HEIGHT; y++) if (isWhite(x, NUMBER_TOP + y)) ink++
    return ink < 2
  }
  let text = ''
  let x = NUMBER_RIGHT
  while (text.length < 3) {
    let space = 0
    while (space <= MAX_SPACE && isEmpty(x)) {
      x--
      space++
    }
    if (space > MAX_SPACE) break
    const digit = readDigit(x, isWhite)
    if (!digit) return
    text = digit.value + text
    // The next column can still be a part of it.
    x -= digit.width + 1
  }
  return text ? Number(text) : undefined
}

/** How much of a digit can be wrong, as it is blurred and what is behind it can be bright. */
const MAX_MISSES = 0.12
/** How much more of the next best one has to be wrong. Some, such as 5 and 6, are alike. */
const MIN_LEAD = 0.03

/** Finds the digit whose last column this is. */
function readDigit(right: number, isWhite: IsInk) {
  const found = DIGITS.map((shape, value) => {
    const [{ length: width }] = shape
    let least = 1
    for (const [moveX, moveY] of MOVES) {
      let misses = 0
      let places = 0
      for (const [y, line] of shape.entries()) {
        for (let x = 0; x < width; x++) {
          if (line[x] === ' ') continue
          places++
          // There is an empty column on both sides of each shape.
          const column = right + 2 - width + moveX + x
          if (isWhite(column, NUMBER_TOP + moveY + y) !== (line[x] === '#')) misses++
        }
      }
      least = Math.min(least, misses / places)
    }
    return { value, width: width - 2, misses: least }
  })
  const [best, next] = found.sort((a, b) => a.misses - b.misses)
  return best.misses < MAX_MISSES && next.misses - best.misses > MIN_LEAD ? best : undefined
}

const MOVES = [0, -1, 1].flatMap((x) => [0, -1, 1].map((y) => [x, y]))

/** The lines that the name is on, and how far from the middle it can begin and end. */
const NAME_TOP = 58
const NAME_BOTTOM = 102
const NAME_REACH = 400

/** Whether there is a yellow text in the middle, with nothing yellow around it. */
function hasName(image: RgbImage): boolean {
  const yellow = (y: number, from: number, to: number) => {
    let count = 0
    for (let x = from; x < to; x += 2) if (isYellow(image, at(image, x, y))) count++
    return count
  }
  let left = Number.POSITIVE_INFINITY
  let right = 0
  let count = 0
  // The number of times it goes from yellow to something else, as it does between letters.
  let ends = 0
  for (let y = NAME_TOP + 8; y < NAME_BOTTOM - 8; y += 3) {
    let was = false
    for (let x = 960 - NAME_REACH; x < 960 + NAME_REACH; x += 2) {
      const is = isYellow(image, at(image, x, y))
      if (is) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        count++
      } else if (was) ends++
      was = is
    }
  }
  const lines = Math.ceil((NAME_BOTTOM - NAME_TOP - 16) / 3)
  const width = right - left
  if (width < 60 || Math.abs((left + right) / 2 - 960) > 50) return false
  const share = (2 * count) / (lines * width)
  if (share < 0.3 || share > 0.85 || ends < lines * 3) return false
  return yellow(NAME_TOP - 12, left, right) + yellow(NAME_BOTTOM + 12, left, right) < width / 20
}

function isYellow({ data }: RgbImage, i: number): boolean {
  const [red, green, blue] = [data[i], data[i + 1], data[i + 2]]
  return red > 150 && green > 130 && red - blue > 80 && Math.abs(red - green) < 70
}

/** How far down the edge of the upper bar can be, as it moves into place. */
const BAR_BOTTOMS = [26, 100]

/** Whether the top is dark blue from one side to the other, down to a straight edge. */
function hasBars(image: RgbImage): boolean {
  const share = (y: number) => {
    let count = 0
    for (let x = 482; x < 1400; x += 6) if (isDarkBlue(image, at(image, x, y))) count++
    return count / 153
  }
  if (share(3) < 0.95 || share(10) < 0.95) return false
  // The top of the map is the same, but for the picture of the player and their level.
  for (let y = 44; y < 58; y += 3) {
    for (let x = 1390; x < 1426; x += 5) {
      if (!isDarkBlue(image, at(image, x, y))) return false
    }
  }
  for (let y = BAR_BOTTOMS[0]; y < BAR_BOTTOMS[1]; y++) {
    if (share(y) > 0.6 && share(y + 4) < 0.35) return true
  }
  return false
}

function isDarkBlue({ data }: RgbImage, i: number): boolean {
  const [red, green, blue] = [data[i], data[i + 1], data[i + 2]]
  return red < 40 && green < 40 && blue > 40 && blue < 130
}

/** The number of a pixel's first byte. */
function at({ width }: RgbImage, x: number, y: number): number {
  // Whatever is right of the middle is measured from the right edge, except for the name.
  const column = x < 1500 ? x - LEFT : x - LEFT + width - WIDTH
  return 3 * (y * width + column)
}
