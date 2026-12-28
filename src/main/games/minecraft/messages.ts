import type { GameEvent } from '../../../shared/events.ts'

/**
 * How the messages go on after the name of a player who has died, in the English of every
 * version of Java Edition. There is more after some of them, such as who has done it.
 */
const DEATHS = [
  'died',
  'drowned',
  'blew up',
  'burned to death',
  'burnt to death',
  'froze to death',
  'starved to death',
  'withered away',
  'went up in flames',
  'went off with a bang',
  'experienced kinetic energy',
  'hit the ground too hard',
  'tried to swim in lava',
  'discovered the floor was lava',
  'discovered floor was lava',
  'suffocated in a wall',
  'left the confines of this world',
  "didn't want to live",
  'walked into (?:a cactus|fire|the danger zone)',
  // Nobody dies of falling asleep.
  'fell(?! asleep)',
  'was doomed to fall',
  'was struck by lightning',
  'was squished too much',
  'was stung to death',
  'was poked to death',
  'was pricked to death',
  'was burned to a crisp',
  'was burnt to a crisp',
  'was frozen to death',
  'was roasted in dragon',
  'was killed',
  'was (?:slain|shot|blown (?:up|off|from)|pummeled|fireballed|impaled|squashed)',
  'was (?:skewered|smashed|speared|obliterated)',
]

/** Servers can put something like "[VIP]" in front. What players write has their name in front. */
const PREFIX = '^(?:\\[[^\\]]*\\] ?)*'
const ACHIEVEMENT =
  ' has (?:made the advancement|completed the challenge|reached the goal|just earned the achievement) \\[(.+)\\]'
const DEATH = ` (?:${DEATHS.join('|')})`

/** What a message of the game says about a player: an achievement, a death, or nothing. */
export function readMessage(
  message: string,
  player: string,
): Pick<GameEvent, 'kind' | 'name'> | undefined {
  const start = `${PREFIX}${player.replace(/[^\w]/g, '\\$&')}`
  const [, name] = message.match(new RegExp(start + ACHIEVEMENT)) ?? []
  if (name) return { kind: 'achievement', name: name.slice(0, 60) }
  return new RegExp(`${start}${DEATH}\\b`).test(message) ? { kind: 'death' } : undefined
}
