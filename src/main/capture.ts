import { join } from 'node:path'
import { classifyText } from './clipboard/classify'
import type { Captured } from './clipboard/watcher'
import { writeEncrypted } from './crypto/files'
import type { Db } from './db'
import { findByHash, touchItem, upsertItem } from './db/items'
import type { AppPaths } from './paths'

export interface IngestContext {
  db: Db
  dek: Buffer
  paths: AppPaths
}

/** The app in front when you copied. Window titles need extra permission, so only the app name is stored. */
async function frontmostApp(): Promise<string | null> {
  try {
    const { default: activeWindow } = await import('active-win')
    const win = await activeWindow({ accessibilityPermission: false, screenRecordingPermission: false })
    return win?.owner.name ?? null
  } catch {
    return null
  }
}

/** Turns one capture into a stored item. Returns true when a new item was added. */
export async function ingest(captured: Captured, { db, dek, paths }: IngestContext): Promise<boolean> {
  const existing = findByHash(db, captured.hash)
  if (existing) {
    touchItem(db, existing.id)
    return false
  }

  const sourceApp = await frontmostApp()

  if (captured.kind === 'image') {
    const png = captured.image.toPNG()
    const name = `${captured.hash.slice(0, 32)}.bin`
    const contentPath = join(paths.imagesDir, name)
    const thumbPath = join(paths.thumbsDir, name)
    const { width } = captured.image.getSize()
    writeEncrypted(contentPath, dek, png)
    writeEncrypted(thumbPath, dek, captured.image.resize({ width: Math.min(width, 320), quality: 'good' }).toPNG())
    return upsertItem(db, {
      type: 'image',
      contentText: null,
      contentPath,
      thumbPath,
      contentHash: captured.hash,
      sourceApp,
      sizeBytes: png.length
    }).isNew
  }

  return upsertItem(db, {
    type: captured.kind === 'file' ? 'file' : classifyText(captured.text),
    contentText: captured.text,
    contentPath: null,
    thumbPath: null,
    contentHash: captured.hash,
    sourceApp,
    sizeBytes: Buffer.byteLength(captured.text)
  }).isNew
}
