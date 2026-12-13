import type { Collection, Result, TagInfo } from '@shared/types'
import type { Db } from './index'

export const RESERVED_COLLECTION = 'passwords'

export function normalizeTag(name: string): string {
  return name.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 32)
}

export function listTags(db: Db): TagInfo[] {
  return db
    .prepare(
      `SELECT t.name AS name, COUNT(it.item_id) AS count FROM tags t JOIN item_tags it ON it.tag_id = t.id
       GROUP BY t.id ORDER BY count DESC, t.name COLLATE NOCASE`
    )
    .all() as TagInfo[]
}

export function addTag(db: Db, itemId: number, rawName: string): void {
  const name = normalizeTag(rawName)
  if (!name) return
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)').run(name)
    const tag = db.prepare('SELECT id FROM tags WHERE name = ?').get(name) as { id: number }
    db.prepare('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)').run(itemId, tag.id)
  })()
}

export function removeTag(db: Db, itemId: number, rawName: string): void {
  db.transaction(() => {
    db.prepare('DELETE FROM item_tags WHERE item_id = ? AND tag_id IN (SELECT id FROM tags WHERE name = ?)').run(
      itemId,
      normalizeTag(rawName)
    )
    db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM item_tags)').run()
  })()
}

export function listCollections(db: Db): Collection[] {
  return db
    .prepare(
      `SELECT c.id AS id, c.name AS name, COUNT(ci.item_id) AS count FROM collections c
       LEFT JOIN collection_items ci ON ci.collection_id = c.id GROUP BY c.id ORDER BY c.name COLLATE NOCASE`
    )
    .all() as Collection[]
}

function validateCollectionName(db: Db, raw: string, exceptId?: number): Result<string> {
  const name = raw.replace(/\s+/g, ' ').trim()
  if (!name) return { ok: false, error: 'Enter a name.' }
  if (name.length > 40) return { ok: false, error: 'Use 40 characters or fewer.' }
  if (name.toLowerCase() === RESERVED_COLLECTION) return { ok: false, error: 'Passwords is a built-in collection.' }
  const clash = db.prepare('SELECT id FROM collections WHERE name = ?').get(name) as { id: number } | undefined
  if (clash && clash.id !== exceptId) return { ok: false, error: 'A collection with that name already exists.' }
  return { ok: true, value: name }
}

export function createCollection(db: Db, raw: string): Result<number> {
  const name = validateCollectionName(db, raw)
  if (!name.ok) return name
  return { ok: true, value: Number(db.prepare('INSERT INTO collections (name) VALUES (?)').run(name.value).lastInsertRowid) }
}

export function renameCollection(db: Db, id: number, raw: string): Result<null> {
  const name = validateCollectionName(db, raw, id)
  if (!name.ok) return name
  db.prepare('UPDATE collections SET name = ? WHERE id = ?').run(name.value, id)
  return { ok: true, value: null }
}

/** Deleting a collection never deletes the items in it. */
export function deleteCollection(db: Db, id: number): void {
  db.prepare('DELETE FROM collections WHERE id = ?').run(id)
}

export function setMembership(db: Db, itemIds: number[], collectionId: number, member: boolean): void {
  const sql = member
    ? 'INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)'
    : 'DELETE FROM collection_items WHERE collection_id = ? AND item_id = ?'
  const stmt = db.prepare(sql)
  db.transaction(() => itemIds.forEach((id) => stmt.run(collectionId, id)))()
}
