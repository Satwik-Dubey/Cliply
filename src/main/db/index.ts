import Database from 'better-sqlite3-multiple-ciphers'

export type Db = Database.Database

/** Each entry is one migration. Append new ones, never edit old ones. */
const MIGRATIONS: string[] = [
  `CREATE TABLE items (
    id INTEGER PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('text','link','code','image','file')),
    content_text TEXT, content_path TEXT, thumb_path TEXT,
    content_hash TEXT NOT NULL UNIQUE,
    source_app TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    use_count INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    size_bytes INTEGER
  );
  CREATE INDEX idx_items_type ON items (type);
  CREATE INDEX idx_items_updated ON items (updated_at);`,

  `CREATE VIRTUAL TABLE items_fts USING fts5(content_text, source_app, content='items', content_rowid='id');
  CREATE TRIGGER items_ai AFTER INSERT ON items BEGIN
    INSERT INTO items_fts(rowid, content_text, source_app) VALUES (new.id, new.content_text, new.source_app);
  END;
  CREATE TRIGGER items_ad AFTER DELETE ON items BEGIN
    INSERT INTO items_fts(items_fts, rowid, content_text, source_app) VALUES ('delete', old.id, old.content_text, old.source_app);
  END;
  CREATE TRIGGER items_au AFTER UPDATE OF content_text, source_app ON items BEGIN
    INSERT INTO items_fts(items_fts, rowid, content_text, source_app) VALUES ('delete', old.id, old.content_text, old.source_app);
    INSERT INTO items_fts(rowid, content_text, source_app) VALUES (new.id, new.content_text, new.source_app);
  END;
  INSERT INTO items_fts(items_fts) VALUES ('rebuild');`,

  `CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
  CREATE TABLE item_tags (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, tag_id)
  );
  CREATE TABLE collections (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
  CREATE TABLE collection_items (
    collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, item_id)
  );
  CREATE INDEX idx_item_tags_tag ON item_tags (tag_id);
  CREATE INDEX idx_collection_items_item ON collection_items (item_id);`,

  `CREATE TABLE password_entries (
    id INTEGER PRIMARY KEY,
    parent_id INTEGER REFERENCES password_entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    website TEXT NOT NULL DEFAULT '',
    username TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );`,

  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`
]

export function migrate(db: Db): void {
  const current = db.pragma('user_version', { simple: true }) as number
  for (let version = current; version < MIGRATIONS.length; version++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[version])
      db.pragma(`user_version = ${version + 1}`)
    })()
  }
}

/** With a key, the whole file is encrypted (SQLCipher format). A wrong key throws on the first read. */
export function openDatabase(file: string, key?: Buffer): Db {
  const db = new Database(file)
  try {
    if (key) {
      db.pragma("cipher='sqlcipher'")
      db.pragma(`hexkey='${key.toString('hex')}'`)
    }
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    migrate(db)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
