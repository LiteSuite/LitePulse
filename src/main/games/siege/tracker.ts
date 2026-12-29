import type { GameEvent } from '../../../shared/events.ts'
import type { Look } from './screen.ts'

/** The score settles this many seconds after what it is for, and a row of the feed does so too. */
const SCORE_DELAY = 0.6
const ROW_DELAY = 0.5
const ICON_DELAY = 0.3
/** How far apart the score and the row for the same kill can come in, in seconds. */
const MAX_APART = 1.2
/** Anything that is gone for a shorter time was only hidden, in seconds. */
const MAX_GAP = 1
/** A kill is worth 100 points or more, and helping with one about 75. */
const KILL_POINTS = 90
const ASSIST_POINTS = 45

export const REPORT_DELAY = MAX_APART + 1

/** Turns what shows on the screen into events. */
export class ScreenTracker {
  private last?: Look
  private score = { value: 0, lastSeen: Number.NEGATIVE_INFINITY }
  private row = { left: 0, lastSeen: Number.NEGATIVE_INFINITY }
  private lastDead = Number.NEGATIVE_INFINITY
  /** Points that no kill has been found for yet. */
  private gains: Array<{ time: number; points: number }> = []
  /** When kills of the player's team came in that may be the player's. */
  private teamKills: number[] = []

  add({ score, teamKill, isDead }: Look, time: number): GameEvent[] {
    const events: GameEvent[] = []
    const { last } = this
    this.last = { score, teamKill, isDead }
    // Both take a moment to settle, so they only count once they show twice in a row.
    if (score !== undefined && score === last?.score) {
      // While it shows, points for something else are added to it.
      const shown = time - this.score.lastSeen <= MAX_GAP ? this.score.value : 0
      const points = score >= shown ? score - shown : score
      if (points > 0) this.gains.push({ time: time - SCORE_DELAY, points })
      this.score = { value: score, lastSeen: time }
    }
    if (teamKill !== undefined && isSame(teamKill, last?.teamKill)) {
      const { left, lastSeen } = this.row
      if (time - lastSeen > MAX_GAP || !isSame(left, teamKill)) {
        this.teamKills.push(time - ROW_DELAY)
      }
      this.row = { left: teamKill, lastSeen: time }
    }
    if (isDead && last?.isDead) {
      if (time - this.lastDead > MAX_GAP) events.push({ kind: 'death', time: time - ICON_DELAY })
      this.lastDead = time
    }

    const isRecent = (at: number) => time - at <= MAX_APART + SCORE_DELAY
    this.teamKills = this.teamKills.filter(isRecent)
    this.gains = this.gains.filter((gain) => isRecent(gain.time))
    // Points can also be for other things, such as planting. Those don't come with a row.
    for (const gain of this.gains) {
      while (gain.points >= ASSIST_POINTS) {
        const index = this.teamKills.findIndex((at) => Math.abs(at - gain.time) <= MAX_APART)
        if (index < 0) break
        const [at] = this.teamKills.splice(index, 1)
        const kind = gain.points >= KILL_POINTS ? 'kill' : 'assist'
        events.push({ kind, time: Math.min(at, gain.time) })
        gain.points -= 100
      }
    }
    return events
  }
}

/** Whether a row begins where another one did, give or take what blurs its end. */
function isSame(left: number, other = 0): boolean {
  return Math.abs(left - other) <= 7
}
