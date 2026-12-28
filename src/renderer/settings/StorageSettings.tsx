import { bytesPerHour } from '../../shared/quality.ts'
import type { Settings } from '../../shared/settings.ts'
import {
  findExpired,
  GIGABYTE,
  planCleanup,
  storageRules,
  totalSize,
} from '../../shared/storage.ts'
import { confirm } from '../components/confirm.tsx'
import { Select } from '../components/Select.tsx'
import { count, formatSize } from '../format.ts'
import { call, useAppState, useUpdateSettings } from '../state.tsx'
import { Group, NumberField, Row, SwitchRow } from './fields.tsx'
import styles from './StorageSettings.module.css'

export function StorageSettings() {
  const { settings, videos, recorder } = useAppState()
  const update = useUpdateSettings()
  const { storageCapGB, recordingsFirst, keepClipsDays, keepRecordingsDays, libraryFolder } =
    settings
  const hours = (storageCapGB * GIGABYTE) / bytesPerHour(settings)

  /** A lower cap can delete videos right away, so the player gets to see how many. */
  const changeCap = async (cap: number) => {
    const change = { storageCapGB: cap }
    const goners = planCleanup(videos, storageRules({ ...settings, ...change }))
    const isSure =
      goners.length === 0 ||
      (await confirm({
        title: `Delete ${count(goners.length, 'video')}?`,
        text: `Your oldest videos will be deleted to free up ${formatSize(totalSize(goners))}. Those in a folder are safe.`,
        action: 'Delete',
      }))
    if (isSure) await update(change)
  }

  /** So can a shorter time. */
  const changeDays = async (change: Partial<Settings>, name: string) => {
    const rules = (all: Settings) => findExpired(videos, storageRules(all), Date.now())
    const known = new Set(rules(settings))
    const goners = rules({ ...settings, ...change }).filter((video) => !known.has(video))
    const isSure =
      goners.length === 0 ||
      (await confirm({
        title: `Delete ${count(goners.length, name)}?`,
        text: `${goners.length > 1 ? "They're" : "It's"} older than that and will be deleted right away. Those in a folder are safe.`,
        action: 'Delete',
      }))
    if (isSure) await update(change)
  }

  return (
    <Group>
      <Row
        title="Storage limit"
        keywords="disk drive space full size cap"
        hint={`About ${count(Math.round(hours), 'hour')} of gameplay. When it's full, your oldest videos are deleted, except those in a folder.`}
      >
        <NumberField
          label="Storage limit"
          unit="GB"
          value={storageCapGB}
          min={1}
          max={20_000}
          onChange={changeCap}
        />
      </Row>
      <SwitchRow
        title="Delete recordings first"
        keywords="disk space"
        hint="Clips are only deleted once there are no recordings left"
        value={recordingsFirst}
        onChange={(value) => update({ recordingsFirst: value })}
      />
      <Row
        title="Keep clips for"
        keywords="days age old delete"
        hint="Clips in a folder are never deleted"
      >
        <Select
          label="Keep clips for"
          value={keepClipsDays}
          options={TIMES}
          onChange={(days) => changeDays({ keepClipsDays: days }, 'clip')}
        />
      </Row>
      <Row
        title="Keep recordings for"
        keywords="days age old delete"
        hint="Recordings in a folder are never deleted"
      >
        <Select
          label="Keep recordings for"
          value={keepRecordingsDays}
          options={TIMES}
          onChange={(days) => changeDays({ keepRecordingsDays: days }, 'recording')}
        />
      </Row>
      <Row
        title="Save videos in"
        keywords="folder location path directory disk drive"
        hint={<span className={styles.path}>{libraryFolder}</span>}
      >
        <button
          type="button"
          className="button"
          disabled={recorder.state !== 'waiting' && recorder.state !== 'stopped'}
          onClick={() => call('chooseFolder')}
        >
          Change
        </button>
      </Row>
    </Group>
  )
}

/** In days. */
const TIMES = [
  { value: 0, name: 'No time limit' },
  { value: 1, name: '1 day' },
  { value: 2, name: '2 days' },
  { value: 3, name: '3 days' },
  { value: 7, name: '1 week' },
  { value: 14, name: '2 weeks' },
  { value: 30, name: '1 month' },
  { value: 90, name: '3 months' },
  { value: 180, name: '6 months' },
  { value: 365, name: '1 year' },
]
