import { clipboard, type NativeImage } from 'electron'
import { sha256 } from './hash'

export type Captured =
  | { kind: 'text' | 'file'; text: string; hash: string }
  | { kind: 'image'; image: NativeImage; hash: string }

const MAX_TEXT_LENGTH = 1_000_000

/** Same hash for the same picture, whether it came from the clipboard or a screenshot file. */
export function imageHash(image: NativeImage): string {
  const { width, height } = image.getSize()
  return sha256(Buffer.concat([image.toBitmap(), Buffer.from(`${width}x${height}`)]))
}

/** The file you copied in Finder (macOS) or Explorer (Windows). */
function readCopiedFilePath(): string | null {
  try {
    if (process.platform === 'darwin') {
      const url = clipboard.read('public.file-url')
      return url.startsWith('file://') ? decodeURIComponent(new URL(url).pathname) : null
    }
    if (process.platform === 'win32') {
      const raw = clipboard.readBuffer('FileNameW')
      const path = raw.toString('utf16le').replace(/\0+$/, '')
      return path || null
    }
  } catch {
    return null
  }
  return null
}

/**
 * Electron has no clipboard change event, so we poll.
 * Priority: copied file, then text, then image. Images are only read when there is no text,
 * because hashing a retina screenshot every tick is the expensive part.
 */
export class ClipboardWatcher {
  private timer: NodeJS.Timeout | null = null
  private lastHash = ''

  constructor(
    private readonly onCapture: (captured: Captured) => void | Promise<void>,
    private readonly intervalMs = 600
  ) {}

  start(): void {
    if (this.timer) return
    this.syncToCurrent()
    this.timer = setInterval(() => void this.tick(), this.intervalMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Call after the app writes to the clipboard itself, so its own copy is not captured again. */
  syncToCurrent(): void {
    this.lastHash = this.read()?.hash ?? ''
  }

  private read(): Captured | null {
    const filePath = readCopiedFilePath()
    if (filePath) return { kind: 'file', text: filePath, hash: sha256(filePath) }

    const text = clipboard.readText()
    if (text.trim() && text.length <= MAX_TEXT_LENGTH) return { kind: 'text', text, hash: sha256(text) }

    const image = clipboard.readImage()
    if (!image.isEmpty()) return { kind: 'image', image, hash: imageHash(image) }
    return null
  }

  private async tick(): Promise<void> {
    const captured = this.read()
    if (!captured || captured.hash === this.lastHash) return
    this.lastHash = captured.hash
    try {
      await this.onCapture(captured)
    } catch (error) {
      console.error('Failed to save clipboard item', error)
    }
  }
}
