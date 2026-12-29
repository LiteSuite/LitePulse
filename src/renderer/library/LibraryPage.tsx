import { CircleCheck, Copy, FolderOpen, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import { type MouseEvent, useEffect, useState } from 'react'
import type { SavingVideo } from '../../shared/api.ts'
import { FAVORITES, foldersOf } from '../../shared/folders.ts'
import { GAME_IDS } from '../../shared/games.ts'
import type { Video } from '../../shared/library.ts'
import { showToast } from '../components/toasts.tsx'
import { formatDay, formatSize } from '../format.ts'
import type { LibraryView, Page } from '../Rail.tsx'
import { call, describeError, useAppState } from '../state.tsx'
import { ClipCard } from './ClipCard.tsx'
import { ChooseFolders, deleteFolder, NameFolder } from './folders.tsx'
import { useGameFilter } from './GameFilter.tsx'
import styles from './LibraryPage.module.css'
import { RecordingRow } from './RecordingRow.tsx'
import { LiveRow, SavingRow } from './UnfinishedRow.tsx'
import { useGrowingList } from './useGrowingList.tsx'
import { useSelection } from './useSelection.ts'
import { deleteVideos, nameOf } from './VideoActions.tsx'

interface LibraryPageProps {
  view: LibraryView
  onOpen: (id: string) => void
  onNavigate: (page: Page) => void
}

export function LibraryPage({ view, onOpen, onNavigate }: LibraryPageProps) {
  const state = useAppState()
  const folder = typeof view === 'object' ? view.folder : undefined
  const kind = typeof view === 'object' ? 'videos' : view
  const isShown = (video: Video) =>
    folder ? foldersOf(video).includes(folder) : `${video.kind}s` === kind
  // Those that aren't ready can only be looked at.
  const { live, saving } = state
  const unfinished = kind === 'recordings' ? [...(live ? [live] : []), ...saving] : []
  const [gameFilter, all] = useGameFilter<Video | SavingVideo>([
    ...unfinished,
    ...state.videos.filter(isShown),
  ])
  const [shown, end] = useGrowingList(all)
  const videos = all.filter((video) => !video.unfinished)
  const [isChoosing, setIsChoosing] = useState(false)
  const hasGames = GAME_IDS.some((id) => state.settings.games[id])
  const Item = kind === 'recordings' ? RecordingRow : ClipCard
  const { isSelecting, chosen, start, stop, chooseAll, toggle } = useSelection(videos)
  const deleteChosen = async () => {
    if (chosen.length > 0 && (await deleteVideos(chosen))) stop()
  }
  const onClick = ({ ctrlKey, shiftKey }: MouseEvent, id: string) => {
    if (isSelecting || ctrlKey || shiftKey) toggle(id, shiftKey)
    else onOpen(id)
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.target as Element).closest('dialog, [popover]')) return
      if (event.ctrlKey && event.key.toLowerCase() === 'a') chooseAll()
      else if (isSelecting && event.key === 'Delete') void deleteChosen()
      else if (isSelecting && event.key === 'Escape') stop()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <>
      {isSelecting ? (
        <SelectionBar
          kind={kind}
          chosen={chosen}
          onChooseAll={chooseAll}
          onCopy={() => copyVideos(chosen)}
          onChooseFolders={() => setIsChoosing(true)}
          onDelete={deleteChosen}
          onCancel={stop}
        />
      ) : (
        <header className={styles.header}>
          <h1>{folder ?? TITLES[view as keyof typeof TITLES]}</h1>
          {gameFilter}
          {folder && videos.length > 0 && (
            <button type="button" className="button plain" onClick={() => copyVideos(videos)}>
              <Copy size={16} />
              Copy all
            </button>
          )}
          {videos.length > 0 && (
            <button type="button" className="button plain" onClick={start}>
              <CircleCheck size={16} />
              Select
            </button>
          )}
          {!folder && (
            <button type="button" className="button plain" onClick={() => call('openFolder')}>
              <FolderOpen size={16} />
              Open in Explorer
            </button>
          )}
          {folder && folder !== FAVORITES && (
            <FolderButtons folder={folder} isEmpty={videos.length === 0} onNavigate={onNavigate} />
          )}
        </header>
      )}
      {isChoosing && (
        <ChooseFolders videos={chosen} onClose={() => setIsChoosing(false)} onSave={stop} />
      )}
      {groupByDay(shown).map(([day, ofDay]) => (
        <section key={day} className={styles.day}>
          <h3>{day}</h3>
          <ul className={kind === 'recordings' ? styles.rows : styles.grid}>
            {ofDay.map((video) =>
              'progress' in video ? (
                <SavingRow key={video.id} video={video} />
              ) : video.unfinished ? (
                <LiveRow key={video.id} video={video} />
              ) : (
                <Item
                  key={video.id}
                  video={video}
                  isSelected={isSelecting ? chosen.includes(video) : undefined}
                  onClick={(event) => onClick(event, video.id)}
                />
              ),
            )}
          </ul>
        </section>
      ))}
      {end}
      {all.length === 0 && (
        <div className={styles.empty}>
          <h2>{folder ? 'Nothing in here yet' : `No ${kind} yet`}</h2>
          <p className="quiet">
            {folder || hasGames ? emptyText(view) : 'Choose the games you play to get started'}
          </p>
          {!folder && !hasGames && (
            <button type="button" className="button primary" onClick={() => onNavigate('games')}>
              Choose games
            </button>
          )}
        </div>
      )}
    </>
  )
}

const TITLES = { clips: 'Clips', recordings: 'Recordings' }

const EMPTY = {
  clips: 'Play a match and your best moments show up here.',
  recordings: 'Play a match and the full recording shows up here.',
}

function emptyText(view: LibraryView): string {
  if (typeof view === 'string') return EMPTY[view]
  return view.folder === FAVORITES
    ? 'Star the ones you love. Videos in a folder are never deleted automatically.'
    : 'Open the menu of a clip and choose “Add to folder”, or select several at once.'
}

async function copyVideos(videos: Video[]): Promise<void> {
  if (videos.length === 0) return
  const ids = videos.map((video) => video.id)
  const isCopied = await window.litepulse.call('copyVideos', ids).then(
    () => true,
    (error) => showToast(describeError(error)),
  )
  if (isCopied) showToast(`Copied ${nameOf(videos)}. Paste with Ctrl+V.`)
}

interface FolderButtonsProps extends Pick<LibraryPageProps, 'onNavigate'> {
  folder: string
  isEmpty: boolean
}

function FolderButtons({ folder, isEmpty, onNavigate }: FolderButtonsProps) {
  const [isNaming, setIsNaming] = useState(false)
  return (
    <>
      <button type="button" className="button plain" onClick={() => setIsNaming(true)}>
        <Pencil size={16} />
        Rename
      </button>
      <button
        type="button"
        className="button plain"
        onClick={async () => {
          if (await deleteFolder(folder, isEmpty)) onNavigate('clips')
        }}
      >
        <Trash2 size={16} />
        Delete folder
      </button>
      {isNaming && (
        <NameFolder
          folder={folder}
          onClose={() => setIsNaming(false)}
          onNamed={(name) => onNavigate({ folder: name })}
        />
      )}
    </>
  )
}

interface SelectionBarProps {
  kind: 'clips' | 'recordings' | 'videos'
  chosen: Video[]
  onChooseAll: () => void
  onCopy: () => void
  onChooseFolders: () => void
  onDelete: () => void
  onCancel: () => void
}

/** Takes the place of the header while the player is selecting videos. */
function SelectionBar(props: SelectionBarProps) {
  const { kind, chosen, onChooseAll, onCopy, onChooseFolders, onDelete, onCancel } = props
  const size = chosen.reduce((sum, video) => sum + video.size, 0)
  return (
    <header className={`${styles.header} ${styles.selection}`}>
      <h1>{chosen.length > 0 ? `${chosen.length} selected` : `Select ${kind}`}</h1>
      <p className="quiet">{chosen.length > 0 && formatSize(size)}</p>
      <button type="button" className="button plain" onClick={onChooseAll}>
        <CircleCheck size={16} />
        Select all
      </button>
      <button
        type="button"
        className="button plain"
        disabled={chosen.length === 0}
        onClick={onChooseFolders}
      >
        <FolderPlus size={16} />
        Add to folder
      </button>
      <button
        type="button"
        className="button plain"
        disabled={chosen.length === 0}
        onClick={onCopy}
      >
        <Copy size={16} />
        Copy
      </button>
      <button
        type="button"
        className="button plain"
        disabled={chosen.length === 0}
        onClick={onDelete}
      >
        <Trash2 size={16} />
        Delete
      </button>
      <button type="button" className="button plain" onClick={onCancel}>
        Cancel
      </button>
    </header>
  )
}

function groupByDay<Item extends Video>(videos: Item[]): Array<[string, Item[]]> {
  const days = new Map<string, Item[]>()
  for (const video of videos) {
    const day = formatDay(video.createdAt)
    days.set(day, [...(days.get(day) ?? []), video])
  }
  return [...days]
}
