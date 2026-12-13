import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../../src/main/db'
import {
  countItems,
  deleteItems,
  deleteOlderThan,
  getInsights,
  getItem,
  listItems,
  markUsed,
  setPinned,
  setType,
  upsertItem
} from '../../src/main/db/items'
import { addTag, createCollection, setMembership } from '../../src/main/db/organize'
import { make, memoryDb } from './helpers'

const ALL = { category: 'all', sort: 'recent', collectionId: null, tag: null, search: '' } as const
let db: Db
beforeEach(() => {
  db = memoryDb()
})

describe('deduplication', () => {
  it('stores the same content once and moves it to the top', () => {
    const first = upsertItem(db, make('alpha', 'h1'), 1000)
    upsertItem(db, make('beta', 'h2'), 2000)
    const again = upsertItem(db, make('alpha', 'h1'), 3000)
    expect(first.isNew).toBe(true)
    expect(again).toEqual({ id: first.id, isNew: false })
    expect(listItems(db, ALL).map((i) => i.contentText)).toEqual(['alpha', 'beta'])
  })
})

describe('listing', () => {
  beforeEach(() => {
    upsertItem(db, make('one', 'a', 'text', 'Chrome'), 1000)
    upsertItem(db, make('https://x.com', 'b', 'link', 'Arc'), 2000)
    upsertItem(db, make('two', 'c', 'text', 'Notes'), 3000)
  })

  it('filters by category and sorts three ways', () => {
    expect(listItems(db, { ...ALL, category: 'text' })).toHaveLength(2)
    const names = (sort: 'recent' | 'oldest' | 'app') => listItems(db, { ...ALL, sort }).map((i) => i.contentText)
    expect(names('recent')).toEqual(['two', 'https://x.com', 'one'])
    expect(names('oldest')).toEqual(['one', 'https://x.com', 'two'])
    expect(names('app')).toEqual(['https://x.com', 'one', 'two'])
  })

  it('counts per type and in total', () => {
    expect(countItems(db)).toEqual({ all: 3, text: 2, link: 1, code: 0, image: 0, file: 0 })
  })

  it('pinned items stay on top', () => {
    setPinned(db, listItems(db, { ...ALL, sort: 'oldest' })[0].id, true)
    expect(listItems(db, ALL)[0].contentText).toBe('one')
    expect(listItems(db, ALL)[0].pinned).toBe(true)
  })

  it('corrects a type by hand, except for images', () => {
    const { id } = upsertItem(db, make('ls -la', 'z'), 4000)
    setType(db, id, 'code')
    expect(getItem(db, id)?.type).toBe('code')
    const img = upsertItem(db, { ...make('', 'img', 'image'), contentText: null }, 5000)
    setType(db, img.id, 'text')
    expect(getItem(db, img.id)?.type).toBe('image')
  })
})

describe('search', () => {
  beforeEach(() => {
    upsertItem(db, make('docker build failed with exit code 1', 'a', 'text', 'Terminal'), 1000)
    upsertItem(db, make('grocery list: eggs, milk', 'b', 'text', 'Notes'), 2000)
    upsertItem(db, make('const dockerfile = "FROM node"', 'c', 'code', 'VS Code'), 3000)
  })

  it('matches word prefixes in the text', () => {
    expect(listItems(db, { ...ALL, search: 'dock' }).map((i) => i.contentHash).sort()).toEqual(['a', 'c'])
    expect(listItems(db, { ...ALL, search: 'docker build' }).map((i) => i.contentHash)).toEqual(['a'])
  })

  it('matches the source app', () => {
    expect(listItems(db, { ...ALL, search: 'notes' }).map((i) => i.contentHash)).toEqual(['b'])
  })

  it('combines search with a category and never breaks on odd input', () => {
    expect(listItems(db, { ...ALL, category: 'code', search: 'dock' })).toHaveLength(1)
    expect(() => listItems(db, { ...ALL, search: '"( OR NOT *' })).not.toThrow()
  })

  it('stays correct after an item is deleted', () => {
    const [hit] = listItems(db, { ...ALL, search: 'grocery' })
    deleteItems(db, [hit.id])
    expect(listItems(db, { ...ALL, search: 'grocery' })).toHaveLength(0)
  })
})

describe('tags and collections on items', () => {
  it('filters by tag and collection, and lists them on each item', () => {
    const a = upsertItem(db, make('one', 'a'), 1000).id
    const b = upsertItem(db, make('two', 'b'), 2000).id
    addTag(db, a, '#debug')
    addTag(db, a, 'Docker')
    const created = createCollection(db, 'Thesis')
    if (!created.ok) throw new Error(created.error)
    setMembership(db, [b], created.value, true)

    expect(listItems(db, { ...ALL, tag: 'debug' }).map((i) => i.id)).toEqual([a])
    expect(listItems(db, { ...ALL, collectionId: created.value }).map((i) => i.id)).toEqual([b])
    expect(getItem(db, a)?.tags.sort()).toEqual(['Docker', 'debug'])
    expect(getItem(db, b)?.collectionIds).toEqual([created.value])
  })
})

describe('deleting and cleanup', () => {
  it('returns file paths for removed items and leaves others alone', () => {
    const withFiles = upsertItem(db, { ...make('', 'img', 'image'), contentPath: '/x/a.bin', thumbPath: '/x/t.bin' }, 1000)
    const keep = upsertItem(db, make('keep', 'k'), 2000)
    expect(deleteItems(db, [withFiles.id])).toEqual(['/x/a.bin', '/x/t.bin'])
    expect(getItem(db, keep.id)).toBeDefined()
    expect(deleteItems(db, [])).toEqual([])
  })

  it('removes old items but never pinned ones', () => {
    const old = upsertItem(db, make('old', 'o'), 1000).id
    const oldPinned = upsertItem(db, make('old pinned', 'p'), 1000).id
    upsertItem(db, make('new', 'n'), 9000)
    setPinned(db, oldPinned, true)
    const { count } = deleteOlderThan(db, 5000)
    expect(count).toBe(1)
    expect(getItem(db, old)).toBeUndefined()
    expect(getItem(db, oldPinned)).toBeDefined()
  })
})

describe('usage insights', () => {
  it('counts copy-backs without changing the order, and reports unused items', () => {
    const a = upsertItem(db, make('a', 'a'), 1000).id
    upsertItem(db, make('b', 'b'), 2000)
    markUsed(db, a)
    markUsed(db, a)
    expect(getItem(db, a)?.useCount).toBe(2)
    expect(getItem(db, a)?.updatedAt).toBe(1000)
    const insights = getInsights(db)
    expect(insights.mostUsed.map((i) => i.id)).toEqual([a])
    expect(insights.neverUsedCount).toBe(1)
    expect(insights.oldestNeverUsed.map((i) => i.contentText)).toEqual(['b'])
  })
})
