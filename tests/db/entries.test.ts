import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../../src/main/db'
import { createEntry, deleteEntry, getEntryField, listEntries, updateEntry } from '../../src/main/db/entries'
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '../../src/main/db/settings'
import { memoryDb } from './helpers'

let db: Db
beforeEach(() => {
  db = memoryDb()
})

describe('password entries', () => {
  it('builds an entry with nested sections and reads fields back', () => {
    const bank = createEntry(db, null, 'HDFC Bank')
    if (!bank.ok) throw new Error(bank.error)
    const net = createEntry(db, bank.value, 'Net banking')
    if (!net.ok) throw new Error(net.error)
    updateEntry(db, net.value, { username: 'user12345', password: 's3cret', website: 'netbanking.hdfcbank.com' })

    const rows = listEntries(db)
    expect(rows.map((r) => [r.name, r.parentId])).toEqual([['HDFC Bank', null], ['Net banking', bank.value]])
    expect(getEntryField(db, net.value, 'password')).toBe('s3cret')
    expect(getEntryField(db, net.value, 'username')).toBe('user12345')
  })

  it('allows two levels only and rejects blank names', () => {
    const bank = createEntry(db, null, 'Bank')
    if (!bank.ok) throw new Error(bank.error)
    const sec = createEntry(db, bank.value, 'Card')
    if (!sec.ok) throw new Error(sec.error)
    expect(createEntry(db, sec.value, 'Too deep').ok).toBe(false)
    expect(createEntry(db, null, '   ').ok).toBe(false)
    expect(createEntry(db, 9999, 'Orphan').ok).toBe(false)
  })

  it('deleting an entry deletes its sections', () => {
    const bank = createEntry(db, null, 'Bank')
    if (!bank.ok) throw new Error(bank.error)
    createEntry(db, bank.value, 'Card')
    deleteEntry(db, bank.value)
    expect(listEntries(db)).toEqual([])
  })

  it('ignores unknown fields in an update', () => {
    const e = createEntry(db, null, 'Gmail')
    if (!e.ok) throw new Error(e.error)
    updateEntry(db, e.value, { name: 'Mail', parent_id: 5, id: 99 } as never)
    expect(listEntries(db)[0]).toMatchObject({ id: e.value, name: 'Mail', parentId: null })
  })
})

describe('settings', () => {
  it('returns defaults, stores changes and clamps bad values', () => {
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS)
    expect(updateSettings(db, { retentionDays: 90, autoLockMinutes: 5 })).toMatchObject({ retentionDays: 90, autoLockMinutes: 5 })
    expect(updateSettings(db, { retentionDays: -4, storageWarnGb: 99999 })).toMatchObject({ retentionDays: 0, storageWarnGb: 1000 })
    expect(updateSettings(db, { screenshotDir: '/tmp/shots' }).screenshotDir).toBe('/tmp/shots')
  })
})
