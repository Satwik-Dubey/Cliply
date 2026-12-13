import type { EntryField, EntryPatch, PasswordEntry, Result } from '@shared/types'
import type { Db } from './index'

interface Row {
  id: number
  parent_id: number | null
  name: string
  website: string
  username: string
  password: string
  notes: string
  created_at: number
  updated_at: number
}

const toEntry = (r: Row): PasswordEntry => ({
  id: r.id,
  parentId: r.parent_id,
  name: r.name,
  website: r.website,
  username: r.username,
  password: r.password,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

export function listEntries(db: Db): PasswordEntry[] {
  return (db.prepare('SELECT * FROM password_entries ORDER BY name COLLATE NOCASE').all() as Row[]).map(toEntry)
}

/** Two levels only: an entry (HDFC Bank) and its sections (Net banking, Credit card). */
export function createEntry(db: Db, parentId: number | null, rawName: string, now = Date.now()): Result<number> {
  const name = rawName.trim().slice(0, 80)
  if (!name) return { ok: false, error: 'Enter a name.' }
  if (parentId !== null) {
    const parent = db.prepare('SELECT parent_id FROM password_entries WHERE id = ?').get(parentId) as
      | { parent_id: number | null }
      | undefined
    if (!parent) return { ok: false, error: 'That entry no longer exists.' }
    if (parent.parent_id !== null) return { ok: false, error: 'Sections cannot have their own sections.' }
  }
  const result = db
    .prepare('INSERT INTO password_entries (parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(parentId, name, now, now)
  return { ok: true, value: Number(result.lastInsertRowid) }
}

const COLUMNS: Record<keyof EntryPatch, string> = {
  name: 'name',
  website: 'website',
  username: 'username',
  password: 'password',
  notes: 'notes'
}

export function updateEntry(db: Db, id: number, patch: EntryPatch, now = Date.now()): void {
  const keys = (Object.keys(patch) as (keyof EntryPatch)[]).filter((k) => k in COLUMNS && typeof patch[k] === 'string')
  if (keys.length === 0) return
  const sets = keys.map((k) => `${COLUMNS[k]} = @${k}`).join(', ')
  const values = Object.fromEntries(keys.map((k) => [k, k === 'name' ? (patch[k] as string).trim() || 'Untitled' : patch[k]]))
  db.prepare(`UPDATE password_entries SET ${sets}, updated_at = @now WHERE id = @id`).run({ ...values, now, id })
}

/** Deleting an entry also deletes its sections. */
export function deleteEntry(db: Db, id: number): void {
  db.prepare('DELETE FROM password_entries WHERE id = ?').run(id)
}

export function getEntryField(db: Db, id: number, field: EntryField): string | null {
  if (!['website', 'username', 'password', 'notes'].includes(field)) return null
  const row = db.prepare(`SELECT ${field} AS value FROM password_entries WHERE id = ?`).get(id) as { value: string } | undefined
  return row ? row.value : null
}
