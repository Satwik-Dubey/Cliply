import { ingest } from '../capture'
import { defaultScreenshotDir, ScreenshotWatcher } from '../clipboard/screenshots'
import { ClipboardWatcher, type Captured } from '../clipboard/watcher'
import { getSettings } from '../db/settings'
import type { AppPaths } from '../paths'
import type { Session } from '../session'

export type CaptureEvent = 'items' | 'paused'

/** Runs the clipboard watcher and the screenshot-folder watcher while the app is unlocked. */
export class CaptureService {
  private clipboard: ClipboardWatcher | null = null
  private screenshots: ScreenshotWatcher | null = null
  private paused = false

  constructor(
    private readonly session: Session,
    private readonly paths: AppPaths,
    private readonly notify: (event: CaptureEvent) => void
  ) {}

  isPaused(): boolean {
    return this.paused
  }

  start(): void {
    if (this.clipboard) return
    this.clipboard = new ClipboardWatcher((c) => this.handle(c))
    this.clipboard.start()
    this.startScreenshots()
  }

  async stop(): Promise<void> {
    this.clipboard?.stop()
    this.clipboard = null
    await this.stopScreenshots()
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused) this.clipboard?.syncToCurrent()
    this.notify('paused')
  }

  /** Skip whatever is on the clipboard now, for example after copying a saved password. */
  syncClipboard(): void {
    this.clipboard?.syncToCurrent()
  }

  async restartScreenshots(): Promise<void> {
    await this.stopScreenshots()
    if (this.clipboard) this.startScreenshots()
  }

  private startScreenshots(): void {
    const dir = getSettings(this.session.getDb()).screenshotDir || defaultScreenshotDir()
    this.screenshots = new ScreenshotWatcher(dir, (c) => this.handle(c))
    this.screenshots.start()
  }

  private async stopScreenshots(): Promise<void> {
    await this.screenshots?.stop()
    this.screenshots = null
  }

  private async handle(captured: Captured): Promise<void> {
    if (this.paused) return
    try {
      await ingest(captured, { db: this.session.getDb(), dek: this.session.getDek(), paths: this.paths })
      this.notify('items')
    } catch (error) {
      if ((error as Error).message !== 'LOCKED') console.error('Failed to save item', error)
    }
  }
}
