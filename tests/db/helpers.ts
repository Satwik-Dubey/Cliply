import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase, type Db } from '../../src/main/db'
import type { NewItem } from '../../src/main/db/items'
import { ensureDirs, makePaths } from '../../src/main/paths'

export const FAST_KDF = { N: 1024, r: 8, p: 1 }
export const tempPaths = () => ensureDirs(makePaths(mkdtempSync(join(tmpdir(), 'cliply-'))))
export const memoryDb = (): Db => openDatabase(':memory:')

export const make = (text: string, hash: string, type: NewItem['type'] = 'text', app = 'Notes'): NewItem => ({
  type,
  contentText: text,
  contentPath: null,
  thumbPath: null,
  contentHash: hash,
  sourceApp: app,
  sizeBytes: text.length
})
