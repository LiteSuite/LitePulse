import type { GameEvent } from '../../../shared/events.ts'
import type { Look } from './screen.ts'

/** The counters leave their place this many seconds after a death. */
const DEATH_DELAY = 0.2
/** The number changes this many seconds after an elimination. */
const KILL_DELAY = 0.3
/** It's replaced by a sign for about this long then, in seconds. */
const SIGN_TIME = 3.5
/** How long the number can be hidden, or not be readable, before a new one is news, in seconds. */
const MAX_GAP = 12
/** Nobody gets more than this in such a time. A larger step is a mistake, or somebody else's. */
const MAX_STEP = 4
/** How many looks in a row have to agree on a number. */
const MIN_LOOKS = 3
/** How long after the player is gone the name or the bars can show up, in seconds. */
const MAX_WAIT = 6
/** The number only goes down in a new match. A lower one is a mistake unless it stays, in seconds. */
const MIN_LOWER_TIME = 8

export const REPORT_DELAY = MAX_WAIT + 1

/** Turns what shows on the screen into events. */
export class CounterTracker {
  private last?: Look
  /** The player's eliminations, once they are known, and when they were last seen. */
  private kills?: number
  private lastSeen = Number.NEGATIVE_INFINITY
  /** Since when there is another number, and how many looks in a row it has been there. */
  private news = { kills: 0, start: 0, looks: 0 }
  /** When the counters were last there. Those of the team are gone right after a death. */
  private lastCounter = Number.NEGATIVE_INFINITY
  private lastTeam = Number.NEGATIVE_INFINITY
  /** From a death until the player is back. The number can be somebody else's in the meantime. */
  private isOut = false

  add(look: Look, time: number): GameEvent[] {
    const { last } = this
    this.last = look
    const events: GameEvent[] = []
    // A single look can be wrong, so everything has to show twice in a row.
    const both = (key: 'hasCounter' | 'hasTeam' | 'hasName' | 'hasBars') => look[key] && last?.[key]

    if (both('hasName') || both('hasBars')) {
      const lastAlive = [this.lastTeam, this.lastCounter].find((at) => time - at <= MAX_WAIT)
      if (!this.isOut && lastAlive !== undefined) {
        events.push({ kind: 'death', time: lastAlive + DEATH_DELAY })
      }
      this.isOut = true
      return events
    }
    const { kills } = look
    if (kills !== undefined) {
      if (kills !== this.news.kills) this.news = { kills, start: time, looks: 0 }
      this.news.looks++
    }
    const isSure = kills !== undefined && this.news.looks >= MIN_LOOKS
    // Whoever plays alone has no team, but starts with nothing.
    if (both('hasTeam') || (isSure && kills === 0)) {
      if (this.isOut) this.kills = undefined
      this.isOut = false
    }
    if (this.isOut) return events
    if (look.hasTeam) this.lastTeam = time
    if (look.hasCounter) this.lastCounter = time
    if (!isSure) return events

    const step = kills - (this.kills ?? kills)
    if (step < 0 && kills > 0 && time - this.news.start < MIN_LOWER_TIME) return events
    if (step > 0 && step <= MAX_STEP && this.news.start - this.lastSeen <= MAX_GAP) {
      const at = Math.max(this.lastSeen, this.news.start - SIGN_TIME) - KILL_DELAY
      for (let i = 0; i < step; i++) events.push({ kind: 'kill', time: at })
    }
    this.kills = kills
    this.lastSeen = time
    return events
  }
}
