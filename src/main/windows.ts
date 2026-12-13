import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, screen, shell, type WebPreferences } from 'electron'

const isMac = process.platform === 'darwin'

const webPreferences = (): WebPreferences => ({
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
})

const windowBg = (): string => (nativeTheme.shouldUseDarkColors ? '#111214' : '#F6F4F2')

function load(win: BrowserWindow, hash?: string): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

/** Keeps every window inside the app: no navigation away, and links open in the browser. */
function lockDown(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
}

export class Windows {
  main: BrowserWindow | null = null
  quick: BrowserWindow | null = null
  /** Closing the window hides it, because Cliply keeps running in the tray. Quit sets this. */
  quitting = false

  constructor() {
    nativeTheme.on('updated', () => this.syncBackground())
  }

  syncBackground(): void {
    const bg = windowBg()
    if (this.main && !this.main.isDestroyed()) this.main.setBackgroundColor(bg)
    if (this.quick && !this.quick.isDestroyed()) this.quick.setBackgroundColor(bg)
  }

  createMain(show: boolean): void {
    const win = new BrowserWindow({
      width: 1240,
      height: 780,
      minWidth: 980,
      minHeight: 620,
      show: false,
      backgroundColor: windowBg(),
      title: 'Cliply',
      ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 20, y: 20 } } : {}),
      webPreferences: webPreferences()
    })
    lockDown(win)
    load(win)
    win.once('ready-to-show', () => {
      if (show) win.show()
    })
    win.on('close', (event) => {
      if (!this.quitting) {
        event.preventDefault()
        win.hide()
      }
    })
    win.on('closed', () => {
      this.main = null
    })
    this.main = win
  }

  showMain(): void {
    this.quick?.hide()
    if (!this.main || this.main.isDestroyed()) this.createMain(true)
    const win = this.main as BrowserWindow
    if (isMac) app.show()
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }

  hideAll(): void {
    this.quick?.hide()
    this.main?.hide()
  }

  toggleQuick(): void {
    if (this.quick?.isVisible()) {
      this.quick.hide()
      return
    }
    const win = this.quick ?? this.createQuick()
    if (isMac) app.show()
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const { x, y, width, height } = display.workArea
    const [w] = win.getSize()
    win.setPosition(Math.round(x + (width - w) / 2), Math.round(y + height * 0.2))
    win.show()
    win.focus()
    win.webContents.send('quick:shown')
  }

  private createQuick(): BrowserWindow {
    const win = new BrowserWindow({
      width: 560,
      height: 460,
      show: false,
      frame: false,
      resizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: windowBg(),
      webPreferences: webPreferences()
    })
    win.setAlwaysOnTop(true, 'floating')
    lockDown(win)
    load(win, 'quick')
    win.on('blur', () => win.hide())
    win.on('closed', () => {
      this.quick = null
    })
    this.quick = win
    return win
  }

  broadcast(channel: string, ...args: unknown[]): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, ...args)
    }
  }
}