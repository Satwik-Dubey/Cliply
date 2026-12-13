import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { EntryField, PasswordEntry } from '@shared/types'

type Draft = Pick<PasswordEntry, 'name' | EntryField>

function FieldRow(props: {
  label: string
  value: string
  secret?: boolean
  multiline?: boolean
  onChange: (value: string) => void
  onBlur: () => void
  onCopy?: () => void
}): JSX.Element {
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  const id = `field-${props.label.toLowerCase()}`
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="row-gap">
        {props.multiline ? (
          <textarea id={id} className="input area" rows={3} value={props.value} onChange={(e) => props.onChange(e.target.value)} onBlur={props.onBlur} />
        ) : (
          <input
            id={id}
            className="input grow"
            type={props.secret && !shown ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            onBlur={props.onBlur}
          />
        )}
        {props.secret && <button className="ghost" onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>}
        {props.onCopy && (
          <button
            className="ghost"
            onClick={() => {
              props.onCopy?.()
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
    </div>
  )
}

function EntryDetail(props: {
  entry: PasswordEntry
  parent: PasswordEntry | null
  onSaved: () => void
  onDelete: () => void
  onAddSection: () => void
}): JSX.Element {
  const { entry } = props
  const [draft, setDraft] = useState<Draft>({
    name: entry.name,
    website: entry.website,
    username: entry.username,
    password: entry.password,
    notes: entry.notes
  })
  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))
  const save = (key: keyof Draft) => async (): Promise<void> => {
    if (draft[key] === entry[key]) return
    await window.cliply.updateEntry(entry.id, { [key]: draft[key] })
    props.onSaved()
  }
  const copy = (field: EntryField) => () => void window.cliply.copyEntryField(entry.id, field)

  return (
    <section className="pw-detail" aria-label="Entry details">
      <p className="muted small">{props.parent ? `${props.parent.name} / ${entry.name}` : 'Entry'}</p>
      <input className="input title-input" aria-label="Name" value={draft.name} onChange={(e) => set('name')(e.target.value)} onBlur={() => void save('name')()} />
      <div className="card">
        <FieldRow label="Website" value={draft.website} onChange={set('website')} onBlur={() => void save('website')()} onCopy={copy('website')} />
        <FieldRow label="Username" value={draft.username} onChange={set('username')} onBlur={() => void save('username')()} onCopy={copy('username')} />
        <FieldRow label="Password" secret value={draft.password} onChange={set('password')} onBlur={() => void save('password')()} onCopy={copy('password')} />
        <FieldRow label="Notes" multiline value={draft.notes} onChange={set('notes')} onBlur={() => void save('notes')()} />
      </div>
      <div className="row-gap">
        {!props.parent && <button className="dark" onClick={props.onAddSection}>Add section</button>}
        <button className="ghost" onClick={props.onDelete}>Delete {props.parent ? 'section' : 'entry'}</button>
      </div>
    </section>
  )
}

/** The Passwords collection: entries such as "HDFC Bank", each with sections such as "Net banking". */
export function PasswordsView(): JSX.Element {
  const [entries, setEntries] = useState<PasswordEntry[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [adding, setAdding] = useState<{ parentId: number | null } | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => setEntries(await window.cliply.listEntries()), [])
  useEffect(() => void load(), [load])

  const roots = useMemo(() => entries.filter((e) => e.parentId === null), [entries])
  const selected = entries.find((e) => e.id === selectedId) ?? null
  const parent = selected?.parentId != null ? (entries.find((e) => e.id === selected.parentId) ?? null) : null

  async function create(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!adding) return
    const result = await window.cliply.createEntry(adding.parentId, name)
    if (!result.ok) return setError(result.error)
    setName('')
    setError('')
    setAdding(null)
    await load()
    setSelectedId(result.value)
  }

  async function remove(): Promise<void> {
    if (!selected) return
    const what = selected.parentId === null ? `“${selected.name}” and all its sections` : `“${selected.name}”`
    if (!window.confirm(`Delete ${what}? This cannot be undone.`)) return
    await window.cliply.deleteEntry(selected.id)
    setSelectedId(null)
    await load()
  }

  return (
    <div className="pw">
      <aside className="pw-tree" aria-label="Entries">
        <div className="side-head">
          <span>Passwords</span>
          <button className="icon-btn" aria-label="New entry" onClick={() => setAdding({ parentId: null })}>+</button>
        </div>
        {adding && (
          <form className="inline-form" onSubmit={(e) => void create(e)}>
            <input className="input small" aria-label={adding.parentId ? 'Section name' : 'Entry name'} placeholder={adding.parentId ? 'Section name, for example Net banking' : 'Entry name, for example HDFC Bank'} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            {error && <p className="error small" role="alert">{error}</p>}
          </form>
        )}
        {roots.length === 0 && !adding && (
          <p className="empty">No entries yet. Create one like “HDFC Bank”, then add a section for each login.</p>
        )}
        {roots.map((root) => (
          <div key={root.id}>
            <button className={`nav-item${selectedId === root.id ? ' is-active' : ''}`} onClick={() => setSelectedId(root.id)}>
              <span className="nav-dot" aria-hidden="true" />
              <span className="nav-label">{root.name}</span>
            </button>
            {entries
              .filter((e) => e.parentId === root.id)
              .map((child) => (
                <button key={child.id} className={`nav-item nested${selectedId === child.id ? ' is-active' : ''}`} onClick={() => setSelectedId(child.id)}>
                  <span className="nav-dot" aria-hidden="true" />
                  <span className="nav-label">{child.name}</span>
                </button>
              ))}
          </div>
        ))}
      </aside>
      {selected ? (
        <EntryDetail
          key={selected.id}
          entry={selected}
          parent={parent}
          onSaved={() => void load()}
          onDelete={() => void remove()}
          onAddSection={() => setAdding({ parentId: selected.id })}
        />
      ) : (
        <section className="pw-detail">
          <h1>Passwords</h1>
          <p className="empty">Select an entry to see its sections, or create a new one. Each section has its own username and password, with a copy button for each.</p>
        </section>
      )}
    </div>
  )
}
