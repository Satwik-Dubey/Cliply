import { contextBridge, ipcRenderer } from 'electron'
import type { CliplyApi } from '../shared/types'

const call = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args) as Promise<T>

function subscribe<T extends unknown[]>(channel: string, callback: (...args: T) => void): () => void {
  const handler = (_event: unknown, ...args: unknown[]): void => callback(...(args as T))
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: CliplyApi = {
  authStatus: () => call('auth:status'),
  setupPassword: (password) => call('auth:setup', password),
  unlock: (password) => call('auth:unlock', password),
  resetWithRecovery: (key, password) => call('auth:reset', key, password),
  lock: () => call('auth:lock'),
  startOver: () => call('auth:startOver'),
  changePassword: (oldPassword, newPassword) => call('auth:change', oldPassword, newPassword),
  newRecoveryKey: (password) => call('auth:newRecovery', password),

  onAuthChanged: (cb) => subscribe('auth:changed', cb),
  onItemsChanged: (cb) => subscribe('items:changed', () => cb()),
  onCaptureChanged: (cb) => subscribe('capture:changed', cb),
  onQuickShown: (cb) => subscribe('quick:shown', () => cb()),

  listItems: (query) => call('items:list', query),
  sidebar: () => call('items:sidebar'),
  copyItem: (id) => call('items:copy', id),
  pasteItem: (id) => call('items:paste', id),
  getImage: (id, kind) => call('items:image', id, kind),
  setPinned: (id, pinned) => call('items:pin', id, pinned),
  setType: (id, type) => call('items:type', id, type),
  addTag: (id, name) => call('items:addTag', id, name),
  removeTag: (id, name) => call('items:removeTag', id, name),
  deleteItems: (ids) => call('items:delete', ids),
  exportItem: (id) => call('items:export', id),

  createCollection: (name) => call('collections:create', name),
  renameCollection: (id, name) => call('collections:rename', id, name),
  deleteCollection: (id) => call('collections:delete', id),
  setCollectionMembership: (itemIds, collectionId, member) => call('collections:member', itemIds, collectionId, member),

  listEntries: () => call('entries:list'),
  createEntry: (parentId, name) => call('entries:create', parentId, name),
  updateEntry: (id, patch) => call('entries:update', id, patch),
  deleteEntry: (id) => call('entries:delete', id),
  copyEntryField: (id, field) => call('entries:copy', id, field),

  getCaptureState: () => call('capture:state'),
  setPaused: (paused) => call('capture:pause', paused),

  getSettings: () => call('settings:get'),
  updateSettings: (patch) => call('settings:update', patch),
  chooseScreenshotDir: () => call('settings:chooseDir'),
  storageStats: () => call('storage:stats'),
  insights: () => call('insights:get'),
  clearOlderThan: (days) => call('data:clearOlder', days),
  exportBackup: () => call('backup:export'),
  restoreBackup: () => call('backup:restore'),
  platformInfo: () => call('platform:info'),
  setOpenAtLogin: (enabled) => call('platform:openAtLogin', enabled),

  copyPrivate: (text) => call('clipboard:private', text),
  hideQuick: () => call('quick:hide')
}

contextBridge.exposeInMainWorld('cliply', api)
