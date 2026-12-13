import AdmZip from 'adm-zip'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseKeyFile } from '../crypto/keys'
import type { Db } from '../db'
import type { AppPaths } from '../paths'

/** Only these names may be extracted. This blocks path tricks such as "../../x". */
export const SAFE_ENTRY = /^(?:cliply\.db|keys\.json|(?:images|thumbs)\/[A-Za-z0-9._-]+)$/

/** A backup is already encrypted: the database and image files are stored exactly as they are on disk. */
export function createBackup(paths: AppPaths, destFile: string, db?: Db): number {
  db?.pragma('wal_checkpoint(TRUNCATE)')
  const zip = new AdmZip()
  zip.addFile('keys.json', readFileSync(paths.keysFile))
  zip.addFile('cliply.db', readFileSync(paths.dbFile))
  let count = 2
  for (const [dir, name] of [[paths.imagesDir, 'images'], [paths.thumbsDir, 'thumbs']] as const) {
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir)) {
      zip.addFile(`${name}/${file}`, readFileSync(join(dir, file)))
      count += 1
    }
  }
  zip.writeZip(destFile)
  return count
}

/**
 * Replaces the current data with a backup. The old data is moved aside, never deleted.
 * The app must be locked first, and should restart afterwards.
 */
export function restoreBackup(srcFile: string, paths: AppPaths): string {
  const entries = new AdmZip(srcFile).getEntries().filter((e) => !e.isDirectory)
  if (entries.some((e) => !SAFE_ENTRY.test(e.entryName))) throw new Error('Not a valid Cliply backup')
  const byName = new Map(entries.map((e) => [e.entryName, e]))
  const keys = byName.get('keys.json')
  if (!keys || !byName.has('cliply.db')) throw new Error('Not a valid Cliply backup')
  parseKeyFile(keys.getData().toString('utf8'))

  const staging = join(paths.root, '.restore-staging')
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(join(staging, 'images'), { recursive: true })
  mkdirSync(join(staging, 'thumbs'), { recursive: true })
  for (const [name, entry] of byName) writeFileSync(join(staging, name), entry.getData())

  const previous = join(paths.root, `before-restore-${Date.now()}`)
  mkdirSync(previous, { recursive: true })
  for (const name of ['cliply.db', 'cliply.db-wal', 'cliply.db-shm', 'keys.json', 'images', 'thumbs']) {
    if (existsSync(join(paths.root, name))) renameSync(join(paths.root, name), join(previous, name))
  }
  for (const name of ['cliply.db', 'keys.json', 'images', 'thumbs']) renameSync(join(staging, name), join(paths.root, name))
  rmSync(staging, { recursive: true, force: true })
  return previous
}
