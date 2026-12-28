import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { GAME_IDS, GAMES, type GameId } from '../../shared/games.ts'
import { GameIcon } from '../components/GameIcon.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { formatDaysAgo, formatSize } from '../format.ts'
import type { Page } from '../Rail.tsx'
import { Description, Group, Row } from '../settings/fields.tsx'
import { call, useAppState } from '../state.tsx'
import { GameSettings } from './GameSettings.tsx'
import styles from './GamesPage.module.css'

/** How long ago a game can be played to count as recently played. In milliseconds. */
const RECENT = 30 * 24 * 60 * 60_000

interface GamesPageProps {
  /** The game whose settings are open. */
  game?: GameId
  onNavigate: (page: Page) => void
}

/** All games that LitePulse supports. A downloaded one opens its settings. */
export function GamesPage({ game, onNavigate }: GamesPageProps) {
  const { games } = useAppState().settings
  const own = game && games[game]
  return (
    <div className={styles.page}>
      {own ? (
        <GameSettings game={game} settings={own} onClose={() => onNavigate('games')} />
      ) : (
        <GameList onOpen={(game) => onNavigate({ game })} />
      )}
    </div>
  )
}

function GameList({ onOpen }: { onOpen: (game: GameId) => void }) {
  const { games, lastPlayed } = useAppState().settings
  const [search, setSearch] = useState('')

  const timeOf = (game: GameId) => lastPlayed[game] ?? 0
  const sorted = GAME_IDS.toSorted(
    (a, b) => timeOf(b) - timeOf(a) || GAMES[a].name.localeCompare(GAMES[b].name),
  )
  const downloaded = sorted.filter((game) => games[game])
  const isRecent = (game: GameId) => !games[game] && timeOf(game) > Date.now() - RECENT
  const recent = sorted.filter(isRecent)
  const others = sorted.filter((game) => !games[game] && !isRecent(game))
  const groups = [
    { title: 'Downloaded', games: downloaded },
    { title: 'Recently played', games: recent },
    { title: others.length === sorted.length ? 'All games' : 'More games', games: others },
  ]

  const isFound = (game: GameId) => {
    const { name, nickname = '' } = GAMES[game]
    return simplify(name + nickname).includes(simplify(search))
  }
  return (
    <>
      <h1>Games</h1>
      <SearchField label="Search games" value={search} onChange={setSearch} />
      {downloaded.length === 0 && (
        <p className={styles.note}>Download the games you want LitePulse to record</p>
      )}
      {groups.map(({ title, games }) => {
        const found = games.filter(isFound)
        if (found.length === 0) return null
        return (
          <Group key={title} title={title}>
            {found.map((game) => (
              <GameRow key={game} game={game} onOpen={() => onOpen(game)} />
            ))}
          </Group>
        )
      })}
      {!sorted.some(isFound) && <p className={styles.note}>No games found</p>}
    </>
  )
}

/** "counterstrike2" for "Counter-Strike 2", because nobody types that exactly. */
function simplify(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

function GameRow({ game, onOpen }: { game: GameId; onOpen: () => void }) {
  const { settings, downloads } = useAppState()
  const { name, isBeta, finds } = GAMES[game]
  const played = settings.lastPlayed[game]
  const hint = played ? `Last played ${formatDaysAgo(played)}` : `Finds ${finds}`
  const icon = <GameIcon game={game} />
  if (settings.games[game]) {
    return (
      <button type="button" className={styles.game} onClick={onOpen}>
        <Description icon={icon} title={name} isBeta={isBeta} hint={hint} />
        <ChevronRight size={17} />
      </button>
    )
  }

  const { size, percent } = downloads[game]
  return (
    <Row icon={icon} title={name} isBeta={isBeta} hint={hint}>
      <div className={styles.download}>
        <span className="quiet number">{formatSize(size)}</span>
        <button
          type="button"
          className="button"
          aria-label={`Download ${name}`}
          disabled={percent !== undefined}
          onClick={() => call('addGame', game)}
        >
          {percent === undefined ? 'Download' : `${percent}%`}
        </button>
      </div>
    </Row>
  )
}
