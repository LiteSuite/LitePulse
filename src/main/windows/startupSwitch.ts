import koffi from 'koffi'

const CURRENT_USER = -0x7fffffff
const SWITCHES = String.raw`Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
const ONLY_BINARY = 0x8

/**
 * Whether the player has turned a program off in the settings of Windows or the Task Manager.
 *
 * Windows has several marks for both. The odd ones mean off, such as 3, and the even ones on,
 * such as 2 and 6. Electron only knows 0 and 2, and takes everything else for off.
 */
export function isTurnedOff(name: string): boolean {
  const advapi32 = koffi.load('advapi32.dll')
  const getValue = advapi32.func(
    'int32_t __stdcall RegGetValueW(intptr_t key, const char16_t *path, const char16_t *name, uint32_t flags, void *type, _Out_ void *data, _Inout_ uint32_t *size)',
  )
  const mark = Buffer.alloc(64)
  const failed = getValue(CURRENT_USER, SWITCHES, name, ONLY_BINARY, null, mark, [mark.length])
  return !failed && mark[0] % 2 === 1
}
