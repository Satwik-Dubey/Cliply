import { basename } from 'node:path'

/** On macOS only files named like "Screenshot 2026-12-12 at 10.31.22.png" are imported. */
export function isScreenshotFile(file: string, platform: string = process.platform): boolean {
  const name = basename(file)
  if (!/\.(png|jpe?g)$/i.test(name) || name.startsWith('.')) return false
  return platform === 'darwin' ? /^(Screenshot|Screen Shot)/.test(name) : true
}
