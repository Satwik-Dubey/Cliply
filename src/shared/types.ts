export type ItemType = 'text' | 'link' | 'code' | 'image' | 'file'
export type Category = ItemType | 'all'
export type SortKey = 'recent' | 'oldest' | 'app'
export type ImageKind = 'thumb' | 'full'
export type AuthStatus = 'needs-setup' | 'locked' | 'unlocked'
/** 'wait' means too many wrong attempts, try again shortly. */
export type AuthResult = 'ok' | 'wrong' | 'wait'
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
export type ThemeMode = 'light' | 'dark' | 'system'

export interface Item {
  id: number
  type: ItemType
  contentText: string | null
  contentPath: string | null
  thumbPath: string | null
  contentHash: string
  sourceApp: string | null
  createdAt: number
  updatedAt: number
  useCount: number
  pinned: boolean
  sizeBytes: number | null
  tags: string[]
  collectionIds: number[]
}

export interface ListQuery {
  category: Category
  sort: SortKey
  collectionId: number | null
  tag: string | null
  search: string
}

export type Counts = Record<Category, number>
export interface Collection { id: number; name: string; count: number }
export interface TagInfo { name: string; count: number }
export interface SidebarData { counts: Counts; collections: Collection[]; tags: TagInfo[] }

export interface PasswordEntry {
  id: number
  parentId: number | null
  name: string
  website: string
  username: string
  password: string
  notes: string
  createdAt: number
  updatedAt: number
}
export type EntryField = 'website' | 'username' | 'password' | 'notes'
export type EntryPatch = Partial<Pick<PasswordEntry, 'name' | EntryField>>

export interface Settings {
  retentionDays: number
  autoLockMinutes: number
  storageWarnGb: number
  screenshotDir: string
  theme: ThemeMode
}

export interface StorageStats {
  items: number
  dbBytes: number
  fileBytes: number
  totalBytes: number
  warnBytes: number
}

export interface Insights {
  mostUsed: Item[]
  neverUsedCount: number
  oldestNeverUsed: Item[]
}

export interface CaptureState { paused: boolean }

export interface PlatformInfo {
  platform: string
  shortcuts: { openApp: string; quickPaste: string }
  openAtLogin: boolean
  defaultScreenshotDir: string
}

/** The only surface the UI can use to reach the main process. */
export interface CliplyApi {
  authStatus(): Promise<AuthStatus>
  setupPassword(password: string): Promise<{ recoveryKey: string }>
  unlock(password: string): Promise<AuthResult>
  resetWithRecovery(recoveryKey: string, newPassword: string): Promise<AuthResult>
  lock(): Promise<void>
  /** Moves everything aside and returns to first-time setup. Only works while locked. */
  startOver(): Promise<void>
  changePassword(oldPassword: string, newPassword: string): Promise<AuthResult>
  newRecoveryKey(password: string): Promise<string | null>

  onAuthChanged(callback: (status: AuthStatus) => void): () => void
  onItemsChanged(callback: () => void): () => void
  onCaptureChanged(callback: (state: CaptureState) => void): () => void
  onQuickShown(callback: () => void): () => void

  listItems(query: ListQuery): Promise<Item[]>
  sidebar(): Promise<SidebarData>
  copyItem(id: number): Promise<void>
  pasteItem(id: number): Promise<boolean>
  getImage(id: number, kind: ImageKind): Promise<string | null>
  setPinned(id: number, pinned: boolean): Promise<void>
  setType(id: number, type: ItemType): Promise<void>
  addTag(id: number, name: string): Promise<void>
  removeTag(id: number, name: string): Promise<void>
  deleteItems(ids: number[]): Promise<number>
  exportItem(id: number): Promise<boolean>

  createCollection(name: string): Promise<Result<number>>
  renameCollection(id: number, name: string): Promise<Result<null>>
  deleteCollection(id: number): Promise<void>
  setCollectionMembership(itemIds: number[], collectionId: number, member: boolean): Promise<void>

  listEntries(): Promise<PasswordEntry[]>
  createEntry(parentId: number | null, name: string): Promise<Result<number>>
  updateEntry(id: number, patch: EntryPatch): Promise<void>
  deleteEntry(id: number): Promise<void>
  copyEntryField(id: number, field: EntryField): Promise<void>

  getCaptureState(): Promise<CaptureState>
  setPaused(paused: boolean): Promise<void>

  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
  chooseScreenshotDir(): Promise<string | null>
  storageStats(): Promise<StorageStats>
  insights(): Promise<Insights>
  clearOlderThan(days: number): Promise<number>
  exportBackup(): Promise<boolean>
  restoreBackup(): Promise<boolean>
  platformInfo(): Promise<PlatformInfo>
  setOpenAtLogin(enabled: boolean): Promise<void>

  /** Copies text without saving it to the clipboard history, for example a recovery key. */
  copyPrivate(text: string): Promise<void>
  hideQuick(): Promise<void>
}