import koffi from 'koffi'
import { GAME_IDS, GAMES } from '../../shared/games.ts'
import type { FindDesktop, FindGames, GameWindow } from '../recording/runningGame.ts'
import type { Process } from '../recording/soundApps.ts'

/** Smaller windows are splash screens. */
const MIN_WIDTH = 640
const MIN_HEIGHT = 360

const NEAREST_MONITOR = 0x2
const DISPLAY_ATTACHED = 0x1
const DISPLAY_PRIMARY = 0x4

/**
 * Creates functions that look for supported games, and for the screen with the mouse on it.
 *
 * This only goes through Windows' lists of processes and windows. The process of a game
 * is never opened, because anti-cheat software watches for that.
 */
export function createGameFinder(listProcesses: () => Process[]): {
  findGames: FindGames
  findDesktop: FindDesktop
} {
  const windows = loadWindowsApi()
  const programs = new Map(
    GAME_IDS.flatMap((game) => {
      const { process, otherProcesses = [] } = GAMES[game]
      return [process, ...otherProcesses].map((name) => [name.toLowerCase(), game] as const)
    }),
  )

  /** The programs that have had the window of a game. It can be gone for a moment. */
  let recognized: number[] = []

  function findGames() {
    const games = listProcesses().flatMap(({ name, processId }) => {
      const game = programs.get(name.toLowerCase())
      if (!game) return []
      const window = windows.findWindow(processId)
      const { title } = GAMES[game]
      const isGame =
        !title ||
        recognized.includes(processId) ||
        (window && title.test(windows.readTitle(window.handle)))
      return isGame ? [{ game, processId, window }] : []
    })
    recognized = games.map(({ processId }) => processId)
    return games
  }

  function findDesktop(): GameWindow {
    const screen = windows.findActiveScreen()
    const { width, height } = screen
    return { handle: 0, isMinimized: false, isActive: true, size: { width, height }, screen }
  }

  return { findGames, findDesktop }
}

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

function loadWindowsApi() {
  const user32 = koffi.load('user32.dll')

  const rect = koffi.struct('RECT', {
    left: 'int32_t',
    top: 'int32_t',
    right: 'int32_t',
    bottom: 'int32_t',
  })
  koffi.struct('POINT', { x: 'int32_t', y: 'int32_t' })
  const monitorInfo = koffi.struct('MONITORINFOEXW', {
    cbSize: 'uint32_t',
    rcMonitor: rect,
    rcWork: rect,
    dwFlags: 'uint32_t',
    szDevice: koffi.array('char16_t', 32, 'String'),
  })
  const displayDevice = koffi.struct('DISPLAY_DEVICEW', {
    cb: 'uint32_t',
    DeviceName: koffi.array('char16_t', 32, 'String'),
    DeviceString: koffi.array('char16_t', 128, 'String'),
    StateFlags: 'uint32_t',
    DeviceID: koffi.array('char16_t', 128, 'String'),
    DeviceKey: koffi.array('char16_t', 128, 'String'),
  })

  const nextWindow = user32.func(
    'intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *class, const char16_t *title)',
  )
  const windowProcess = user32.func(
    'uint32_t __stdcall GetWindowThreadProcessId(intptr_t window, _Out_ uint32_t *processId)',
  )
  const isVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t window)')
  const isMinimized = user32.func('bool __stdcall IsIconic(intptr_t window)')
  const activeWindow = user32.func('intptr_t __stdcall GetForegroundWindow()')
  const clientRect = user32.func('bool __stdcall GetClientRect(intptr_t window, _Out_ RECT *rect)')
  const monitorOf = user32.func(
    'intptr_t __stdcall MonitorFromWindow(intptr_t window, uint32_t flags)',
  )
  const monitorAt = user32.func('intptr_t __stdcall MonitorFromPoint(POINT point, uint32_t flags)')
  const mousePosition = user32.func('bool __stdcall GetCursorPos(_Out_ POINT *point)')
  const windowTitle = user32.func(
    'int __stdcall GetWindowTextW(intptr_t window, _Out_ void *title, int length)',
  )
  const describeMonitor = user32.func(
    'bool __stdcall GetMonitorInfoW(intptr_t monitor, _Inout_ MONITORINFOEXW *info)',
  )
  const describeDisplay = user32.func(
    'bool __stdcall EnumDisplayDevicesW(const char16_t *device, uint32_t index, _Inout_ DISPLAY_DEVICEW *info, uint32_t flags)',
  )

  /** The largest window of a process, going by the part without borders. */
  function findWindow(processId: number): GameWindow | undefined {
    let best: GameWindow | undefined
    let bestArea = -1
    let handle: number = nextWindow(0, 0, null, null)
    for (; handle; handle = nextWindow(0, handle, null, null)) {
      const owner = [0]
      windowProcess(handle, owner)
      if (owner[0] !== processId || !isVisible(handle)) continue

      const inside: Rect = { left: 0, top: 0, right: 0, bottom: 0 }
      clientRect(handle, inside)
      const size = { width: inside.right, height: inside.bottom }
      const minimized = isMinimized(handle)
      if (!minimized && (size.width < MIN_WIDTH || size.height < MIN_HEIGHT)) continue

      const area = size.width * size.height
      if (area <= bestArea) continue
      bestArea = area
      const isActive = handle === activeWindow()
      best = {
        handle,
        isMinimized: minimized,
        isActive,
        size,
        screen: describe(monitorOf(handle, NEAREST_MONITOR)),
      }
    }
    return best
  }

  /** The title that Windows has remembered. This doesn't ask the program itself. */
  function readTitle(window: number): string {
    const title = Buffer.alloc(1024)
    const length = windowTitle(window, title, title.length / 2)
    return title.toString('utf16le', 0, length * 2)
  }

  /** The screen that has the mouse on it. */
  function findActiveScreen(): GameWindow['screen'] {
    // Without a mouse, it is the main screen.
    const mouse = { x: 0, y: 0 }
    mousePosition(mouse)
    return describe(monitorAt(mouse, NEAREST_MONITOR))
  }

  function describe(monitor: number): GameWindow['screen'] {
    const info = {
      cbSize: koffi.sizeof(monitorInfo),
      rcMonitor: { left: 0, top: 0, right: 1920, bottom: 1080 },
      szDevice: '',
    }
    describeMonitor(monitor, info)
    const { left, top, right, bottom } = info.rcMonitor
    const output = Math.max(0, listDisplays().indexOf(info.szDevice))
    return { x: left, y: top, width: right - left, height: bottom - top, output }
  }

  /** Names of the screens in use, in the order that screen capture numbers them: main screen first. */
  function listDisplays(): string[] {
    const names: string[] = []
    const info = { cb: koffi.sizeof(displayDevice), DeviceName: '', StateFlags: 0 }
    for (let i = 0; describeDisplay(null, i, info, 0); i++) {
      if (!(info.StateFlags & DISPLAY_ATTACHED)) continue
      if (info.StateFlags & DISPLAY_PRIMARY) names.unshift(info.DeviceName)
      else names.push(info.DeviceName)
    }
    return names
  }

  return { findWindow, readTitle, findActiveScreen }
}
