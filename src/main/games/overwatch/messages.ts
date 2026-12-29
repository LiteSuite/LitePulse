/**
 * Finds the messages that Overwatch shows below the crosshair when the player is in on something:
 *
 *   red box with a skull                   the player got an elimination
 *   red box with a face split in two       the player got an assist
 *   white box with a warning sign          the player was eliminated
 *
 * Boxes are always in the middle, and as wide as the name in them. A new one takes the place at
 * the top and moves the others down. Only the signs matter, so this works in every language.
 */

import type { RgbImage, View } from '../detector.ts'

export type MessageKind = 'kill' | 'assist' | 'death'

export interface Message {
  kind: MessageKind
  /** Where its sign is. How far to the left that is depends on the name in the message. */
  x: number
  y: number
}

/**
 * The middle of the screen, from the bar at the top down to the last message. For every common
 * resolution, these are whole and even numbers of pixels.
 */
export const VIEW: View = { left: -0.25, right: 0.25, top: 0.1, height: 0.75 }

/** Where the signs can be, in that view. */
const RIGHT = 220
const TOP = 620
const BOTTOM = 770

/** What a pixel can be part of. */
const [WHITE, DARK, RED, LIGHT] = [1, 2, 4, 8]

/** `#` belongs to the sign, `.` to the box around it, and a space can be either. */
interface Sign {
  kind: MessageKind
  ink: number
  box: number
  shape: string[]
}

export const SIGNS: Sign[] = [
  {
    kind: 'kill',
    ink: WHITE,
    box: RED,
    shape: [
      '. .................... .',
      '..  ################  ..',
      '...  ##############  ...',
      '...  ##############  ...',
      '...  ##############  ...',
      '...  ##############  ...',
      '...  ##############  ...',
      '...  #  ########  #  ...',
      '...  #    ####    #  ...',
      '...  ##   ####   ##  ...',
      '....  ############  ....',
      '.....  ##########  .....',
      '.....  ####  ####  .....',
      '....   ####  ####   ....',
      '...    ##########    ...',
      '..   #   ######   #   ..',
      '.   #  .  ####  .  #   .',
      '.    ...  ####  ...    .',
      '. ......        ...... .',
    ],
  },
  {
    kind: 'assist',
    ink: WHITE,
    box: RED,
    shape: [
      '........          ........',
      '......      ####    ......',
      '.....    #  ######   .....',
      '....   ###  #######   ....',
      '...   ####  ########   ...',
      '...  #####  ########   ...',
      '..   #####  #########   ..',
      '..   #   #  ######  #   ..',
      '..   #      ####   ##   ..',
      '..   ###    ###   ###   ..',
      '...   ## #  ###  ###   ...',
      '...   ## #  ########   ...',
      '....   # #  #######   ....',
      '.....    #  #######  .....',
      '.....    #  ######   .....',
      '......   #  #####   ......',
      '.......     ####   .......',
      '........    ####  ........',
      '.........   ###  .........',
      '..........      ..........',
    ],
  },
  {
    kind: 'death',
    ink: DARK,
    box: LIGHT,
    shape: [
      '...........    ...........',
      '..........  ##  ..........',
      '.........  ####  .........',
      '........  ######  ........',
      '........  ######  ........',
      '.......  ##    ##  .......',
      '......  ###    ###  ......',
      '......  ###    ###  ......',
      '.....  ####    ####  .....',
      '....  #####    #####  ....',
      '....  #####    #####  ....',
      '...  ######   ######   ...',
      '..  #######   #######   ..',
      '..  #######    #######  ..',
      '.  ########    ########  .',
      '.  ########   #########  .',
    ],
  },
]

/** How much of a sign and of the box around it has to be right. */
const MIN_LIKENESS = 0.8

/** How far from the middle of a sign its box surely reaches: to the left, up and down. */
const BOX_LEFT = 17
const BOX_EDGE = 12

const PATTERNS = SIGNS.map((sign) => {
  const find = (mark: string, bit: number) => {
    const places = sign.shape
      .flatMap((line, y) => [...line].map((it, x) => ({ it, x, y })))
      .filter(({ it }) => it === mark)
    // Neighbours tend to be alike. Jumping around quickly rules out everything else.
    return { bit, places: places.map((_, i) => places[(i * 101) % places.length]) }
  }
  const [width, height] = [sign.shape[0].length, sign.shape.length]
  return { ...sign, width, height, parts: [find('#', sign.ink), find('.', sign.box)] }
})

/** Finds the messages, from the top to the bottom. */
export function findMessages(image: RgbImage): Message[] {
  const { width, pixels } = sort(image, RIGHT)
  const height = pixels.length / width
  const found: Array<Message & { likeness: number }> = []
  for (const { kind, parts, ...sign } of PATTERNS) {
    const looks = parts.map(({ bit, places }) => {
      return { bit, steps: Int32Array.from(places, ({ x, y }) => y * width + x) }
    })
    for (let y = 0; y + sign.height <= height; y++) {
      for (let x = 0; x + sign.width <= width; x++) {
        let likeness = 0
        for (const { bit, steps } of looks) {
          const part = likenessOf(pixels, y * width + x, steps, bit)
          likeness = part && likeness + part
          if (!part) break
        }
        if (!likeness) continue
        const middle = { x: x + sign.width / 2, y: TOP + y + sign.height / 2 }
        if (hasBox(image, middle, sign.box)) found.push({ kind, ...middle, likeness })
      }
    }
  }
  const messages: Message[] = []
  for (const { kind, x, y } of found.sort((a, b) => b.likeness - a.likeness)) {
    if (messages.every((other) => Math.abs(other.y - y) > 20)) messages.push({ kind, x, y })
  }
  return messages.sort((a, b) => a.y - b.y)
}

/**
 * Whether the box goes on to the right, as far from the middle of the screen as on the left. That
 * shows above and below the text in it.
 */
function hasBox(image: RgbImage, { x, y }: { x: number; y: number }, bit: number): boolean {
  const from = Math.round(x - BOX_LEFT)
  const to = image.width - from
  return [-BOX_EDGE, BOX_EDGE].every((edge) => {
    const start = Math.round(y + edge) * image.width
    let hits = 0
    for (let at = start + from; at < start + to; at++) if (typeOf(image, at) & bit) hits++
    return hits >= MIN_LIKENESS * (to - from)
  })
}

/** Tells for every pixel up to some column, where a sign can be, what it can be part of. */
function sort(image: RgbImage, end: number) {
  const { width, height } = image
  const right = Math.min(end, width)
  const pixels = new Uint8Array(right * Math.max(0, Math.min(BOTTOM, height) - TOP))
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = typeOf(image, (TOP + Math.floor(i / right)) * width + (i % right))
  }
  return { width: right, pixels }
}

function typeOf({ data }: RgbImage, pixel: number): number {
  const [red, green, blue] = [data[3 * pixel], data[3 * pixel + 1], data[3 * pixel + 2]]
  const lowest = Math.min(red, green, blue)
  // The game shines through the box a little.
  const isRed = red > 110 && red - lowest > 55 && lowest < 140
  return (
    (lowest > 140 ? WHITE : 0) |
    (lowest > 145 ? LIGHT : 0) |
    (Math.max(red, green, blue) < 105 ? DARK : 0) |
    (isRed ? RED : 0)
  )
}

/** Which part of some places is as it should be. Gives up as soon as that can't be enough. */
function likenessOf(pixels: Uint8Array, start: number, steps: Int32Array, bit: number): number {
  let misses = 0
  const maxMisses = steps.length * (1 - MIN_LIKENESS)
  for (let i = 0; i < steps.length; i++) {
    if (pixels[start + steps[i]] & bit) continue
    misses++
    if (misses > maxMisses || (i < 12 && misses > 5)) return 0
  }
  return 1 - misses / steps.length
}

/** Where the bar at the top can end, in the view. */
const BAR_TOP = 4
const BAR_BOTTOM = 60
/** How much brighter the line below the bar is than what is above and below it. */
const MIN_CONTRAST = 12

/**
 * Whether there is a bar at the top, with a thin line below it. That's the case while the player
 * watches others, such as in the play of the game. Then the messages aren't about the player.
 */
export function isWatching({ width, data }: RgbImage): boolean {
  for (let y = BAR_TOP; y < BAR_BOTTOM; y++) {
    let hits = 0
    let seen = 0
    for (let x = 0; x < width; x += 6) {
      const brightness = (line: number) => {
        const at = 3 * (line * width + x)
        return data[at] + data[at + 1] + data[at + 2]
      }
      const line = Math.max(brightness(y), brightness(y + 1))
      const around = Math.max(brightness(y - 3), brightness(y + 4))
      seen++
      if (line - around > 3 * MIN_CONTRAST) hits++
    }
    if (hits >= 0.6 * seen) return true
  }
  return false
}
