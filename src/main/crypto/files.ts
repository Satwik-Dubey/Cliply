import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const fileKey = (dek: Buffer): Buffer => Buffer.from(hkdfSync('sha256', dek, Buffer.alloc(0), 'cliply-files-v1', 32))

/** Layout: 12-byte IV, 16-byte GCM tag, then the ciphertext. */
export function encryptBytes(dek: Buffer, plain: Buffer): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', fileKey(dek), iv)
  const data = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data])
}

export function decryptBytes(dek: Buffer, blob: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', fileKey(dek), blob.subarray(0, 12))
  decipher.setAuthTag(blob.subarray(12, 28))
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()])
}

export function writeEncrypted(file: string, dek: Buffer, plain: Buffer): void {
  writeFileSync(file, encryptBytes(dek, plain))
}

export function readDecrypted(file: string, dek: Buffer): Buffer {
  return decryptBytes(dek, readFileSync(file))
}

/** Write to a temp file first so a crash never leaves a half-written file. */
export function writeFileAtomic(file: string, data: string | Buffer): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  writeFileSync(temp, data)
  renameSync(temp, file)
}

export function removeFiles(files: (string | null)[]): void {
  for (const file of files) if (file) rmSync(file, { force: true })
}
