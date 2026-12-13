import { useState, type FormEvent } from 'react'
import type { Collection, Item, SortKey } from '@shared/types'
import { formatWhen, TYPE_LABEL } from '../format'
import { Thumb } from './Thumb'

function Row(props: { item: Item; active: boolean; checked: boolean; onActive: () => void; onCheck: () => void }): JSX.Element {
  const { item, active, checked, onActive, onCheck } = props
  const title = item.type === 'image' ? 'Screenshot' : (item.contentText ?? '').split('\n')[0]
  return (
    <div className={`item${active ? ' is-selected' : ''}`}>
      <input type="checkbox" aria-label="Select item" checked={checked} onChange={onCheck} />
      <button className="item-main" aria-pressed={active} onClick={onActive}>
        <span className="chip">{TYPE_LABEL[item.type]}</span>
        <span className="item-body">
          <span className="item-title">{title}</span>
          <span className="item-meta">
            {[item.pinned ? 'Pinned' : null, item.sourceApp, formatWhen(item.updatedAt)].filter(Boolean).join(' · ')}
          </span>
        </span>
        {item.type === 'image' && <Thumb id={item.id} />}
      </button>
    </div>
  )
}

interface Props {
  title: string
  subtitle: string
  items: Item[]
  hasFilter: boolean
  activeId: number | null
  selectedIds: Set<number>
  sort: SortKey
  search: string
  paused: boolean
  collections: Collection[]
  collectionActions: { rename: (name: string) => Promise<string | null>; remove: () => void } | null
  onSort: (sort: SortKey) => void
  onSearch: (value: string) => void
  onActive: (id: number) => void
  onToggle: (id: number) => void
  onClearSelection: () => void
  onTogglePause: () => void
  onBulkDelete: () => void
  onBulkAdd: (collectionId: number) => void
}

export function ItemList(p: Props): JSX.Element {
  const selected = p.selectedIds.size
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState('')
  const [renameError, setRenameError] = useState('')

  async function submitRename(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await p.collectionActions?.rename(draft)
    if (problem) return setRenameError(problem)
    setRenaming(false)
    setRenameError('')
  }
  return (
    <main className="list">
      <header className="list-head">
        <div>
          {renaming ? (
            <form onSubmit={(e) => void submitRename(e)}>
              <input className="input title-input" aria-label="Collection name" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)} />
              {renameError && <p className="error small" role="alert">{renameError}</p>}
            </form>
          ) : (
            <h1>{p.title}</h1>
          )}
          <p className="muted">{p.subtitle}</p>
        </div>
        <div className="row-gap">
          {p.collectionActions && (
            <>
              <button className="ghost" onClick={() => { setDraft(p.title); setRenaming(true) }}>Rename</button>
              <button className="ghost" onClick={p.collectionActions.remove}>Delete collection</button>
            </>
          )}
          <button className={`ghost${p.paused ? ' is-on' : ''}`} aria-pressed={p.paused} onClick={p.onTogglePause}>
            {p.paused ? 'Resume capture' : 'Pause capture'}
          </button>
        </div>
      </header>

      <div className="row-gap">
        <input className="input pill-input" type="search" aria-label="Search copied text" placeholder="Search copied text" value={p.search} onChange={(e) => p.onSearch(e.target.value)} />
        <select className="ghost" aria-label="Sort" value={p.sort} onChange={(e) => p.onSort(e.target.value as SortKey)}>
          <option value="recent">Most recent</option>
          <option value="oldest">Oldest</option>
          <option value="app">Source app</option>
        </select>
      </div>

      {selected > 0 && (
        <div className="bulk" role="region" aria-label="Selected items">
          <strong>{selected} selected</strong>
          {p.collections.length > 0 && (
            <select
              className="ghost"
              aria-label="Add selected to collection"
              value=""
              onChange={(e) => e.target.value && p.onBulkAdd(Number(e.target.value))}
            >
              <option value="">Add to collection…</option>
              {p.collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          <button className="ghost" onClick={p.onBulkDelete}>Delete</button>
          <button className="link" onClick={p.onClearSelection}>Clear</button>
        </div>
      )}

      {p.items.length === 0 ? (
        <p className="empty">
          {p.search
            ? `Nothing matches “${p.search}”.`
            : p.hasFilter
              ? 'Nothing here yet.'
              : 'Nothing saved yet. Copy some text or take a screenshot and it will show up here.'}
        </p>
      ) : (
        <div className="items">
          {p.items.map((item) => (
            <Row
              key={item.id}
              item={item}
              active={item.id === p.activeId}
              checked={p.selectedIds.has(item.id)}
              onActive={() => p.onActive(item.id)}
              onCheck={() => p.onToggle(item.id)}
            />
          ))}
        </div>
      )}
    </main>
  )
}
