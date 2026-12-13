import { execFile } from 'node:child_process'
import { app, systemPreferences } from 'electron'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const run = (command: string, args: string[]): Promise<boolean> =>
  new Promise((resolve) => execFile(command, args, { timeout: 5000 }, (error) => resolve(!error)))

/**
 * Gives focus back to the app the user came from and sends the paste shortcut.
 * Returns false when it could not paste. The item is still on the clipboard, so the user can paste by hand.
 * macOS needs the Accessibility permission for this.
 */
export async function pasteIntoPreviousApp(): Promise<boolean> {
  if (process.platform === 'darwin') {
    if (!systemPreferences.isTrustedAccessibilityClient(true)) return false
    app.hide()
    await sleep(180)
    return run('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down'])
  }
  if (process.platform === 'win32') {
    await sleep(150)
    return run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("^v")'
    ])
  }
  return false
}
