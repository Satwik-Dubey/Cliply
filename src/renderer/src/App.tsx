/** Top-level renderer: handles authentication, library data, and switching app views. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuthStatus, Category, Item, SidebarData, SortKey, StorageStats, ThemeMode } from '@shared/types'
import { Setup, Unlock } from './components/AuthScreens'
import { ItemList } from './components/ItemList'
import { PasswordsView } from './components/PasswordsView'
import { PreviewPane } from './components/PreviewPane'
import { SettingsView } from './components/SettingsView'
import { Sidebar, type Filter, type View } from './components/Sidebar'
import { useDebounced } from './hooks'

export function applyTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme
  localStorage.setItem('cliply-theme', theme)
}

const initialTheme = localStorage.getItem('cliply-theme')
applyTheme(initialTheme === 'light' || initialTheme === 'dark' || initialTheme === 'system' ? initialTheme : 'dark')

const EMPTY_SIDEBAR: SidebarData = {
  counts: { all: 0, text: 0, link: 0, code: 0, image: 0, file: 0 },
  collections: [],
  tags: []
}
const ALL: Filter = { category: 'all', collectionId: null, tag: null }
const TITLES: Record<Category, string> = { all: 'All items', text: 'Text', link: 'Links', code: 'Code', image: 'Screenshots', file: 'Files' }

function Library(): JSX.Element {
  const [view, setView] = useState<View>('library')
  const [filter, setFilter] = useState<Filter>(ALL)
  const [sort, setSort] = useState<SortKey>('recent')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounced(search, 200)
  const [items, setItems] = useState<Item[]>([])
  const [side, setSide] = useState<SidebarData>(EMPTY_SIDEBAR)
  const [storage, setStorage] = useState<StorageStats | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [paused, setPaused] = useState(false)
  const ticket = useRef(0)

  // Ignore older responses when a fast filter or search change starts a newer load.
  const refresh = useCallback(async () => {
    const mine = ++ticket.current
    try {
      const [list, data] = await Promise.all([
        window.cliply.listItems({ ...filter, sort, search: debouncedSearch }),
        window.cliply.sidebar()
      ])
      if (mine !== ticket.current) return
      setItems(list)
      setSide(data)
      setSelectedIds((prev) => new Set([...prev].filter((id) => list.some((i) => i.id === id))))
      const gone =
        (filter.collectionId !== null && !data.collections.some((c) => c.id === filter.collectionId)) ||
        (filter.tag !== null && !data.tags.some((t) => t.name === filter.tag))
      if (gone) setFilter(ALL)
    } catch {
      /* the app was locked while loading; the unlock screen takes over */
    }
  }, [filter, sort, debouncedSearch])

  const loadStorage = useCallback(async () => {
    try {
      setStorage(await window.cliply.storageStats())
    } catch {
      /* locked */
    }
  }, [])

  useEffect(() => void refresh(), [refresh])
  useEffect(() => window.cliply.onItemsChanged(() => void refresh()), [refresh])
  useEffect(() => {
    void loadStorage()
    const timer = window.setInterval(() => void loadStorage(), 60_000)
    return () => window.clearInterval(timer)
  }, [loadStorage])
  useEffect(() => {
    void window.cliply.getCaptureState().then((s) => setPaused(s.paused))
    return window.cliply.onCaptureChanged((s) => setPaused(s.paused))
  }, [])

  const active = items.find((i) => i.id === activeId) ?? items[0] ?? null
  const collection = side.collections.find((c) => c.id === filter.collectionId) ?? null

  // Arrow keys move through the list, Enter copies the current item.
  useEffect(() => {
    if (view !== 'library') return
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || items.length === 0) return
      const at = Math.max(0, items.findIndex((i) => i.id === active?.id))
      if (event.key === 'ArrowDown') setActiveId(items[Math.min(at + 1, items.length - 1)].id)
      else if (event.key === 'ArrowUp') setActiveId(items[Math.max(at - 1, 0)].id)
      else if (event.key === 'Enter' && active && target.tagName !== 'BUTTON') void window.cliply.copyItem(active.id)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, items, active])

  const title = collection ? collection.name : filter.tag ? `#${filter.tag}` : TITLES[filter.category]
  const filtered = filter.category !== 'all' || filter.collectionId !== null || filter.tag !== null
  const subtitle = debouncedSearch
    ? `${items.length} result${items.length === 1 ? '' : 's'}`
    : filtered
      ? `${items.length} item${items.length === 1 ? '' : 's'}`
      : `${side.counts.all} saved on this device`

  const toggle = (id: number): void =>
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  async function createCollection(name: string): Promise<string | null> {
    const result = await window.cliply.createCollection(name)
    if (!result.ok) return result.error
    setFilter({ category: 'all', collectionId: result.value, tag: null })
    setView('library')
    await refresh()
    return null
  }

  async function deleteSelected(): Promise<void> {
    const ids = [...selectedIds]
    if (!window.confirm(`Delete ${ids.length} item${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return
    await window.cliply.deleteItems(ids)
    setSelectedIds(new Set())
    await Promise.all([refresh(), loadStorage()])
  }

  async function backup(): Promise<void> {
    if (await window.cliply.exportBackup()) window.alert('Backup saved. It is encrypted, so you will need your password to restore it.')
  }

  return (
    <div className={`app${view === 'library' ? ' has-preview' : ''}`}>
      <Sidebar
        view={view}
        filter={filter}
        data={side}
        storage={storage}
        onView={setView}
        onFilter={(f) => {
          setFilter(f)
          setSelectedIds(new Set())
        }}
        onCreateCollection={createCollection}
        onBackup={() => void backup()}
      />
      {view === 'library' && (
        <>
          <ItemList
            title={title}
            subtitle={subtitle}
            items={items}
            hasFilter={filtered}
            activeId={active?.id ?? null}
            selectedIds={selectedIds}
            sort={sort}
            search={search}
            paused={paused}
            collections={side.collections}
            collectionActions={
              collection
                ? {
                    rename: async (name) => {
                      const result = await window.cliply.renameCollection(collection.id, name)
                      if (!result.ok) return result.error
                      await refresh()
                      return null
                    },
                    remove: () => {
                      if (window.confirm(`Delete the collection “${collection.name}”? The items in it are kept.`)) {
                        void window.cliply.deleteCollection(collection.id).then(() => {
                          setFilter(ALL)
                          return refresh()
                        })
                      }
                    }
                  }
                : null
            }
            onSort={setSort}
            onSearch={setSearch}
            onActive={setActiveId}
            onToggle={toggle}
            onClearSelection={() => setSelectedIds(new Set())}
            onTogglePause={() => void window.cliply.setPaused(!paused)}
            onBulkDelete={() => void deleteSelected()}
            onBulkAdd={(collectionId) =>
              void window.cliply.setCollectionMembership([...selectedIds], collectionId, true).then(() => {
                setSelectedIds(new Set())
                return refresh()
              })
            }
          />
          <PreviewPane item={active} collections={side.collections} onChanged={() => void Promise.all([refresh(), loadStorage()])} />
        </>
      )}
      {view === 'passwords' && <PasswordsView />}
      {view === 'settings' && <SettingsView onDataChanged={() => void Promise.all([refresh(), loadStorage()])} />}
    </div>
  )
}

export default function App(): JSX.Element {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [inSetup, setInSetup] = useState(false)

  useEffect(() => {
    void window.cliply.authStatus().then(setStatus)
    return window.cliply.onAuthChanged(setStatus)
  }, [])

  useEffect(() => {
    if (status === 'unlocked') {
      void window.cliply.getSettings().then((s) => applyTheme(s.theme)).catch(() => {})
    }
  }, [status])

  if (status === null) return <div className="auth" />
  if (status === 'needs-setup' || inSetup) return <Setup onStart={() => setInSetup(true)} onFinish={() => setInSetup(false)} />
  if (status === 'locked') return <Unlock />
  return <Library />
}
