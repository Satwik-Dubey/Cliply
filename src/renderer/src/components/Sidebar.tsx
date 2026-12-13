import { useState, type FormEvent } from 'react'
import type { Category, SidebarData, StorageStats } from '@shared/types'
import { formatSize } from '../format'

export interface Filter {
  category: Category
  collectionId: number | null
  tag: string | null
}
export type View = 'library' | 'passwords' | 'settings'

const NAV: { id: Category; label: string }[] = [
  { id: 'all', label: 'Home' },
  { id: 'text', label: 'Text' },
  { id: 'link', label: 'Links' },
  { id: 'code', label: 'Code' },
  { id: 'image', label: 'Screenshots' },
  { id: 'file', label: 'Files' }
]

interface Props {
  view: View
  filter: Filter
  data: SidebarData
  storage: StorageStats | null
  onView: (view: View) => void
  onFilter: (filter: Filter) => void
  onCreateCollection: (name: string) => Promise<string | null>
  onBackup: () => void
}

/** Navigation and local library controls; selection state is owned by App. */
export function Sidebar({ view, filter, data, storage, onView, onFilter, onCreateCollection, onBackup }: Props): JSX.Element {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const inLibrary = view === 'library'

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    // The parent validates and creates the collection; keep the form open on failure.
    const problem = await onCreateCollection(name)
    if (problem) return setError(problem)
    setName('')
    setError('')
    setAdding(false)
  }

  const used = storage ? Math.min(100, Math.round((storage.totalBytes / storage.warnBytes) * 100)) : 0

  return (
    <nav className="sidebar" aria-label="Library">
      <div className="logo">
        <svg className="logo-svg" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <rect width="28" height="28" rx="8" fill="var(--accent-lime)" />
  <path
    d="M16.8 10.5L11.2 16.1C10.4 16.9 10.4 18.2 11.2 19C12 19.8 13.3 19.8 14.1 19L19.7 13.4C21.1 12 21.1 9.7 19.7 8.3C18.3 6.9 16 6.9 14.6 8.3L9 13.9C7 15.9 7 19.1 9 21.1C11 23.1 14.2 23.1 16.2 21.1L20.5 16.8"
    stroke="var(--accent-lime-text)"
    strokeWidth="2"
    strokeLinecap="round"
  />
        </svg>
        Cliply
      </div>
      <div className="side-scroll">
        {NAV.map(({ id, label }) => {
          const active = inLibrary && filter.category === id && filter.collectionId === null && filter.tag === null
          return (
            <button
              key={id}
              className={`nav-item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                onView('library')
                onFilter({ category: id, collectionId: null, tag: null })
              }}
            >
              <span className="nav-dot" aria-hidden="true" />
              {label}
              <span className="nav-count">{data.counts[id]}</span>
            </button>
          )
        })}

        <div className="side-head">
          <span>Collections</span>
          <button className="icon-btn" aria-label="New collection" onClick={() => setAdding(!adding)}>+</button>
        </div>
        {adding && (
          <form className="inline-form" onSubmit={(e) => void submit(e)}>
            <input className="input small" aria-label="Collection name" placeholder="Collection name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            {error && <p className="error small" role="alert">{error}</p>}
          </form>
        )}
        {data.collections.map((c) => {
          const active = inLibrary && filter.collectionId === c.id
          return (
            <button
              key={c.id}
              className={`nav-item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                onView('library')
                onFilter({ category: 'all', collectionId: c.id, tag: null })
              }}
            >
              <span className="nav-dot" aria-hidden="true" />
              <span className="nav-label">{c.name}</span>
              <span className="nav-count">{c.count}</span>
            </button>
          )
        })}
        <button className={`nav-item${view === 'passwords' ? ' is-active' : ''}`} onClick={() => onView('passwords')}>
          <span className="nav-dot" aria-hidden="true" />
          Passwords
        </button>

        {data.tags.length > 0 && <div className="side-head"><span>Tags</span></div>}
        {data.tags.map((t) => {
          const active = inLibrary && filter.tag === t.name
          return (
            <button
              key={t.name}
              className={`nav-item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                onView('library')
                onFilter({ category: 'all', collectionId: null, tag: t.name })
              }}
            >
              <span className="nav-dot tag-dot" aria-hidden="true" />
              <span className="nav-label">{t.name}</span>
              <span className="nav-count">{t.count}</span>
            </button>
          )
        })}
      </div>

      <div className="storage-card">
        <strong>Local storage</strong>
        <div className="bar" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
          <div style={{ width: `${Math.max(used, 2)}%` }} />
        </div>
        <span className="small">{storage ? `${formatSize(storage.totalBytes)} used · ${storage.items} items` : '…'}</span>
        <button className="dark compact" onClick={onBackup}>Back up now</button>
      </div>
      <button className={`nav-item${view === 'settings' ? ' is-active' : ''}`} onClick={() => onView('settings')}>
        <span className="nav-dot" aria-hidden="true" />
        Settings
      </button>
      <button className="nav-item" onClick={() => void window.cliply.lock()}>
        <span className="nav-dot" aria-hidden="true" />
        Lock
      </button>
    </nav>
  )
}
