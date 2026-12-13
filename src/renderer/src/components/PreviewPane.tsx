import { useEffect, useState, type FormEvent } from 'react'
import type { Collection, Item, ItemType } from '@shared/types'
import { formatSize, formatWhen, TYPE_LABEL } from '../format'
import { useImage } from '../useImage'

function FullImage({ id }: { id: number }): JSX.Element | null {
  const src = useImage(id, 'full')
  return src ? <img className="preview-image" src={src} alt="Copied screenshot" /> : null
}

const EDITABLE_TYPES: ItemType[] = ['text', 'link', 'code', 'file']

interface Props {
  item: Item | null
  collections: Collection[]
  onChanged: () => void
}

/** Detail view for the selected capture, including actions and editable metadata. */
export function PreviewPane({ item, collections, onChanged }: Props): JSX.Element {
  const [copied, setCopied] = useState(false)
  const [tag, setTag] = useState('')

  useEffect(() => {
    setCopied(false)
    setTag('')
  }, [item?.id])

  if (!item) {
    return (
      <aside className="preview">
        <h2>Preview</h2>
        <p className="empty">Select an item to see it in full.</p>
      </aside>
    )
  }

  const api = window.cliply
  // Refresh the selected item and related counts after a metadata or delete action.
  const run = async (action: () => Promise<unknown>): Promise<void> => {
    await action()
    onChanged()
  }

  async function copy(): Promise<void> {
    await api.copyItem(item!.id)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  async function addTag(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!tag.trim()) return
    setTag('')
    await run(() => api.addTag(item!.id, tag))
  }

  async function remove(): Promise<void> {
    if (window.confirm('Delete this item? This cannot be undone.')) await run(() => api.deleteItems([item!.id]))
  }

  return (
    <aside className="preview">
      <h2>Preview</h2>
      {item.type === 'image' ? <FullImage id={item.id} /> : <pre className="preview-text">{item.contentText}</pre>}
      <div>
        <strong>{TYPE_LABEL[item.type]}</strong>
        <p className="muted small">
          {[item.sourceApp, formatWhen(item.updatedAt), formatSize(item.sizeBytes), item.useCount ? `Copied back ${item.useCount}×` : null].filter(Boolean).join(' · ')}
        </p>
      </div>

      <button className="dark" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy to clipboard'}</button>
      <button className="ghost" onClick={() => void api.pasteItem(item.id)}>Paste into previous app</button>
      <div className="row-gap">
        <button className="ghost grow" onClick={() => void api.exportItem(item.id)}>Export</button>
        <button className="ghost grow" onClick={() => void run(() => api.setPinned(item.id, !item.pinned))}>{item.pinned ? 'Unpin' : 'Pin'}</button>
        <button className="ghost grow" onClick={() => void remove()}>Delete</button>
      </div>

      {EDITABLE_TYPES.includes(item.type) && (
        <label className="field">
          <span>Type</span>
          <select className="ghost" value={item.type} onChange={(e) => void run(() => api.setType(item.id, e.target.value as ItemType))}>
            {EDITABLE_TYPES.map((t) => (
              <option key={t} value={t}>{TYPE_LABEL[t]}</option>
            ))}
          </select>
        </label>
      )}

      <div className="field">
        <span>Tags</span>
        <div className="chips">
          {item.tags.map((t) => (
            <span className="chip tag" key={t}>
              {t}
              <button aria-label={`Remove tag ${t}`} onClick={() => void run(() => api.removeTag(item.id, t))}>×</button>
            </span>
          ))}
        </div>
        <form onSubmit={(e) => void addTag(e)}>
          <input className="input small" aria-label="Add a tag" placeholder="Add a tag" value={tag} onChange={(e) => setTag(e.target.value)} />
        </form>
      </div>

      {/* {collections.length > 0 && (
        <fieldset className="field">
          <legend>Collections</legend>
          {collections.map((c) => (
            <label className="check" key={c.id}>
              <input
                type="checkbox"
                checked={item.collectionIds.includes(c.id)}
                onChange={(e) => void run(() => api.setCollectionMembership([item.id], c.id, e.target.checked))}
              />
              {c.name}
            </label>
          ))}
        </fieldset>
      )} */}
    </aside>
  )
}
