import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../../src/main/db'
import { upsertItem } from '../../src/main/db/items'
import {
  addTag,
  createCollection,
  deleteCollection,
  listCollections,
  listTags,
  normalizeTag,
  removeTag,
  renameCollection,
  setMembership
} from '../../src/main/db/organize'
import { make, memoryDb } from './helpers'

let db: Db
beforeEach(() => {
  db = memoryDb()
})

describe('tags', () => {
  it('normalizes names and ignores duplicates and blanks', () => {
    expect(normalizeTag('  ##Hello   World ')).toBe('Hello World')
    const id = upsertItem(db, make('x', 'x')).id
    addTag(db, id, 'debug')
    addTag(db, id, 'DEBUG')
    addTag(db, id, '   ')
    expect(listTags(db)).toEqual([{ name: 'debug', count: 1 }])
  })

  it('removes a tag nobody uses any more', () => {
    const a = upsertItem(db, make('a', 'a')).id
    const b = upsertItem(db, make('b', 'b')).id
    addTag(db, a, 'shared')
    addTag(db, b, 'shared')
    removeTag(db, a, 'shared')
    expect(listTags(db)).toEqual([{ name: 'shared', count: 1 }])
    removeTag(db, b, 'shared')
    expect(listTags(db)).toEqual([])
  })
})

describe('collections', () => {
  it('creates, renames and counts', () => {
    const made = createCollection(db, '  Thesis ')
    if (!made.ok) throw new Error(made.error)
    const id = upsertItem(db, make('x', 'x')).id
    setMembership(db, [id], made.value, true)
    setMembership(db, [id], made.value, true)
    expect(listCollections(db)).toEqual([{ id: made.value, name: 'Thesis', count: 1 }])
    expect(renameCollection(db, made.value, 'Dissertation').ok).toBe(true)
    setMembership(db, [id], made.value, false)
    expect(listCollections(db)[0].count).toBe(0)
  })

  it('rejects blank, duplicate, too long and reserved names', () => {
    createCollection(db, 'Work')
    expect(createCollection(db, '  ').ok).toBe(false)
    expect(createCollection(db, 'work').ok).toBe(false)
    expect(createCollection(db, 'x'.repeat(41)).ok).toBe(false)
    expect(createCollection(db, 'Passwords').ok).toBe(false)
  })

  it('deleting a collection keeps its items', () => {
    const made = createCollection(db, 'Temp')
    if (!made.ok) throw new Error(made.error)
    const id = upsertItem(db, make('x', 'x')).id
    setMembership(db, [id], made.value, true)
    deleteCollection(db, made.value)
    expect(listCollections(db)).toEqual([])
    expect(db.prepare('SELECT COUNT(*) AS n FROM items').get()).toEqual({ n: 1 })
  })
})
