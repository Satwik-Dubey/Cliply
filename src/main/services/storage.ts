import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings, StorageStats } from '@shared/types'
import { deleteOlderThan, itemTotals } from '../db/items'
import { removeFiles } from '../crypto/files'
import type { Db } from '../db'
import type { AppPaths } from '../paths'

const sizeOf = (file: string): number => (existsSync(file) ? statSync(file).size : 0)
const dirSize = (dir: string): number =>
  existsSync(dir) ? readdirSync(dir).reduce((sum, name) => sum + sizeOf(join(dir, name)), 0) : 0

export function computeStorage(db: Db, paths: AppPaths, settings: Settings): StorageStats {
  const dbBytes = sizeOf(paths.dbFile) + sizeOf(`${paths.dbFile}-wal`)
  const fileBytes = dirSize(paths.imagesDir) + dirSize(paths.thumbsDir)
  return {
    items: itemTotals(db).items,
    dbBytes,
    fileBytes,
    totalBytes: dbBytes + fileBytes,
    warnBytes: settings.storageWarnGb * 1024 ** 3
  }
}

const DAY = 24 * 60 * 60 * 1000

/** Removes unpinned items older than the given number of days, including their files. */
export function clearOlderThan(db: Db, days: number, now = Date.now()): number {
  if (days <= 0) return 0
  const { count, files } = deleteOlderThan(db, now - days * DAY)
  removeFiles(files)
  return count
}
