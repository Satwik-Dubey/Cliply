import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'

/**
 * Key design: the database and files are encrypted with one random 256-bit data key.
 * That key is stored twice, each copy encrypted ("wrapped") by a key derived from
 * (a) the app password and (b) the recovery key. Changing the password re-wraps one small
 * value and never re-encrypts the data.
 */
export interface ScryptParams { N: number; r: number; p: number }
export interface Wrapped { salt: string; iv: string; tag: string; data: string }
export interface KeyFile { version: 1; kdf: ScryptParams; password: Wrapped; recovery: Wrapped }
export interface NewVault { keyFile: KeyFile; dek: Buffer; recoveryKey: string }

export const DEFAULT_KDF: ScryptParams = { N: 32768, r: 8, p: 1 }
export const MIN_PASSWORD_LENGTH = 8
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function deriveKek(secret: string, salt: Buffer, kdf: ScryptParams): Buffer {
  return scryptSync(secret.normalize('NFKC'), salt, 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * kdf.N * kdf.r })
}

function wrap(dek: Buffer, secret: string, kdf: ScryptParams): Wrapped {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', deriveKek(secret, salt, kdf), iv)
  const data = Buffer.concat([cipher.update(dek), cipher.final()])
  return {
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  }
}

/** Returns the data key, or null when the secret is wrong (the GCM tag fails). */
function unwrap(wrapped: Wrapped, secret: string, kdf: ScryptParams): Buffer | null {
  try {
    const kek = deriveKek(secret, Buffer.from(wrapped.salt, 'base64'), kdf)
    const decipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(wrapped.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(wrapped.tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(wrapped.data, 'base64')), decipher.final()])
  } catch {
    return null
  }
}

function base32(bytes: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

/** 160 random bits shown as eight groups of four characters. */
export function generateRecoveryKey(): string {
  return (base32(randomBytes(20)).match(/.{4}/g) ?? []).join('-')
}

export function normalizeRecoveryKey(input: string): string {
  return input.toUpperCase().replace(/[^A-Z2-7]/g, '')
}

export function createVault(password: string, kdf: ScryptParams = DEFAULT_KDF): NewVault {
  const dek = randomBytes(32)
  const recoveryKey = generateRecoveryKey()
  const keyFile: KeyFile = {
    version: 1,
    kdf,
    password: wrap(dek, password, kdf),
    recovery: wrap(dek, normalizeRecoveryKey(recoveryKey), kdf)
  }
  return { keyFile, dek, recoveryKey }
}

export const unlockWithPassword = (kf: KeyFile, password: string): Buffer | null =>
  unwrap(kf.password, password, kf.kdf)

export const unlockWithRecovery = (kf: KeyFile, recoveryKey: string): Buffer | null =>
  unwrap(kf.recovery, normalizeRecoveryKey(recoveryKey), kf.kdf)

export function rewrapPassword(kf: KeyFile, dek: Buffer, newPassword: string): KeyFile {
  return { ...kf, password: wrap(dek, newPassword, kf.kdf) }
}

export function replaceRecovery(kf: KeyFile, dek: Buffer): { keyFile: KeyFile; recoveryKey: string } {
  const recoveryKey = generateRecoveryKey()
  return { keyFile: { ...kf, recovery: wrap(dek, normalizeRecoveryKey(recoveryKey), kf.kdf) }, recoveryKey }
}

const isWrapped = (v: unknown): v is Wrapped =>
  typeof v === 'object' && v !== null && ['salt', 'iv', 'tag', 'data'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string')

export function parseKeyFile(json: string): KeyFile {
  const v = JSON.parse(json) as Partial<KeyFile>
  const kdf = v.kdf
  if (v.version !== 1 || !kdf || !Number.isInteger(kdf.N) || !Number.isInteger(kdf.r) || !Number.isInteger(kdf.p)) {
    throw new Error('Unsupported key file')
  }
  if (!isWrapped(v.password) || !isWrapped(v.recovery)) throw new Error('Corrupt key file')
  return v as KeyFile
}
