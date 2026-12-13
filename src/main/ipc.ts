import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, nativeTheme, Notification } from 'electron'
import type { Category, EntryField, EntryPatch, ImageKind, Item, ItemType, ListQuery, Settings, SortKey } from '@shared/types'
import { readDecrypted } from './crypto/files'
import { createEntry, deleteEntry, getEntryField, listEntries, updateEntry } from './db/entries'
import { countItems, deleteItems, getInsights, getItem, listItems, markUsed, setPinned, setType } from './db/items'
import {
  addTag,
  createCollection,
  deleteCollection,
  listCollections,
  listTags,
  removeTag,
  renameCollection,
  setMembership
} from './db/organize'
import { getSettings, updateSettings } from './db/settings'
import { removeFiles } from './crypto/files'
import { defaultScreenshotDir } from './clipboard/screenshots'
import type { AppPaths } from './paths'
import { createBackup, restoreBackup } from './services/backup'
import type { CaptureService } from './services/capture-service'
import { pasteIntoPreviousApp } from './services/paste'
import { clearOlderThan, computeStorage } from './services/storage'
import type { Session } from './session'
import { SHORTCUTS } from './shortcuts'
import type { Windows } from './windows'

export interface Ctx {
  paths: AppPaths
  session: Session
  capture: CaptureService
  windows: Windows
}

const CATEGORIES: Category[] = ['all', 'text', 'link', 'code', 'image', 'file']
const SORTS: SortKey[] = ['recent', 'oldest', 'app']
const TYPES: ItemType[] = ['text', 'link', 'code', 'image', 'file']
const FIELDS: EntryField[] = ['website', 'username', 'password', 'notes']

const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0
const str = (v: unknown, max = 10_000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter(isId).slice(0, 5000) : [])

function toQuery(v: unknown): ListQuery {
  const q = (v ?? {}) as Partial<ListQuery>
  return {
    category: CATEGORIES.includes(q.category as Category) ? (q.category as Category) : 'all',
    sort: SORTS.includes(q.sort as SortKey) ? (q.sort as SortKey) : 'recent',
    collectionId: isId(q.collectionId) ? q.collectionId : null,
    tag: typeof q.tag === 'string' && q.tag ? q.tag.slice(0, 64) : null,
    search: str(q.search, 200)
  }
}

export function registerIpc(ctx: Ctx): void {
  const { session, capture, windows, paths } = ctx
  const db = () => session.getDb()
  const dek = () => session.getDek()
  const handle = (channel: string, fn: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(channel, (_event, ...args) => fn(...args))
  }

  nativeTheme.themeSource = 'dark'

  // Auth
  handle('auth:status', () => session.status())
  handle('auth:setup', (password) => ({ recoveryKey: session.setup(str(password, 1000)) }))
  handle('auth:unlock', (password) => {
    const result = session.unlock(str(password, 1000))
    if (result === 'ok') nativeTheme.themeSource = getSettings(db()).theme
    return result
  })
  handle('auth:reset', (key, password) => {
    const result = session.resetWithRecovery(str(key, 200), str(password, 1000))
    if (result === 'ok') nativeTheme.themeSource = getSettings(db()).theme
    return result
  })
  handle('auth:lock', () => session.lock())
  handle('auth:startOver', () => {
    if (session.status() !== 'locked') return
    session.startOver()
    windows.broadcast('auth:changed', session.status())
  })
  handle('auth:change', (oldPw, newPw) => session.changePassword(str(oldPw, 1000), str(newPw, 1000)))
  handle('auth:newRecovery', (password) => session.newRecoveryKey(str(password, 1000)))

  // Items
  const writeToClipboard = (item: Item): void => {
    if (item.type === 'image' && item.contentPath) {
      clipboard.writeImage(nativeImage.createFromBuffer(readDecrypted(item.contentPath, dek())))
    } else if (item.contentText !== null) {
      clipboard.writeText(item.contentText)
    }
    capture.syncClipboard()
    markUsed(db(), item.id)
  }

  handle('items:list', (query) => listItems(db(), toQuery(query)))
  handle('items:sidebar', () => ({ counts: countItems(db()), collections: listCollections(db()), tags: listTags(db()) }))
  handle('items:copy', (id) => {
    const item = isId(id) ? getItem(db(), id) : undefined
    if (item) writeToClipboard(item)
  })
  handle('items:paste', async (id) => {
    const item = isId(id) ? getItem(db(), id) : undefined
    if (!item) return false
    writeToClipboard(item)
    windows.quick?.hide()
    if (windows.main?.isVisible()) windows.main.hide()
    const pasted = await pasteIntoPreviousApp()
    if (!pasted) {
      const hint = process.platform === 'darwin' ? 'Allow Cliply in Accessibility settings to paste automatically. Press Cmd+V to paste now.' : 'Press Ctrl+V to paste.'
      new Notification({ title: 'Copied to clipboard', body: hint }).show()
    }
    return pasted
  })
  handle('items:image', (id, kind) => {
    const item = isId(id) ? getItem(db(), id) : undefined
    const file = (kind as ImageKind) === 'thumb' ? item?.thumbPath : item?.contentPath
    if (!file) return null
    try {
      return `data:image/png;base64,${readDecrypted(file, dek()).toString('base64')}`
    } catch {
      return null
    }
  })
  handle('items:pin', (id, pinned) => {
    if (isId(id)) setPinned(db(), id, pinned === true)
  })
  handle('items:type', (id, type) => {
    if (isId(id) && TYPES.includes(type as ItemType)) setType(db(), id, type as ItemType)
  })
  handle('items:addTag', (id, name) => {
    if (isId(id)) addTag(db(), id, str(name, 100))
  })
  handle('items:removeTag', (id, name) => {
    if (isId(id)) removeTag(db(), id, str(name, 100))
  })
  handle('items:delete', (list) => {
    const selected = ids(list)
    removeFiles(deleteItems(db(), selected))
    return selected.length
  })
  handle('items:export', async (id) => {
    const item = isId(id) ? getItem(db(), id) : undefined
    if (!item) return false
    const ext = item.type === 'image' ? 'png' : 'txt'
    const name = `${item.type === 'image' ? 'Screenshot' : 'Cliply item'} ${new Date().toISOString().slice(0, 10)}.${ext}`
    const options = { defaultPath: join(app.getPath('downloads'), name) }
    const parent = BrowserWindow.getFocusedWindow()
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return false
    if (item.type === 'image' && item.contentPath) writeFileSync(result.filePath, readDecrypted(item.contentPath, dek()))
    else writeFileSync(result.filePath, item.contentText ?? '', 'utf8')
    return true
  })

  // Collections
  handle('collections:create', (name) => createCollection(db(), str(name, 100)))
  handle('collections:rename', (id, name) => (isId(id) ? renameCollection(db(), id, str(name, 100)) : { ok: false, error: 'Unknown collection.' }))
  handle('collections:delete', (id) => {
    if (isId(id)) deleteCollection(db(), id)
  })
  handle('collections:member', (itemIds, collectionId, member) => {
    if (isId(collectionId)) setMembership(db(), ids(itemIds), collectionId, member === true)
  })

  // Passwords collection. Copying a field goes through the main process, so the value is never captured into history.
  handle('entries:list', () => listEntries(db()))
  handle('entries:create', (parentId, name) => createEntry(db(), isId(parentId) ? parentId : null, str(name, 200)))
  handle('entries:update', (id, patch) => {
    if (!isId(id) || typeof patch !== 'object' || patch === null) return
    const p = patch as Record<string, unknown>
    const clean: EntryPatch = {}
    for (const key of ['name', ...FIELDS] as const) if (typeof p[key] === 'string') clean[key] = str(p[key], 20_000)
    updateEntry(db(), id, clean)
  })
  handle('entries:delete', (id) => {
    if (isId(id)) deleteEntry(db(), id)
  })
  handle('entries:copy', (id, field) => {
    if (!isId(id) || !FIELDS.includes(field as EntryField)) return
    const value = getEntryField(db(), id, field as EntryField)
    if (value) {
      clipboard.writeText(value)
      capture.syncClipboard()
    }
  })

  // Capture
  handle('capture:state', () => ({ paused: capture.isPaused() }))
  handle('capture:pause', (paused) => capture.setPaused(paused === true))

  // Settings, storage and data
  handle('settings:get', () => {
    const settings = getSettings(db())
    nativeTheme.themeSource = settings.theme
    return settings
  })
  handle('settings:update', async (patch) => {
    const before = getSettings(db())
    const after = updateSettings(db(), (patch ?? {}) as Partial<Settings>)
    if (after.theme !== before.theme) nativeTheme.themeSource = after.theme
    if (after.screenshotDir !== before.screenshotDir) await capture.restartScreenshots()
    if (after.retentionDays > 0 && after.retentionDays !== before.retentionDays) clearOlderThan(db(), after.retentionDays)
    return after
  })
  handle('settings:chooseDir', async () => {
    const parent = BrowserWindow.getFocusedWindow()
    const options = { properties: ['openDirectory' as const] }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  handle('storage:stats', () => computeStorage(db(), paths, getSettings(db())))
  handle('insights:get', () => getInsights(db()))
  handle('data:clearOlder', (days) => {
    const n = Number(days)
    return Number.isFinite(n) && n > 0 ? clearOlderThan(db(), n) : 0
  })

  handle('backup:export', async () => {
    const name = `Cliply-backup-${new Date().toISOString().slice(0, 10)}.cliplybackup`
    const options = { defaultPath: join(app.getPath('documents'), name), filters: [{ name: 'Cliply backup', extensions: ['cliplybackup'] }] }
    const parent = BrowserWindow.getFocusedWindow()
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return false
    await capture.stop()
    try {
      createBackup(paths, result.filePath, db())
    } finally {
      capture.start()
    }
    return true
  })
  handle('backup:restore', async () => {
    const options = { properties: ['openFile' as const], filters: [{ name: 'Cliply backup', extensions: ['cliplybackup'] }] }
    const parent = BrowserWindow.getFocusedWindow()
    const picked = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || !picked.filePaths[0]) return false
    const confirm = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Restore and restart', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'Replace everything in Cliply with this backup?',
      detail: 'Your current data is moved to a "before-restore" folder, not deleted. Cliply restarts and asks for the password the backup was made with.'
    })
    if (confirm.response !== 0) return false
    await capture.stop()
    session.lock()
    try {
      restoreBackup(picked.filePaths[0], paths)
    } catch (error) {
      dialog.showErrorBox('Could not restore the backup', (error as Error).message)
      return false
    }
    windows.quitting = true
    app.relaunch()
    app.exit(0)
    return true
  })

  handle('platform:info', () => ({
    platform: process.platform,
    shortcuts: SHORTCUTS,
    openAtLogin: app.getLoginItemSettings().openAtLogin,
    defaultScreenshotDir: defaultScreenshotDir()
  }))
  handle('platform:openAtLogin', (enabled) => {
    app.setLoginItemSettings({ openAtLogin: enabled === true, args: ['--hidden'] })
  })
  handle('clipboard:private', (text) => {
    clipboard.writeText(str(text, 1000))
    capture.syncClipboard()
  })
  handle('quick:hide', () => windows.quick?.hide())
}