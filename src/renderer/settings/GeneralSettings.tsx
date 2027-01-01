import { COLORS } from '../../shared/settings.ts'
import { Select } from '../components/Select.tsx'
import { call, useAppState, useUpdateSettings } from '../state.tsx'
import { ColorField } from './ColorField.tsx'
import { Group, Row, SwitchRow } from './fields.tsx'

export function GeneralSettings() {
  const { settings, isFromStore } = useAppState()
  const update = useUpdateSettings()
  return (
    <Group>
      <SwitchRow
        title="Start with Windows"
        keywords="startup autostart boot launch login"
        hint="Runs in the background until you play"
        value={settings.startWithWindows}
        onChange={(startWithWindows) => update({ startWithWindows })}
      />
      {!isFromStore && (
        <SwitchRow
          title="Update automatically"
          keywords="upgrade new version"
          hint="Only while no game is running"
          value={settings.autoUpdate}
          onChange={(autoUpdate) => update({ autoUpdate })}
        />
      )}
      <SwitchRow
        title="In-game overlay"
        keywords="notification popup message"
        hint="Shows briefly when recording starts and when you clip. Each game also has its own switch."
        value={settings.showOverlay}
        onChange={(showOverlay) => update({ showOverlay })}
      />
      <SwitchRow
        title="Discord status"
        keywords="rich presence activity playing"
        hint="Lets your friends see which game you're clipping"
        value={settings.showOnDiscord}
        onChange={(showOnDiscord) => update({ showOnDiscord })}
      />
      <Row
        title="Discord file limit"
        keywords="size MB nitro share compress"
        hint="Clips you copy for Discord are shrunk to fit"
      >
        <Select
          label="Discord file limit"
          value={settings.discordLimitMB}
          options={[
            { value: 10, name: '10 MB' },
            { value: 20, name: '20 MB (free)' },
            { value: 50, name: '50 MB (Nitro Basic)' },
            { value: 1000, name: '1 GB (Nitro)' },
          ]}
          onChange={(discordLimitMB) => update({ discordLimitMB })}
        />
      </Row>
      <Row title="Theme" keywords="dark light mode appearance color look">
        <Select
          label="Theme"
          value={settings.theme}
          options={[
            { value: 'light', name: 'Light' },
            { value: 'dark', name: 'Dark' },
            { value: 'system', name: 'System' },
          ]}
          onChange={(theme) => update({ theme })}
        />
      </Row>
      <Row
        title="Color"
        keywords={`colour theme accent appearance look purple blue green orange pink gray grey black white ${COLORS.join(' ')}`}
      >
        <ColorField value={settings.color} onChange={(color) => update({ color })} />
      </Row>
      <Row
        title="Log"
        keywords="error bug problem crash debug help"
        hint="Look here when something doesn't work"
      >
        <button type="button" className="button" onClick={() => call('openLog')}>
          Open
        </button>
      </Row>
    </Group>
  )
}
