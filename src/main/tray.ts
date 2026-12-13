import { join } from 'node:path'
import { app, Menu, nativeImage, Tray } from 'electron'
import type { AuthStatus } from '@shared/types'
import { SHORTCUTS } from './shortcuts'

export interface TrayActions {
  open: () => void
  quick: () => void
  togglePause: () => void
  lock: () => void
  quit: () => void
  state: () => { paused: boolean; status: AuthStatus }
}

const label = (accelerator: string): string =>
  accelerator.replace('CommandOrControl', process.platform === 'darwin' ? 'Cmd' : 'Ctrl')

export class TrayController {
  private readonly tray: Tray

  constructor(private readonly actions: TrayActions) {
    const mac = process.platform === 'darwin'
    const icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources', mac ? 'trayTemplate.png' : 'tray.png'))
    if (mac) icon.setTemplateImage(true)
    this.tray = new Tray(icon)
    this.tray.setToolTip('Cliply')
    this.tray.on('click', () => actions.open())
    this.refresh()
  }

  /** Rebuilds the menu so the labels match the current state. */
  refresh(): void {
    const { paused, status } = this.actions.state()
    const unlocked = status === 'unlocked'
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Cliply', accelerator: label(SHORTCUTS.openApp), registerAccelerator: false, click: this.actions.open },
        { label: 'Quick paste', accelerator: label(SHORTCUTS.quickPaste), registerAccelerator: false, enabled: unlocked, click: this.actions.quick },
        { type: 'separator' },
        { label: paused ? 'Resume capture' : 'Pause capture', enabled: unlocked, click: this.actions.togglePause },
        { label: 'Lock', enabled: unlocked, click: this.actions.lock },
        { type: 'separator' },
        { label: 'Quit Cliply', click: this.actions.quit }
      ])
    )
  }
}
