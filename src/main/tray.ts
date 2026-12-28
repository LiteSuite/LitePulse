import { Menu, type NativeImage, nativeImage, Tray } from 'electron'
import waitingIcon from '../../resources/tray.png?asset'
import recordingIcon from '../../resources/tray-recording.png?asset'
import { nameOf } from '../shared/games.ts'
import type { RecorderStatus } from '../shared/status.ts'

export interface TrayActions {
  open: () => void
  clip: () => void
  stop: () => void
  resume: () => void
  recordDesktop: () => void
  quit: () => void
}

/** The icon next to the clock, for as long as LitePulse runs. */
export class TrayIcon {
  private readonly tray: Tray
  private readonly actions: TrayActions
  private text: string | undefined

  constructor(actions: TrayActions) {
    this.actions = actions
    this.tray = new Tray(loadIcon(waitingIcon))
    this.tray.on('click', actions.open)
  }

  update(status: RecorderStatus): void {
    const text = describeStatus(status)
    if (text === this.text) return
    this.text = text

    const { open, clip, stop, resume, recordDesktop, quit } = this.actions
    const isRecording = status.state === 'recording'
    const isPaused = status.state === 'paused'
    this.tray.setImage(loadIcon(isRecording ? recordingIcon : waitingIcon))
    this.tray.setToolTip(`LitePulse: ${text}`)
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: text, enabled: false },
        { type: 'separator' },
        { label: 'Open LitePulse', click: open },
        { label: 'Clip now', click: clip, visible: isRecording },
        { label: 'Stop recording', click: stop, visible: isRecording || isPaused },
        { label: 'Start recording', click: resume, visible: status.state === 'stopped' },
        { label: 'Record desktop', click: recordDesktop, visible: canRecord(status) },
        { type: 'separator' },
        { label: 'Quit', click: quit },
      ]),
    )
  }
}

/** Whether nothing is recorded at the moment. */
const canRecord = ({ state }: RecorderStatus) =>
  state === 'waiting' || state === 'stopped' || state === 'saving'

function describeStatus(status: RecorderStatus): string {
  switch (status.state) {
    case 'waiting':
      return 'Waiting for a game'
    case 'starting':
    case 'recording':
      return `Recording ${status.game ? nameOf(status.game) : 'your desktop'}`
    case 'paused':
      return "Paused while you're away"
    case 'stopped':
      return 'Recording stopped'
    case 'saving':
      return 'Saving your clips'
  }
}

/** The files have twice the size that is shown on a normal screen. */
function loadIcon(file: string): NativeImage {
  const image = nativeImage.createFromPath(file)
  return nativeImage.createFromBuffer(image.toPNG(), { scaleFactor: 2 })
}
