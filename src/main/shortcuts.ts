import { globalShortcut } from 'electron'

export const SHORTCUTS = {
  openApp: 'CommandOrControl+Shift+K',
  quickPaste: 'CommandOrControl+Shift+Space'
}

/** Returns the shortcuts the OS refused, usually because another app already owns them. */
export function registerShortcuts(actions: { openApp: () => void; quickPaste: () => void }): string[] {
  const failed: string[] = []
  if (!globalShortcut.register(SHORTCUTS.openApp, actions.openApp)) failed.push(SHORTCUTS.openApp)
  if (!globalShortcut.register(SHORTCUTS.quickPaste, actions.quickPaste)) failed.push(SHORTCUTS.quickPaste)
  return failed
}
