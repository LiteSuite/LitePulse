import type { SavingVideo } from '../../shared/api.ts'
import { GameIcon } from '../components/GameIcon.tsx'
import { formatClock, formatTime } from '../format.ts'
import row from './RecordingRow.module.css'
import styles from './SavingRow.module.css'
import thumbnail from './Thumbnail.module.css'

/** Takes the place of a recording until it is ready to be played. */
export function SavingRow({ video }: { video: SavingVideo }) {
  return (
    <li className={styles.row}>
      <span className={`${thumbnail.thumbnail} ${styles.picture}`}>
        {video.game && <GameIcon game={video.game} />}
        <span className={`${thumbnail.duration} number`}>{formatTime(video.duration)}</span>
      </span>
      <span className={row.text}>
        <span className={row.title}>{video.title}</span>
        <span className="facts number">
          <span>{formatClock(video.createdAt)}</span>
          <span>Saving</span>
        </span>
      </span>
      <progress value={video.progress} aria-label={`Saving ${video.title}`} />
    </li>
  )
}
