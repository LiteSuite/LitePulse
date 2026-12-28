import { Monitor } from 'lucide-react'
import type { ReactNode } from 'react'
import type { SavingVideo } from '../../shared/api.ts'
import type { Video } from '../../shared/library.ts'
import { EventCounts } from '../components/events.tsx'
import { GameIcon } from '../components/GameIcon.tsx'
import { formatClock, formatTime } from '../format.ts'
import { useAppState } from '../state.tsx'
import { useNow } from '../useNow.ts'
import row from './RecordingRow.module.css'
import thumbnail from './Thumbnail.module.css'
import styles from './UnfinishedRow.module.css'

/** Shows what is being recorded right now. */
export function LiveRow({ video }: { video: Video }) {
  const { recorder } = useAppState()
  const now = useNow()
  const isRecording = recorder.state === 'recording'
  // The clock of the recorder goes on between two updates, and is the same as in the corner.
  const seconds = isRecording ? Math.max(0, now - recorder.since) / 1000 : video.duration
  const status = isRecording ? <span className={styles.live}>Recording</span> : 'Paused'
  return (
    <UnfinishedRow video={video} seconds={seconds} status={status}>
      <EventCounts events={video.events} />
    </UnfinishedRow>
  )
}

/** Takes the place of a recording until it is ready to be played. */
export function SavingRow({ video }: { video: SavingVideo }) {
  return (
    <UnfinishedRow video={video} seconds={video.duration} status="Saving">
      <progress value={video.progress} aria-label={`Saving ${video.title}`} />
    </UnfinishedRow>
  )
}

interface UnfinishedRowProps {
  video: Video
  seconds: number
  status: ReactNode
  children: ReactNode
}

function UnfinishedRow({ video, seconds, status, children }: UnfinishedRowProps) {
  return (
    <li className={styles.row}>
      <span className={`${thumbnail.thumbnail} ${styles.picture}`}>
        {video.game ? <GameIcon game={video.game} /> : <Monitor size={28} strokeWidth={1.75} />}
        <span className={`${thumbnail.duration} number`}>{formatTime(seconds)}</span>
      </span>
      <span className={row.text}>
        <span className={row.title}>{video.title}</span>
        <span className="facts number">
          <span>{formatClock(video.createdAt)}</span>
          <span>{status}</span>
        </span>
      </span>
      {children}
    </li>
  )
}
