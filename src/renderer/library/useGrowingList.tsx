import { type ReactNode, useEffect, useRef, useState } from 'react'

/** Enough to fill even a large screen. */
const STEP = 60
/** How far below the window more is added, so that nobody sees the end. */
const AHEAD = '1500px'

/**
 * Shows the beginning of a long list, and more of it as the player scrolls. Hundreds of videos
 * that nobody looks at would only take memory. The element that is returned goes below the list.
 */
export function useGrowingList<Item>(items: Item[]): [Item[], ReactNode] {
  const [amount, setAmount] = useState(STEP)
  const end = useRef<HTMLDivElement>(null)
  const hasMore = items.length > amount

  // Watching starts anew after each step, because the end may still be in reach.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (!end.current) return
    const root = end.current.closest('main')
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => isIntersecting && setAmount((old) => old + STEP),
      { root, rootMargin: AHEAD },
    )
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [hasMore, amount])

  return [hasMore ? items.slice(0, amount) : items, hasMore && <div ref={end} />]
}
