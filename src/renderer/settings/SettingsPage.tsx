import { useEffect, useRef, useState } from 'react'
import { GAME_IDS, GAMES } from '../../shared/games.ts'
import { SearchField } from '../components/SearchField.tsx'
import fields from './fields.module.css'
import { Group, Row } from './fields.tsx'
import { GeneralSettings } from './GeneralSettings.tsx'
import { HotkeySettings } from './HotkeySettings.tsx'
import styles from './SettingsPage.module.css'
import { StorageSettings } from './StorageSettings.tsx'
import { SearchContext } from './search.ts'
import { VideoSettings } from './VideoSettings.tsx'

/** Whatever isn't about one game counts for all of them. */
const PAGES = [
  { title: 'General', Page: GeneralSettings },
  { title: 'Video & audio', Page: VideoSettings },
  { title: 'Storage', Page: StorageSettings },
  { title: 'Hotkeys', Page: HotkeySettings },
]

interface SettingsPageProps {
  onOpenGames: () => void
}

export function SettingsPage({ onOpenGames }: SettingsPageProps) {
  const [current, setCurrent] = useState(PAGES[0])
  const [search, setSearch] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const isSearching = search.trim() !== ''
  useEffect(() => {
    if (!isSearching) return
    const onKeyDown = (event: KeyboardEvent) => {
      // A hotkey that is being set needs this key for itself, and so does a dialog.
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if ((event.target as Element).closest('dialog')) return
      setSearch('')
      field.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isSearching])

  const { title, Page } = current
  return (
    <>
      <h1>Settings</h1>
      <SearchField ref={field} label="Search settings" value={search} onChange={setSearch} />
      <div className={styles.settings}>
        <nav className={styles.nav} aria-label="Settings">
          {PAGES.map((page) => (
            <button
              key={page.title}
              type="button"
              aria-current={page === current && !isSearching ? 'page' : undefined}
              onClick={() => {
                setCurrent(page)
                setSearch('')
              }}
            >
              {page.title}
            </button>
          ))}
        </nav>
        {isSearching ? (
          <Results search={search} onOpenGames={onOpenGames} />
        ) : (
          <section key={title} aria-label={title}>
            <Page />
          </section>
        )}
      </div>
    </>
  )
}

/** All settings at once. Those that don't fit the search leave themselves out. */
function Results({ search, onOpenGames }: SettingsPageProps & { search: string }) {
  return (
    <section className={fields.results} aria-label="Search results">
      {PAGES.map(({ title, Page }) => (
        <SearchContext key={title} value={{ text: search, group: title }}>
          <Page />
        </SearchContext>
      ))}
      <SearchContext value={{ text: search, group: 'Games' }}>
        <Group>
          <Row
            title="Settings for each game"
            hint="What to record and what to clip"
            keywords={GAME_WORDS}
          >
            <button type="button" className="button" onClick={onOpenGames}>
              Open games
            </button>
          </Row>
        </Group>
      </SearchContext>
      <p role="status" className={fields.nothing}>
        <span>No settings found</span>
      </p>
    </section>
  )
}

/** The names of all games, and what their own settings are about. */
const GAME_WORDS = [
  'auto-clips automatically kills headshots deaths assists rounds streak length black bars pause',
  ...GAME_IDS.flatMap((id) => {
    const { name, nickname = '' } = GAMES[id]
    return [name, name.replaceAll(' ', ''), nickname]
  }),
].join(' ')
