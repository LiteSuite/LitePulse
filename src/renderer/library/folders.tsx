import { type SubmitEvent, useState } from 'react'
import { FAVORITES, FOLDER_NAME_LENGTH, findFolder, foldersOf } from '../../shared/folders.ts'
import type { Video } from '../../shared/library.ts'
import { confirm } from '../components/confirm.tsx'
import { showToast } from '../components/toasts.tsx'
import { call, useAppState } from '../state.tsx'
import styles from './folders.module.css'

interface ChooseFoldersProps {
  videos: Video[]
  onClose: () => void
  onSave?: () => void
}

/** Lets the player choose the folders of one or more videos. */
export function ChooseFolders({ videos, onClose, onSave }: ChooseFoldersProps) {
  const { folders } = useAppState()
  const [changes, setChanges] = useState<Record<string, boolean>>({})
  const [newName, setNewName] = useState('')

  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    // The dialog closes itself, but the page may take it away even before that.
    event.preventDefault()
    const ids = videos.map((video) => video.id)
    const all = { ...changes }
    if (newName.trim()) {
      const name = findFolder(folders, newName) ?? newName.trim()
      if (!findFolder(folders, name)) await call('createFolder', name)
      all[name] = true
    }
    for (const [folder, isIn] of Object.entries(all)) await call('putInFolder', ids, folder, isIn)
    onClose()
    onSave?.()
  }

  return (
    <dialog ref={(dialog) => dialog?.showModal()} aria-labelledby="folders-title" onClose={onClose}>
      <form method="dialog" onSubmit={save}>
        <h2 id="folders-title">Add to folder</h2>
        <p>Videos in a folder are never deleted automatically.</p>
        <div className={styles.folders}>
          {[FAVORITES, ...folders].map((folder) => {
            const amount = videos.filter((video) => foldersOf(video).includes(folder)).length
            const isMixed = !(folder in changes) && amount > 0 && amount < videos.length
            return (
              <label key={folder}>
                <input
                  type="checkbox"
                  ref={(box) => {
                    if (box) box.indeterminate = isMixed
                  }}
                  checked={changes[folder] ?? amount === videos.length}
                  onChange={(event) => setChanges({ ...changes, [folder]: event.target.checked })}
                />
                <span>{folder}</span>
              </label>
            )
          })}
        </div>
        <input
          className={`text-field ${styles.name}`}
          aria-label="New folder"
          placeholder="New folder"
          value={newName}
          maxLength={FOLDER_NAME_LENGTH}
          onChange={(event) => setNewName(event.target.value)}
        />
        <div className="buttons">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}

interface NameFolderProps {
  /** Left out for a new one. */
  folder?: string
  onClose: () => void
  onNamed: (name: string) => void
}

export function NameFolder({ folder, onClose, onNamed }: NameFolderProps) {
  const { folders } = useAppState()
  return (
    <dialog ref={(dialog) => dialog?.showModal()} aria-labelledby="folder-title" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={async (event) => {
          event.preventDefault()
          const field = event.currentTarget.elements.namedItem('name') as HTMLInputElement
          const name = field.value.trim()
          const taken = findFolder(folders, name)
          if (!name || (taken && taken !== folder)) {
            field.setCustomValidity(
              name ? 'You already have a folder with this name' : 'Enter a name',
            )
            field.reportValidity()
            return
          }
          if (folder) await call('renameFolder', folder, name)
          else await call('createFolder', name)
          onClose()
          onNamed(name)
        }}
      >
        <h2 id="folder-title">{folder ? 'Rename folder' : 'New folder'}</h2>
        <input
          name="name"
          className={`text-field ${styles.name}`}
          aria-label="Name"
          defaultValue={folder}
          maxLength={FOLDER_NAME_LENGTH}
          required
          onChange={(event) => event.target.setCustomValidity('')}
          onFocus={(event) => event.target.select()}
        />
        <div className="buttons">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            {folder ? 'Rename' : 'Create'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/** Returns whether the folder is gone. */
export async function deleteFolder(folder: string, isEmpty: boolean): Promise<boolean> {
  const isSure =
    isEmpty ||
    (await confirm({
      title: `Delete “${folder}”?`,
      text: "The videos in it stay in your library. They can be deleted automatically again, unless they're in another folder.",
      action: 'Delete folder',
    }))
  if (!isSure) return false
  await call('deleteFolder', folder)
  showToast(`Deleted the folder “${folder}”`)
  return true
}
