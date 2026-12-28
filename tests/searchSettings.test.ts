import { expect, it } from 'vitest'
import { isFound } from '../src/renderer/settings/search.ts'

const OVERLAY = "In-game overlay Shows when you're clipping"

it.each([
  ['overlay', true],
  [' OVER ', true],
  ['clip overlay', true],
  ['in game', true],
  ['ingame', true],
  ['in-game', true],
  ['youre', true],
  // Nobody should have to guess whether it is one or many.
  ['overlays', true],
  ['verlay', false],
  ['overlay sound', false],
])('looks for "%s" at the start of words', (search, isThere) => {
  expect(isFound(search, OVERLAY)).toBe(isThere)
})
