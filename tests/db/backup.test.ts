import AdmZip from 'adm-zip'
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { writeEncrypted, readDecrypted } from '../../src/main/crypto/files'
import { listItems, upsertItem } from '../../src/main/db/items'
import { createEntry, listEntries } from '../../src/main/db/entries'
import { createBackup, restoreBackup, SAFE_ENTRY } from '../../src/main/services/backup'
import { clearOlderThan, computeStorage } from '../../src/main/services/storage'
import { getSettings } from '../../src/main/db/settings'
import { Session } from '../../src/main/session'
import { FAST_KDF, make, tempPaths } from './helpers'

const ALL = { category: 'all', sort: 'recent', collectionId: null, tag: null, search: '' } as const

describe('backup and restore', () => {
  it('restores items, entries and encrypted images into a fresh install', () => {
    const paths = tempPaths()
    const s = new Session(paths, FAST_KDF)
    s.setup('backup password')
    const file = join(paths.imagesDir, 'abc.bin')
    writeEncrypted(file, s.getDek(), Buffer.from('PNGDATA'))
    upsertItem(s.getDb(), { ...make('', 'img', 'image'), contentText: null, contentPath: file })
    upsertItem(s.getDb(), make('hello backup', 'h'))
    createEntry(s.getDb(), null, 'Gmail')
    const dest = join(mkdtempSync(join(tmpdir(), 'cliply-bk-')), 'x.cliplybackup')
    expect(createBackup(paths, dest, s.getDb())).toBe(3)
    s.lock()

    const fresh = tempPaths()
    writeFileSync(join(fresh.root, 'cliply.db'), 'old data')
    const previous = restoreBackup(dest, fresh)
    expect(readdirSync(previous)).toContain('cliply.db')

    const restored = new Session(fresh, FAST_KDF)
    expect(restored.unlock('backup password')).toBe('ok')
    const items = listItems(restored.getDb(), ALL)
    expect(items.map((i) => i.contentText)).toContain('hello backup')
    expect(listEntries(restored.getDb()).map((e) => e.name)).toEqual(['Gmail'])
    expect(readDecrypted(join(fresh.imagesDir, 'abc.bin'), restored.getDek()).toString()).toBe('PNGDATA')
  })

  it('refuses a backup with unsafe paths or missing parts', () => {
    const paths = tempPaths()
    const dir = mkdtempSync(join(tmpdir(), 'cliply-bad-'))
    const evil = new AdmZip()
    evil.addFile('../../evil.txt', Buffer.from('x'))
    evil.writeZip(join(dir, 'evil.cliplybackup'))
    expect(() => restoreBackup(join(dir, 'evil.cliplybackup'), paths)).toThrow('Not a valid Cliply backup')
    const partial = new AdmZip()
    partial.addFile('cliply.db', Buffer.from('x'))
    partial.writeZip(join(dir, 'partial.cliplybackup'))
    expect(() => restoreBackup(join(dir, 'partial.cliplybackup'), paths)).toThrow('Not a valid Cliply backup')
    expect(existsSync(join(paths.root, '..', 'evil.txt'))).toBe(false)
  })

  it('only allows expected entry names', () => {
    for (const ok of ['cliply.db', 'keys.json', 'images/a1.bin', 'thumbs/a1.bin']) expect(SAFE_ENTRY.test(ok)).toBe(true)
    for (const bad of ['../x', 'images/../x', 'images/a/b', '/etc/passwd', 'images\\x', 'other.txt']) expect(SAFE_ENTRY.test(bad)).toBe(false)
  })
})

describe('storage', () => {
  it('reports sizes and clears old unpinned items with their files', () => {
    const paths = tempPaths()
    const s = new Session(paths, FAST_KDF)
    s.setup('storage password')
    const dek = randomBytes(32)
    const file = join(paths.imagesDir, 'old.bin')
    writeEncrypted(file, dek, Buffer.alloc(2048))
    upsertItem(s.getDb(), { ...make('', 'old', 'image'), contentText: null, contentPath: file }, 1000)
    upsertItem(s.getDb(), make('fresh', 'new'), Date.now())

    const stats = computeStorage(s.getDb(), paths, getSettings(s.getDb()))
    expect(stats.items).toBe(2)
    expect(stats.fileBytes).toBeGreaterThan(2048)
    expect(stats.warnBytes).toBe(5 * 1024 ** 3)

    expect(clearOlderThan(s.getDb(), 30)).toBe(1)
    expect(existsSync(file)).toBe(false)
    expect(clearOlderThan(s.getDb(), 0)).toBe(0)
    expect(listItems(s.getDb(), ALL)).toHaveLength(1)
  })
})
