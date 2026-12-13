import { app, globalShortcut, powerMonitor, session as electronSession } from 'electron'
import { DEFAULT_KDF } from './crypto/keys'
import { getSettings } from './db/settings'
import { ensureDirs, makePaths } from './paths'
import { registerIpc } from './ipc'
import { CaptureService } from './services/capture-service'
import { clearOlderThan } from './services/storage'
import { Session } from './session'
import { registerShortcuts } from './shortcuts'
import { TrayController } from './tray'
import { Windows } from './windows'

const HOUR = 60 * 60 * 1000

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setName('Cliply')

  app.whenReady().then(() => {
    // The app never needs camera, location or similar, so refuse every permission request.
    electronSession.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

    const paths = ensureDirs(makePaths(app.getPath('userData')))
    console.log('Cliply data folder:', paths.root)
    const windows = new Windows()
    let tray: TrayController | null = null

    const runRetention = (): void => {
      const days = getSettings(store.getDb()).retentionDays
      if (days > 0) clearOlderThan(store.getDb(), days)
    }

    const store: Session = new Session(paths, DEFAULT_KDF, {
      onUnlocked: () => {
        capture.start()
        runRetention()
        windows.broadcast('auth:changed', 'unlocked')
        tray?.refresh()
      },
      onLocking: () => void capture.stop(),
      onLocked: () => {
        windows.quick?.hide()
        windows.broadcast('auth:changed', 'locked')
        tray?.refresh()
      }
    })

    const capture: CaptureService = new CaptureService(store, paths, (event) => {
      if (event === 'items') windows.broadcast('items:changed')
      else {
        windows.broadcast('capture:changed', { paused: capture.isPaused() })
        tray?.refresh()
      }
    })

    registerIpc({ paths, session: store, capture, windows })

    tray = new TrayController({
      open: () => windows.showMain(),
      quick: () => (store.status() === 'unlocked' ? windows.toggleQuick() : windows.showMain()),
      togglePause: () => capture.setPaused(!capture.isPaused()),
      lock: () => store.lock(),
      quit: () => {
        windows.quitting = true
        app.quit()
      },
      state: () => ({ paused: capture.isPaused(), status: store.status() })
    })

    const failed = registerShortcuts({
      openApp: () => windows.showMain(),
      quickPaste: () => (store.status() === 'unlocked' ? windows.toggleQuick() : windows.showMain())
    })
    if (failed.length > 0) console.warn('Shortcuts already used by another app:', failed.join(', '))

    // Lock when the screen locks, and after the chosen idle time.
    powerMonitor.on('lock-screen', () => store.lock())
    setInterval(() => {
      if (store.status() !== 'unlocked') return
      const minutes = getSettings(store.getDb()).autoLockMinutes
      if (minutes > 0 && powerMonitor.getSystemIdleTime() >= minutes * 60) store.lock()
    }, 30_000)
    setInterval(() => {
      if (store.status() === 'unlocked') runRetention()
    }, 6 * HOUR)

    const startHidden = process.argv.includes('--hidden') || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin)
    windows.createMain(!startHidden)

    app.on('activate', () => windows.showMain())
    app.on('second-instance', () => windows.showMain())
    app.on('before-quit', () => {
      windows.quitting = true
    })
    app.on('will-quit', () => {
      globalShortcut.unregisterAll()
      store.lock()
    })
  })

  // Cliply stays in the tray when the last window closes.
  app.on('window-all-closed', () => undefined)
}
