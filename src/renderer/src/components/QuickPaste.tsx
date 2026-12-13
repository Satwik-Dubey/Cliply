import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Item } from '@shared/types'
import { TYPE_LABEL } from '../format'
import { Thumb } from './Thumb'

/** The small popup opened by the quick paste shortcut. */
export function QuickPaste(): JSX.Element {
  const [items, setItems] = useState<Item[]>([])
  const [search, setSearch] = useState('')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async (query: string) => {
    try {
      const list = await window.cliply.listItems({ category: 'all', sort: 'recent', collectionId: null, tag: null, search: query })
      setItems(list.slice(0, 9))
    } catch {
      setItems([])
    }
    setIndex(0)
  }, [])

  useEffect(() => void load(search), [search, load])
  useEffect(
    () =>
      window.cliply.onQuickShown(() => {
        setSearch('')
        void load('')
        input.current?.focus()
      }),
    [load]
  )

  const paste = (item: Item | undefined): void => {
    if (item) void window.cliply.pasteItem(item.id)
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') void window.cliply.hideQuick()
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIndex((i) => Math.min(i + 1, items.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') paste(items[index])
    else if ((event.metaKey || event.ctrlKey) && /^[1-9]$/.test(event.key)) {
      event.preventDefault()
      paste(items[Number(event.key) - 1])
    }
  }

  return (
    <div className="quick" onKeyDown={onKeyDown}>
      <input ref={input} className="input pill-input" aria-label="Search history" placeholder="Search recent items" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="quick-list" role="listbox" aria-label="Recent items">
        {items.length === 0 && <p className="empty">Nothing found.</p>}
        {items.map((item, i) => (
          <button key={item.id} role="option" aria-selected={i === index} className={`item-main quick-row${i === index ? ' is-selected' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => paste(item)}>
            <span className="key">{i + 1}</span>
            <span className="item-body">
              <span className="item-title">{item.type === 'image' ? 'Screenshot' : (item.contentText ?? '').split('\n')[0]}</span>
              <span className="item-meta">{[TYPE_LABEL[item.type], item.sourceApp].filter(Boolean).join(' · ')}</span>
            </span>
            {item.type === 'image' && <Thumb id={item.id} />}
          </button>
        ))}
      </div>
      <p className="muted small">Enter pastes into the previous app · Esc closes · {navigator.userAgent.includes('Mac') ? 'Cmd' : 'Ctrl'}+1 to 9 picks directly</p>
    </div>
  )
}
