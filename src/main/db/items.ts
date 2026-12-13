import type { Counts, Insights, Item, ItemType, ListQuery, SortKey } from '@shared/types'
import type { Db } from './index'

interface Row {
  id: number
  type: ItemType
  content_text: string | null
  content_path: string | null
  thumb_path: string | null
  content_hash: string
  source_app: string | null
  created_at: number
  updated_at: number
  use_count: number
  pinned: number
  size_bytes: number | null
  tag_names: string | null
  collection_ids: string | null
}

export interface NewItem {
  type: ItemType
  contentText: string | null
  contentPath: string | null
  thumbPath: string | null
  contentHash: string
  sourceApp: string | null
  sizeBytes: number | null
}

const SELECT = `SELECT items.*,
  (SELECT group_concat(t.name, char(31)) FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = items.id) AS tag_names,
  (SELECT group_concat(ci.collection_id) FROM collection_items ci WHERE ci.item_id = items.id) AS collection_ids
  FROM items`

const toItem = (r: Row): Item => ({
  id: r.id,
  type: r.type,
  contentText: r.content_text,
  contentPath: r.content_path,
  thumbPath: r.thumb_path,
  contentHash: r.content_hash,
  sourceApp: r.source_app,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  useCount: r.use_count,
  pinned: r.pinned === 1,
  sizeBytes: r.size_bytes,
  tags: r.tag_names ? r.tag_names.split('\u001f') : [],
  collectionIds: r.collection_ids ? r.collection_ids.split(',').map(Number) : []
})

const ORDER: Record<SortKey, string> = {
  recent: 'pinned DESC, updated_at DESC',
  oldest: 'pinned DESC, updated_at ASC',
  app: 'pinned DESC, source_app COLLATE NOCASE ASC, updated_at DESC'
}

/** Turn what the user typed into a safe FTS5 prefix query: every word must match, as a prefix. */
export function buildFtsQuery(search: string): string | null {
  const words = search.match(/[\p{L}\p{N}_]+/gu)
  return words ? words.map((w) => `"${w}"*`).join(' ') : null
}

export function insertItem(db: Db, item: NewItem, now = Date.now()): number {
  const result = db
    .prepare(
      `INSERT INTO items (type, content_text, content_path, thumb_path, content_hash, source_app, created_at, updated_at, size_bytes)
       VALUES (@type, @contentText, @contentPath, @thumbPath, @contentHash, @sourceApp, @now, @now, @sizeBytes)`
    )
    .run({ ...item, now })
  return Number(result.lastInsertRowid)
}

export function findByHash(db: Db, hash: string): Item | undefined {
  const row = db.prepare(`${SELECT} WHERE items.content_hash = ?`).get(hash) as Row | undefined
  return row ? toItem(row) : undefined
}

export function getItem(db: Db, id: number): Item | undefined {
  const row = db.prepare(`${SELECT} WHERE items.id = ?`).get(id) as Row | undefined
  return row ? toItem(row) : undefined
}

/** A repeat copy moves the existing item to the top instead of adding a duplicate. */
export function touchItem(db: Db, id: number, now = Date.now()): void {
  db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now, id)
}

/** Counts how often an item is copied back out. Used by the insights. */
export function markUsed(db: Db, id: number): void {
  db.prepare('UPDATE items SET use_count = use_count + 1 WHERE id = ?').run(id)
}

export function upsertItem(db: Db, item: NewItem, now = Date.now()): { id: number; isNew: boolean } {
  const existing = findByHash(db, item.contentHash)
  if (existing) {
    touchItem(db, existing.id, now)
    return { id: existing.id, isNew: false }
  }
  return { id: insertItem(db, item, now), isNew: true }
}

export function setPinned(db: Db, id: number, pinned: boolean): void {
  db.prepare('UPDATE items SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id)
}

/** The type can be corrected by hand for anything except images. */
export function setType(db: Db, id: number, type: ItemType): void {
  if (type === 'image') return
  db.prepare("UPDATE items SET type = ? WHERE id = ? AND type != 'image'").run(type, id)
}

export function listItems(db: Db, q: ListQuery, limit = 500): Item[] {
  const where: string[] = []
  const params: (string | number)[] = []
  if (q.category !== 'all') {
    where.push('items.type = ?')
    params.push(q.category)
  }
  if (q.collectionId !== null) {
    where.push('items.id IN (SELECT item_id FROM collection_items WHERE collection_id = ?)')
    params.push(q.collectionId)
  }
  if (q.tag) {
    where.push('items.id IN (SELECT it.item_id FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE t.name = ?)')
    params.push(q.tag)
  }
  const fts = buildFtsQuery(q.search)
  if (fts) {
    where.push('items.id IN (SELECT rowid FROM items_fts WHERE items_fts MATCH ?)')
    params.push(fts)
  }
  const sql = `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${ORDER[q.sort]} LIMIT ${limit}`
  return (db.prepare(sql).all(...params) as Row[]).map(toItem)
}

export function countItems(db: Db): Counts {
  const counts: Counts = { all: 0, text: 0, link: 0, code: 0, image: 0, file: 0 }
  const rows = db.prepare('SELECT type, COUNT(*) AS n FROM items GROUP BY type').all() as { type: ItemType; n: number }[]
  for (const { type, n } of rows) {
    counts[type] = n
    counts.all += n
  }
  return counts
}

/** Deletes rows and returns their file paths so the caller can remove the files too. */
export function deleteItems(db: Db, ids: number[]): (string | null)[] {
  if (ids.length === 0) return []
  const marks = ids.map(() => '?').join(',')
  return db.transaction(() => {
    const rows = db.prepare(`SELECT content_path, thumb_path FROM items WHERE id IN (${marks})`).all(...ids) as {
      content_path: string | null
      thumb_path: string | null
    }[]
    db.prepare(`DELETE FROM items WHERE id IN (${marks})`).run(...ids)
    return rows.flatMap((r) => [r.content_path, r.thumb_path])
  })()
}

/** Pinned items are never removed by cleanup. */
export function deleteOlderThan(db: Db, cutoff: number): { count: number; files: (string | null)[] } {
  const ids = (db.prepare('SELECT id FROM items WHERE updated_at < ? AND pinned = 0').all(cutoff) as { id: number }[]).map(
    (r) => r.id
  )
  return { count: ids.length, files: deleteItems(db, ids) }
}

export function getInsights(db: Db): Insights {
  const pick = (where: string, order: string): Item[] =>
    (db.prepare(`${SELECT} WHERE ${where} ORDER BY ${order} LIMIT 5`).all() as Row[]).map(toItem)
  const never = db.prepare('SELECT COUNT(*) AS n FROM items WHERE use_count = 0').get() as { n: number }
  return {
    mostUsed: pick('items.use_count > 0', 'items.use_count DESC, items.updated_at DESC'),
    neverUsedCount: never.n,
    oldestNeverUsed: pick('items.use_count = 0 AND items.pinned = 0', 'items.updated_at ASC')
  }
}

export function itemTotals(db: Db): { items: number } {
  return { items: (db.prepare('SELECT COUNT(*) AS n FROM items').get() as { n: number }).n }
}
