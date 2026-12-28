import { useAppState, useUpdateSettings } from '../state.tsx'
import { Group, HotkeyField, NumberField, Row, SwitchRow } from './fields.tsx'

const TAKEN = 'This key is already in use. Pick a different one.'

export function HotkeySettings() {
  const { settings, takenHotkeys } = useAppState()
  const update = useUpdateSettings()
  return (
    <Group>
      <Row
        title="Clip hotkey"
        keywords="key shortcut keybind"
        hint={takenHotkeys.includes('clip') ? TAKEN : 'Works while you play'}
      >
        <HotkeyField
          label="Clip hotkey"
          value={settings.clipHotkey}
          onChange={(clipHotkey) => update({ clipHotkey })}
        />
      </Row>
      <Row
        title="Clip length"
        keywords="seconds duration time"
        hint="Counts back from when you press it"
      >
        <NumberField
          label="Clip length"
          unit="s"
          value={settings.clipHotkeySeconds}
          min={5}
          max={300}
          onChange={(clipHotkeySeconds) => update({ clipHotkeySeconds })}
        />
      </Row>
      <Row
        title="Desktop hotkey"
        keywords="key shortcut keybind"
        hint={
          takenHotkeys.includes('desktop')
            ? TAKEN
            : 'Records the screen your mouse is on. Press it again to stop.'
        }
      >
        <HotkeyField
          label="Desktop hotkey"
          value={settings.desktopHotkey}
          onChange={(desktopHotkey) => update({ desktopHotkey })}
        />
      </Row>
      <SwitchRow
        title="Play a sound"
        keywords="audio noise notification"
        hint="When you save a clip"
        value={settings.playSounds}
        onChange={(playSounds) => update({ playSounds })}
      />
    </Group>
  )
}
