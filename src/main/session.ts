import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { AuthResult, AuthStatus } from '@shared/types'
import { writeFileAtomic } from './crypto/files'
import {
  createVault,
  DEFAULT_KDF,
  MIN_PASSWORD_LENGTH,
  parseKeyFile,
  replaceRecovery,
  rewrapPassword,
  unlockWithPassword,
  unlockWithRecovery,
  type KeyFile,
  type ScryptParams
} from './crypto/keys'
import { openDatabase, type Db } from './db'
import type { AppPaths } from './paths'

export interface SessionHooks {
  onUnlocked?: () => void
  /** Runs before the database closes, so background work can stop first. */
  onLocking?: () => void
  onLocked?: () => void
}

/** Holds the data key and the open database. Nothing is readable while the session is locked. */
export class Session {
  private keyFile: KeyFile | null
  private dek: Buffer | null = null
  private db: Db | null = null
  private failures = 0
  private blockedUntil = 0

  constructor(
    private readonly paths: AppPaths,
    private readonly kdf: ScryptParams = DEFAULT_KDF,
    private readonly hooks: SessionHooks = {},
    private readonly now: () => number = Date.now
  ) {
    this.keyFile = existsSync(paths.keysFile) ? parseKeyFile(readFileSync(paths.keysFile, 'utf8')) : null
  }

  status(): AuthStatus {
    if (!this.keyFile) return 'needs-setup'
    return this.db ? 'unlocked' : 'locked'
  }

  getDb(): Db {
    if (!this.db) throw new Error('LOCKED')
    return this.db
  }

  getDek(): Buffer {
    if (!this.dek) throw new Error('LOCKED')
    return this.dek
  }

  /**
   * First launch: creates the keys and returns the recovery key, which is shown once and never stored.
   * The database is opened first and the key file written second, so a failure leaves nothing behind
   * and setup can simply be tried again.
   */
  setup(password: string): string {
    if (this.keyFile) throw new Error('ALREADY_SET_UP')
    if (password.length < MIN_PASSWORD_LENGTH) throw new Error('PASSWORD_TOO_SHORT')
    this.archiveStaleData(false)
    const { keyFile, dek, recoveryKey } = createVault(password, this.kdf)
    const db = openDatabase(this.paths.dbFile, dek)
    try {
      writeFileAtomic(this.paths.keysFile, JSON.stringify(keyFile))
    } catch (error) {
      db.close()
      throw error
    }
    this.keyFile = keyFile
    this.adopt(db, dek)
    return recoveryKey
  }

  unlock(password: string): AuthResult {
    if (!this.keyFile || this.db) return 'wrong'
    if (this.isBlocked()) return 'wait'
    const dek = unlockWithPassword(this.keyFile, password)
    if (!dek) return this.fail()
    this.succeed()
    this.open(dek)
    return 'ok'
  }

  /** Forgot the password: the recovery key opens the data and sets a new password. */
  resetWithRecovery(recoveryKey: string, newPassword: string): AuthResult {
    if (!this.keyFile || this.db) return 'wrong'
    if (newPassword.length < MIN_PASSWORD_LENGTH) throw new Error('PASSWORD_TOO_SHORT')
    if (this.isBlocked()) return 'wait'
    const dek = unlockWithRecovery(this.keyFile, recoveryKey)
    if (!dek) return this.fail()
    this.succeed()
    this.keyFile = rewrapPassword(this.keyFile, dek, newPassword)
    writeFileAtomic(this.paths.keysFile, JSON.stringify(this.keyFile))
    this.open(dek)
    return 'ok'
  }

  changePassword(oldPassword: string, newPassword: string): AuthResult {
    if (!this.keyFile || !this.dek) return 'wrong'
    if (newPassword.length < MIN_PASSWORD_LENGTH) throw new Error('PASSWORD_TOO_SHORT')
    if (this.isBlocked()) return 'wait'
    if (!unlockWithPassword(this.keyFile, oldPassword)) return this.fail()
    this.succeed()
    this.keyFile = rewrapPassword(this.keyFile, this.dek, newPassword)
    writeFileAtomic(this.paths.keysFile, JSON.stringify(this.keyFile))
    return 'ok'
  }

  /** Replaces the recovery key. The old one stops working. Needs the current password. */
  newRecoveryKey(password: string): string | null {
    if (!this.keyFile || !this.dek || this.isBlocked()) return null
    if (!unlockWithPassword(this.keyFile, password)) {
      this.fail()
      return null
    }
    this.succeed()
    const next = replaceRecovery(this.keyFile, this.dek)
    this.keyFile = next.keyFile
    writeFileAtomic(this.paths.keysFile, JSON.stringify(this.keyFile))
    return next.recoveryKey
  }

  lock(): void {
    if (!this.db || !this.dek) return
    this.hooks.onLocking?.()
    this.db.close()
    this.dek.fill(0)
    this.db = null
    this.dek = null
    this.hooks.onLocked?.()
  }

  private open(dek: Buffer): void {
    this.adopt(openDatabase(this.paths.dbFile, dek), dek)
  }

  private adopt(db: Db, dek: Buffer): void {
    this.db = db
    this.dek = dek
    this.hooks.onUnlocked?.()
  }

  /**
   * Last resort when the password and the recovery key are both lost, or a setup was left half-done.
   * Everything is moved to a "legacy-" folder, never deleted, and Cliply goes back to first-time setup.
   * Only allowed while locked, so an unlocked session is never wiped by accident.
   */
  startOver(): void {
    if (this.db) throw new Error('LOCK_FIRST')
    this.archiveStaleData(true)
    this.keyFile = null
    this.succeed()
  }

  /**
   * Files that cannot be read with a new set of keys, for example left by an older unencrypted version,
   * are moved to a "legacy-" folder instead of being deleted. Then the data folder starts clean.
   */
  private archiveStaleData(includeKeys: boolean): void {
    const dbName = basename(this.paths.dbFile)
    const files = [dbName, `${dbName}-wal`, `${dbName}-shm`].map((name) => join(this.paths.root, name))
    if (includeKeys) files.push(this.paths.keysFile)
    const dirs = [this.paths.imagesDir, this.paths.thumbsDir]
    const stale = [...files.filter(existsSync), ...dirs.filter((dir) => existsSync(dir) && readdirSync(dir).length > 0)]
    if (stale.length === 0) return
    const legacy = join(this.paths.root, `legacy-${this.now()}`)
    mkdirSync(legacy, { recursive: true })
    for (const path of stale) renameSync(path, join(legacy, basename(path)))
    for (const dir of dirs) mkdirSync(dir, { recursive: true })
  }

  private isBlocked(): boolean {
    return this.now() < this.blockedUntil
  }

  /** After five wrong tries, make the next try wait: 10 s, then 20 s, up to a minute. */
  private fail(): AuthResult {
    this.failures += 1
    if (this.failures >= 5) this.blockedUntil = this.now() + Math.min(60_000, (this.failures - 4) * 10_000)
    return 'wrong'
  }

  private succeed(): void {
    this.failures = 0
    this.blockedUntil = 0
  }
}
