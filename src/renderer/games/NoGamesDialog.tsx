import { useLayoutEffect, useRef, useState } from 'react'
import { GAME_IDS } from '../../shared/games.ts'
import { useAppState } from '../state.tsx'

/** Tells the player what is missing if the app opens without any games. */
export function NoGamesDialog({ onOpenGames }: { onOpenGames: () => void }) {
  const { games } = useAppState().settings
  const [isOpen, setIsOpen] = useState(!GAME_IDS.some((id) => games[id]))
  const dialog = useRef<HTMLDialogElement>(null)
  const goToGames = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!isOpen) return
    dialog.current?.showModal()
    goToGames.current?.focus()
  }, [isOpen])
  if (!isOpen) return null

  const close = () => setIsOpen(false)
  return (
    <dialog ref={dialog} aria-labelledby="no-games-title" onClose={close}>
      <h2 id="no-games-title">Which games do you play?</h2>
      <p>Download the games you want to clip, and LitePulse will take it from there.</p>
      <div className="buttons">
        <button type="button" className="button" onClick={close}>
          Not now
        </button>
        <button
          ref={goToGames}
          type="button"
          className="button primary"
          onClick={() => {
            close()
            onOpenGames()
          }}
        >
          Go to games
        </button>
      </div>
    </dialog>
  )
}
