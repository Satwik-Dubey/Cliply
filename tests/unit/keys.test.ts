import { describe, expect, it } from 'vitest'
import {
  createVault,
  generateRecoveryKey,
  normalizeRecoveryKey,
  parseKeyFile,
  replaceRecovery,
  rewrapPassword,
  unlockWithPassword,
  unlockWithRecovery
} from '../../src/main/crypto/keys'

const FAST = { N: 1024, r: 8, p: 1 }

describe('key file', () => {
  it('opens with the right password and rejects a wrong one', () => {
    const { keyFile, dek } = createVault('correct horse', FAST)
    expect(unlockWithPassword(keyFile, 'correct horse')?.equals(dek)).toBe(true)
    expect(unlockWithPassword(keyFile, 'wrong horse')).toBeNull()
  })

  it('opens with the recovery key, ignoring case, spaces and dashes', () => {
    const { keyFile, dek, recoveryKey } = createVault('correct horse', FAST)
    expect(unlockWithRecovery(keyFile, recoveryKey)?.equals(dek)).toBe(true)
    expect(unlockWithRecovery(keyFile, recoveryKey.toLowerCase().replace(/-/g, ' '))?.equals(dek)).toBe(true)
    expect(unlockWithRecovery(keyFile, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA')).toBeNull()
  })

  it('changing the password keeps the same data key and the recovery key', () => {
    const { keyFile, dek, recoveryKey } = createVault('old password', FAST)
    const next = rewrapPassword(keyFile, dek, 'new password')
    expect(unlockWithPassword(next, 'old password')).toBeNull()
    expect(unlockWithPassword(next, 'new password')?.equals(dek)).toBe(true)
    expect(unlockWithRecovery(next, recoveryKey)?.equals(dek)).toBe(true)
  })

  it('a new recovery key replaces the old one', () => {
    const { keyFile, dek, recoveryKey } = createVault('a password', FAST)
    const next = replaceRecovery(keyFile, dek)
    expect(unlockWithRecovery(next.keyFile, recoveryKey)).toBeNull()
    expect(unlockWithRecovery(next.keyFile, next.recoveryKey)?.equals(dek)).toBe(true)
  })

  it('survives a round trip through JSON and rejects a damaged file', () => {
    const { keyFile, dek } = createVault('a password', FAST)
    const parsed = parseKeyFile(JSON.stringify(keyFile))
    expect(unlockWithPassword(parsed, 'a password')?.equals(dek)).toBe(true)
    expect(() => parseKeyFile('{"version":2}')).toThrow()
    expect(() => parseKeyFile(JSON.stringify({ ...keyFile, recovery: { salt: 1 } }))).toThrow()
  })
})

describe('recovery key format', () => {
  it('is eight groups of four characters from a readable alphabet', () => {
    const key = generateRecoveryKey()
    expect(key).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/)
    expect(generateRecoveryKey()).not.toBe(key)
    expect(normalizeRecoveryKey(key)).toHaveLength(32)
  })
})
