import { createContext, type ReactNode, useContext } from 'react'

interface Search {
  /** What the player has typed. */
  text: string
  /** The title of the settings around, which also finds all of them. */
  group: string
}

/** Set while the player searches the settings. Then only those that fit are there. */
export const SearchContext = createContext<Search | undefined>(undefined)

/** Whether a setting should be there, going by whatever is plain text of these. */
export function useIsFound(...about: ReactNode[]): boolean {
  const search = useContext(SearchContext)
  const texts = about.filter((it) => typeof it === 'string')
  return !search || isFound(search.text, [search.group, ...texts].join(' '))
}

/** Whether every word that the player has typed is the start of a word in a text. */
export function isFound(search: string, text: string): boolean {
  // "In-game" is found as "ingame", "in" and "game".
  const words = text.split(/\s+/).flatMap((word) => [word, ...word.split(/[^\p{L}\p{N}]+/u)])
  const starts = words.map(simplify)
  return search
    .split(/\s+/)
    .map((word) => simplify(word).replace(/(?<=...)s$/, ''))
    .every((word) => starts.some((start) => start.startsWith(word)))
}

function simplify(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}
