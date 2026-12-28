import {
  Clapperboard,
  Film,
  Folder,
  Gamepad2,
  type LucideIcon,
  Plus,
  Settings2,
  Star,
} from 'lucide-react'
import { useState } from 'react'
import logo from '../../resources/icon-small.svg'
import { FAVORITES, foldersOf, isKept } from '../shared/folders.ts'
import type { GameId } from '../shared/games.ts'
import type { Video } from '../shared/library.ts'
import { GIGABYTE, totalSize } from '../shared/storage.ts'
import { formatSize } from './format.ts'
import { NameFolder } from './library/folders.tsx'
import styles from './Rail.module.css'
import { Recorder } from './Recorder.tsx'
import { useAppState } from './state.tsx'

export type LibraryView = 'clips' | 'recordings' | { folder: string }
export type Page = LibraryView | 'games' | { game: GameId } | 'settings'

interface NavItem {
  page: Page
  label: string
  icon: LucideIcon
  amount?: number
}

interface RailProps {
  page: Page
  onNavigate: (page: Page) => void
}

export function Rail({ page, onNavigate }: RailProps) {
  const { videos, folders } = useAppState()
  const [isNaming, setIsNaming] = useState(false)
  const amountOf = (kind: Video['kind']) => videos.filter((video) => video.kind === kind).length
  const items: NavItem[] = [
    { page: 'clips', label: 'Clips', icon: Clapperboard, amount: amountOf('clip') },
    { page: 'recordings', label: 'Recordings', icon: Film, amount: amountOf('recording') },
    { page: 'games', label: 'Games', icon: Gamepad2 },
    { page: 'settings', label: 'Settings', icon: Settings2 },
  ]
  const folderItems = [FAVORITES, ...folders].map((folder) => ({
    page: { folder },
    label: folder,
    icon: folder === FAVORITES ? Star : Folder,
    amount: videos.filter((video) => foldersOf(video).includes(folder)).length,
  }))
  // The settings of a game belong to the games.
  const current = typeof page === 'object' && 'game' in page ? 'games' : page
  const show = (item: NavItem) => (
    <NavButton key={item.label} item={item} current={current} onNavigate={onNavigate} />
  )

  return (
    <div className={styles.rail}>
      <div className={styles.brand}>
        <img src={logo} alt="" width={22} height={22} />
        LitePulse
      </div>
      <nav className={styles.nav}>{items.map(show)}</nav>
      <div className={styles.heading}>
        <h2 id="folders">Folders</h2>
        <button
          type="button"
          className="button plain icon"
          title="New folder"
          aria-label="New folder"
          onClick={() => setIsNaming(true)}
        >
          <Plus size={16} />
        </button>
      </div>
      <nav className={`${styles.nav} ${styles.folders}`} aria-labelledby="folders">
        {folderItems.map(show)}
      </nav>
      {isNaming && (
        <NameFolder
          onClose={() => setIsNaming(false)}
          onNamed={(folder) => onNavigate({ folder })}
        />
      )}
      <Recorder />
      <StorageMeter />
    </div>
  )
}

interface NavButtonProps {
  item: NavItem
  current: Page
  onNavigate: (page: Page) => void
}

function NavButton({ item, current, onNavigate }: NavButtonProps) {
  const { page, label, icon: Icon, amount } = item
  return (
    <button
      type="button"
      aria-current={keyOf(page) === keyOf(current) ? 'page' : undefined}
      onClick={() => onNavigate(page)}
    >
      <Icon size={17} />
      <span className={styles.label}>{label}</span>
      <span className={`${styles.amount} number`}>{amount}</span>
    </button>
  )
}

/** Tells pages apart. A folder can have the same name as one of the other pages. */
export function keyOf(page: Page): string {
  if (typeof page === 'string') return page
  return 'game' in page ? `game ${page.game}` : `folder ${page.folder}`
}

/** How full the library is, and how much of that is in folders and will never be cleared up. */
function StorageMeter() {
  const { videos, settings } = useAppState()
  const cap = settings.storageCapGB * GIGABYTE
  const kept = totalSize(videos.filter(isKept))
  const others = totalSize(videos) - kept
  const share = (size: number) => ({ width: `${Math.min(100, (100 * size) / cap)}%` })

  return (
    <div className={styles.storage}>
      <div className={styles.meter}>
        <div className={styles.kept} style={share(kept)} />
        <div className={styles.others} style={share(others)} />
      </div>
      <p className="quiet number">
        {formatSize(kept + others)} of {settings.storageCapGB} GB used
      </p>
      {kept > 0.8 * cap && (
        <p>Videos in folders take up most of your space. Take some out or raise the limit.</p>
      )}
    </div>
  )
}
