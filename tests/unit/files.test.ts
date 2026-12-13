import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { decryptBytes, encryptBytes, readDecrypted, writeEncrypted, writeFileAtomic } from '../../src/main/crypto/files'
import { isScreenshotFile } from '../../src/main/clipboard/screenshot-names'
import { buildFtsQuery } from '../../src/main/db/items'

describe('file encryption', () => {
  const dek = randomBytes(32)

  it('round-trips and does not leak the plaintext', () => {
    const plain = Buffer.from('a screenshot full of secrets')
    const blob = encryptBytes(dek, plain)
    expect(blob.includes(plain)).toBe(false)
    expect(decryptBytes(dek, blob).equals(plain)).toBe(true)
  })

  it('fails with the wrong key or a changed byte', () => {
    const blob = encryptBytes(dek, Buffer.from('hello'))
    expect(() => decryptBytes(randomBytes(32), blob)).toThrow()
    blob[blob.length - 1] ^= 1
    expect(() => decryptBytes(dek, blob)).toThrow()
  })

  it('writes and reads files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cliply-files-'))
    const file = join(dir, 'a.bin')
    writeEncrypted(file, dek, Buffer.from('xyz'))
    expect(readFileSync(file).includes(Buffer.from('xyz'))).toBe(false)
    expect(readDecrypted(file, dek).toString()).toBe('xyz')
    writeFileAtomic(join(dir, 'k.json'), '{}')
    expect(readFileSync(join(dir, 'k.json'), 'utf8')).toBe('{}')
  })
})

describe('screenshot file names', () => {
  it('imports macOS screenshots only', () => {
    expect(isScreenshotFile('/Users/a/Desktop/Screenshot 2026-12-12 at 10.31.22.png', 'darwin')).toBe(true)
    expect(isScreenshotFile('/Users/a/Desktop/Screen Shot 2020-01-01.png', 'darwin')).toBe(true)
    expect(isScreenshotFile('/Users/a/Desktop/holiday.png', 'darwin')).toBe(false)
    expect(isScreenshotFile('/Users/a/Desktop/.Screenshot.png', 'darwin')).toBe(false)
    expect(isScreenshotFile('/Users/a/Desktop/Screenshot.pdf', 'darwin')).toBe(false)
  })
  it('imports any image on other systems', () => {
    expect(isScreenshotFile('C:\\Users\\a\\Pictures\\Screenshots\\Screenshot (1).png', 'win32')).toBe(true)
    expect(isScreenshotFile('C:\\Users\\a\\Pictures\\Screenshots\\notes.txt', 'win32')).toBe(false)
  })
})

describe('buildFtsQuery', () => {
  it('turns words into prefix matches and drops punctuation', () => {
    expect(buildFtsQuery('dock build')).toBe('"dock"* "build"*')
    expect(buildFtsQuery('  error: "x" OR y*')).toBe('"error"* "x"* "OR"* "y"*')
    expect(buildFtsQuery('snake_case')).toBe('"snake_case"*')
  })
  it('returns null when there is nothing to search for', () => {
    expect(buildFtsQuery('')).toBeNull()
    expect(buildFtsQuery(' !? ')).toBeNull()
  })
})
