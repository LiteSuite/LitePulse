import type { GameEvent } from '../../../shared/events.ts'
import type { Message } from './messages.ts'

/** A sign that shows only once could be something in the scenery. */
const MIN_SIGHTINGS = 2
/** How long a message can be hidden by something bright, in seconds. */
const MAX_GAP = 0.9

/** A message that is being followed. */
interface Track extends Message {
  start: number
  lastSeen: number
  sightings: number
  isWatching: boolean
}

/** Turns messages into events. The same one shows up in many pictures, and moves down. */
export class MessageTracker {
  private tracks: Track[] = []
  private lastLook = Number.NEGATIVE_INFINITY

  /**
   * Takes the messages that show at some time. Returns the events that are certain by now.
   *
   * @param isWatching Whether the player is watching somebody else.
   */
  add(messages: Message[], time: number, isWatching: boolean): GameEvent[] {
    this.tracks = this.tracks.filter(({ lastSeen }) => time - lastSeen <= MAX_GAP)
    const events: GameEvent[] = []
    // Without a look shortly before, there's no telling how long it has been there.
    const start = time - this.lastLook < 1 ? (this.lastLook + time) / 2 : time
    this.lastLook = time

    // The lowest is the oldest.
    const known = [...this.tracks]
    for (const message of messages.toReversed()) {
      const index = known.findIndex((track) => isSame(track, message))
      const track = known[index]
      if (!track) {
        this.tracks.push({ ...message, start, lastSeen: time, sightings: 1, isWatching })
        continue
      }
      known.splice(index, 1)
      track.isWatching ||= isWatching && track.sightings < MIN_SIGHTINGS
      Object.assign(track, { y: message.y, lastSeen: time, sightings: track.sightings + 1 })
      if (track.sightings === MIN_SIGHTINGS && !track.isWatching) {
        events.push({ kind: track.kind, time: track.start })
      }
    }
    return events
  }
}

function isSame(track: Track, { kind, x, y }: Message): boolean {
  return track.kind === kind && Math.abs(track.x - x) <= 3 && y >= track.y - 4
}
