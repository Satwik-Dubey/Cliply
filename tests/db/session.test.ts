import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { upsertItem, listItems } from '../../src/main/db/items'
import { Session } from '../../src/main/session'
import { FAST_KDF, make, tempPaths } from './helpers'

const ALL = { category: 'all', sort: 'recent', collectionId: null, tag: null, search: '' } as const

describe('session', () => {
  it('needs setup, then unlocks, locks and unlocks again with the same data', () => {
    const paths = tempPaths()
    const events: string[] = []
    const s = new Session(paths, FAST_KDF, { onUnlocked: () => events.push('unlocked'), onLocking: () => events.push('locking'), onLocked: () => events.push('locked') })
    expect(s.status()).toBe('needs-setup')

    const recovery = s.setup('my app password')
    expect(recovery).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/)
    expect(s.status()).toBe('unlocked')
    upsertItem(s.getDb(), make('secret clipboard text', 'h1'))

    s.lock()
    expect(s.status()).toBe('locked')
    expect(() => s.getDb()).toThrow('LOCKED')
    expect(events).toEqual(['unlocked', 'locking', 'locked'])

    const reopened = new Session(paths, FAST_KDF)
    expect(reopened.status()).toBe('locked')
    expect(reopened.unlock('not it')).toBe('wrong')
    expect(reopened.unlock('my app password')).toBe('ok')
    expect(listItems(reopened.getDb(), ALL).map((i) => i.contentText)).toEqual(['secret clipboard text'])
  })

  it('stores nothing readable on disk', () => {
    const paths = tempPaths()
    const s = new Session(paths, FAST_KDF)
    s.setup('my app password')
    upsertItem(s.getDb(), make('very recognisable clipboard text', 'h1'))
    s.getDb().pragma('wal_checkpoint(TRUNCATE)')
    s.lock()
    const bytes = readFileSync(paths.dbFile)
    expect(bytes.includes(Buffer.from('very recognisable clipboard text'))).toBe(false)
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3')
  })

  it('rejects a short password and a second setup', () => {
    const s = new Session(tempPaths(), FAST_KDF)
    expect(() => s.setup('short')).toThrow('PASSWORD_TOO_SHORT')
    s.setup('long enough pw')
    expect(() => s.setup('another long pw')).toThrow('ALREADY_SET_UP')
  })

  it('resets the password with the recovery key and keeps the data', () => {
    const paths = tempPaths()
    const s = new Session(paths, FAST_KDF)
    const recovery = s.setup('first password')
    upsertItem(s.getDb(), make('keep me', 'h'))
    s.lock()

    const again = new Session(paths, FAST_KDF)
    expect(again.resetWithRecovery('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'second password')).toBe('wrong')
    expect(again.resetWithRecovery(recovery, 'second password')).toBe('ok')
    expect(listItems(again.getDb(), ALL)).toHaveLength(1)
    again.lock()
    const third = new Session(paths, FAST_KDF)
    expect(third.unlock('first password')).toBe('wrong')
    expect(third.unlock('second password')).toBe('ok')
  })

  it('changes the password and replaces the recovery key', () => {
    const paths = tempPaths()
    const s = new Session(paths, FAST_KDF)
    const oldRecovery = s.setup('first password')
    expect(s.changePassword('nope nope', 'second password')).toBe('wrong')
    expect(s.changePassword('first password', 'second password')).toBe('ok')
    expect(s.newRecoveryKey('wrong one')).toBeNull()
    const fresh = s.newRecoveryKey('second password')
    expect(fresh).not.toBeNull()
    s.lock()

    const again = new Session(paths, FAST_KDF)
    expect(again.unlock('first password')).toBe('wrong')
    expect(again.resetWithRecovery(oldRecovery, 'third password')).toBe('wrong')
    expect(again.resetWithRecovery(fresh as string, 'third password')).toBe('ok')
  })

  it('makes the user wait after five wrong attempts, then allows another try', () => {
    let clock = 1_000_000
    const paths = tempPaths()
    new Session(paths, FAST_KDF).setup('right password')
    const s = new Session(paths, FAST_KDF, {}, () => clock)
    for (let i = 0; i < 5; i++) expect(s.unlock('wrong')).toBe('wrong')
    expect(s.unlock('right password')).toBe('wait')
    clock += 11_000
    expect(s.unlock('right password')).toBe('ok')
  })
})

describe('setup with leftover data', () => {
  it('moves an old unencrypted database aside instead of failing', async () => {
    const { openDatabase } = await import('../../src/main/db')
    const { existsSync, readdirSync } = await import('node:fs')
    const paths = tempPaths()
    const old = openDatabase(paths.dbFile) // what an earlier, unencrypted version left behind
    old.exec("CREATE TABLE leftover (x); INSERT INTO leftover VALUES ('old data')")
    old.close()

    const s = new Session(paths, FAST_KDF)
    expect(() => s.setup('a fresh password')).not.toThrow()
    expect(s.status()).toBe('unlocked')
    expect(readdirSync(paths.root).some((n) => n.startsWith('legacy-'))).toBe(true)
    s.lock()
    expect(new Session(paths, FAST_KDF).unlock('a fresh password')).toBe('ok')
    expect(existsSync(paths.keysFile)).toBe(true)
  })

  it('leaves nothing half-done when the key file cannot be written, so setup can be retried', async () => {
    const { mkdirSync } = await import('node:fs')
    const { existsSync } = await import('node:fs')
    const paths = tempPaths()
    mkdirSync(`${paths.keysFile}.tmp`) // a folder where the temporary key file goes makes writing fail
    const s = new Session(paths, FAST_KDF)
    expect(() => s.setup('a fresh password')).toThrow()
    expect(existsSync(paths.keysFile)).toBe(false)
    expect(s.status()).toBe('needs-setup')
  })
})

describe('start over', () => {
  it('moves everything aside and allows a fresh setup', async () => {
    const { readdirSync, existsSync } = await import('node:fs')
    const { join } = await import('node:path')
    const paths = tempPaths()
    const first = new Session(paths, FAST_KDF)
    first.setup('the old password')
    upsertItem(first.getDb(), make('old secret', 'h'))
    first.lock()

    const s = new Session(paths, FAST_KDF)
    expect(s.status()).toBe('locked')
    s.startOver()
    expect(s.status()).toBe('needs-setup')
    const legacy = readdirSync(paths.root).find((n) => n.startsWith('legacy-')) as string
    expect(readdirSync(join(paths.root, legacy))).toEqual(expect.arrayContaining(['keys.json', 'cliply.db']))
    expect(existsSync(paths.keysFile)).toBe(false)

    s.setup('a new password')
    expect(listItems(s.getDb(), ALL)).toHaveLength(0)
  })

  it('refuses while unlocked', () => {
    const s = new Session(tempPaths(), FAST_KDF)
    s.setup('some password')
    expect(() => s.startOver()).toThrow('LOCK_FIRST')
    expect(s.status()).toBe('unlocked')
  })

  it('recovers from a key file left behind by a failed setup next to an unencrypted database', async () => {
    const { openDatabase } = await import('../../src/main/db')
    const { writeFileSync, rmSync } = await import('node:fs')
    const paths = tempPaths()
    new Session(paths, FAST_KDF).setup('typed during the failed attempt')
    for (const suffix of ['', '-wal', '-shm']) rmSync(paths.dbFile + suffix, { force: true })
    const plain = openDatabase(paths.dbFile)
    plain.exec('CREATE TABLE t (x)')
    plain.close()
    writeFileSync(paths.dbFile + '-note', 'x')

    const s = new Session(paths, FAST_KDF)
    expect(s.status()).toBe('locked')
    expect(() => s.unlock('typed during the failed attempt')).toThrow()
    s.startOver()
    expect(() => s.setup('a clean password')).not.toThrow()
    expect(s.status()).toBe('unlocked')
  })
})
