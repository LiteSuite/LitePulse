import { Activity, useEffect, useLayoutEffect, useState } from 'react'
import { findFolder } from '../shared/folders.ts'
import styles from './App.module.css'
import { showToast } from './components/toasts.tsx'
import { EditorPage } from './editor/EditorPage.tsx'
import { GamesPage } from './games/GamesPage.tsx'
import { NoGamesDialog } from './games/NoGamesDialog.tsx'
import { LibraryPage } from './library/LibraryPage.tsx'
import { keyOf, type Page, Rail } from './Rail.tsx'
import { SettingsPage } from './settings/SettingsPage.tsx'
import { useAppState } from './state.tsx'
import { Version } from './Version.tsx'

export function App() {
  const { videos, folders, settings } = useAppState()
  // Before anything is painted, so that the window doesn't change its color while it opens.
  useLayoutEffect(() => {
    document.documentElement.dataset.color = settings.color
  }, [settings.color])
  const [chosenPage, setPage] = useState<Page>('clips')
  // A folder can be gone, such as after the player chose another place for the videos.
  const folder = typeof chosenPage === 'object' && 'folder' in chosenPage && chosenPage.folder
  const isGone = folder && !findFolder(folders, folder)
  const page = isGone ? 'clips' : chosenPage
  const [openId, setOpenId] = useState<string>()
  const openVideo = videos.find((video) => video.id === openId)
  useEffect(
    () =>
      window.litepulse.on('clipSaved', ({ id, title }) =>
        showToast(`Saved “${title}”`, { label: 'Open', run: () => setOpenId(id) }),
      ),
    [],
  )

  return (
    <>
      <div className={styles.titleBar} />
      {openVideo && (
        <EditorPage
          key={openVideo.id}
          video={openVideo}
          onOpen={setOpenId}
          onClose={() => setOpenId(undefined)}
        />
      )}
      {/* Hidden instead of removed, so that everything is still at the same place afterwards. */}
      <Activity mode={openVideo ? 'hidden' : 'visible'}>
        <div className={styles.layout}>
          <Rail page={page} onNavigate={setPage} />
          <main key={keyOf(page)} className={styles.page}>
            {page === 'settings' ? (
              <SettingsPage onOpenGames={() => setPage('games')} />
            ) : page === 'games' ? (
              <GamesPage onNavigate={setPage} />
            ) : typeof page === 'object' && 'game' in page ? (
              <GamesPage game={page.game} onNavigate={setPage} />
            ) : (
              <LibraryPage view={page} onOpen={setOpenId} onNavigate={setPage} />
            )}
          </main>
          <Version />
          <NoGamesDialog onOpenGames={() => setPage('games')} />
        </div>
      </Activity>
    </>
  )
}
