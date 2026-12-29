import type { GameEvent } from '../../../shared/events.ts'
import { type Badge, type Look, SOULS_WIDTH } from './screen.ts'

/** A badge is larger at first, and settles this many seconds after the kill. */
const BADGE_DELAY = 0.7
/** The box is there this many seconds after a death. */
const BOX_DELAY = 0.4
/** Anything that is gone for a shorter time was only hidden, in seconds. */
const MAX_GAP = 1.5
/** After this long, the player may be watching somebody else, who has badges too. In seconds. */
const MAX_LATE = 3
/** How exact the time is at which the player comes back, in seconds. */
const TOLERANCE = 3
/** Every badge stays for longer than this once it has settled, in seconds. */
const MIN_STAY = 3.5
/** How much of the bright pixels two looks at the same number have in common. */
const MIN_LIKENESS = 0.55

interface Known {
  badge: Badge
  since: number
  lastSeen: number
}

/** Turns what shows on the screen into events. */
export class BadgeTracker {
  private wasDead = false
  private diedAt = Number.NEGATIVE_INFINITY
  private lastDead = Number.NEGATIVE_INFINITY
  /** When the player comes back, going by the last look and by all of them. */
  private nextReturn = Number.NEGATIVE_INFINITY
  private returnsAt = Number.NEGATIVE_INFINITY
  /** The badges that have been counted. */
  private known: Known[] = []
  /** Those of the last look that hadn't been there before. */
  private news: Badge[] = []

  add({ badges, isDead, returnsIn }: Look, time: number): GameEvent[] {
    const events: GameEvent[] = []
    // A single look can be wrong, so everything has to show twice in a row.
    if (isDead && this.wasDead) {
      const wasHidden = time - this.lastDead > MAX_GAP
      // The box also hides behind the shop, but then it goes on where it was.
      if (wasHidden && time + (returnsIn ?? 0) > this.returnsAt + TOLERANCE) {
        this.diedAt = time - BOX_DELAY
        events.push({ kind: 'death', time: this.diedAt })
      }
      this.lastDead = time
    }
    this.wasDead = isDead
    if (returnsIn !== undefined) {
      const next = time + returnsIn
      if (Math.abs(next - this.nextReturn) <= TOLERANCE) this.returnsAt = next
      this.nextReturn = next
    }
    const isWatching = time - this.lastDead <= MAX_GAP && time - this.diedAt > MAX_LATE

    const hasToStay = ({ since }: Known) => time - since < MIN_STAY
    this.known = this.known.filter((it) => time - it.lastSeen <= MAX_GAP || hasToStay(it))
    const left = [...this.known]
    const see = (known: Known | undefined, badge: Badge) => {
      if (known) Object.assign(known, { badge, lastSeen: time })
      return known !== undefined
    }
    const news = badges
      .filter(
        (badge) =>
          !see(
            take(left, (it) => isSame(it.badge, badge)),
            badge,
          ),
      )
      // If one that has to be there is missing, this is it, and only looks different.
      .filter(
        (badge) =>
          !see(
            take(left, (it) => it.badge.kind === badge.kind && hasToStay(it)),
            badge,
          ),
      )
    this.news = news.filter((badge) => {
      if (!take(this.news, ({ kind }) => kind === badge.kind)) return true
      this.known.push({ badge, since: time, lastSeen: time })
      if (!isWatching) events.push({ kind: badge.kind, time: time - BADGE_DELAY })
      return false
    })
    return events
  }
}

/** Takes the first item that fits out of a list. */
function take<Item>(items: Item[], isRight: (item: Item) => boolean): Item | undefined {
  const index = items.findIndex(isRight)
  return index < 0 ? undefined : items.splice(index, 1)[0]
}

function isSame(a: Badge, b: Badge): boolean {
  return a.kind === b.kind && likeness(a.souls, b.souls) >= MIN_LIKENESS
}

/** Between 0 and 1. A number can be off by a pixel or two. */
export function likeness(a: boolean[], b: boolean[]): number {
  let best = 0
  for (const row of [0, -SOULS_WIDTH, SOULS_WIDTH]) {
    for (let shift = row - 2; shift <= row + 2; shift++) {
      let both = 0
      let either = 0
      for (const [i, isBright] of a.entries()) {
        const other = b[i + shift] ?? false
        if (isBright && other) both++
        if (isBright || other) either++
      }
      best = Math.max(best, both / either)
    }
  }
  return best
}
