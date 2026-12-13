import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { watch, type FSWatcher } from 'chokidar'
import { nativeImage } from 'electron'
import { isScreenshotFile } from './screenshot-names'
import { imageHash, type Captured } from './watcher'

const MAX_BYTES = 50 * 1024 * 1024

/** Where the OS saves screenshots: the macOS setting if there is one, otherwise the usual folder. */
export function defaultScreenshotDir(): string {
  if (process.platform === 'darwin') {
    try {
      const out = execFileSync('defaults', ['read', 'com.apple.screencapture', 'location'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim()
      if (out) return out.startsWith('~') ? join(homedir(), out.slice(1)) : out
    } catch {
      /* no custom location set */
    }
    return join(homedir(), 'Desktop')
  }
  return join(homedir(), 'Pictures', 'Screenshots')
}

/** Imports screenshots the OS saves as files. Only files created while Cliply runs are picked up. */
export class ScreenshotWatcher {
  private watcher: FSWatcher | null = null

  constructor(
    private readonly dir: string,
    private readonly onImage: (captured: Captured) => void | Promise<void>
  ) {}

  start(): void {
    if (this.watcher) return
    this.watcher = watch(this.dir, {
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: { stabilityThreshold: 400, pollInterval: 100 }
    })
    this.watcher.on('add', (file) => void this.handle(file))
    this.watcher.on('error', (error) => console.error('Screenshot folder watcher error', error))
  }

  async stop(): Promise<void> {
    await this.watcher?.close()
    this.watcher = null
  }

  private async handle(file: string): Promise<void> {
    try {
      if (!isScreenshotFile(file) || statSync(file).size > MAX_BYTES) return
      const image = nativeImage.createFromBuffer(readFileSync(file))
      if (image.isEmpty()) return
      await this.onImage({ kind: 'image', image, hash: imageHash(image) })
    } catch (error) {
      console.error('Failed to import screenshot', error)
    }
  }
}
