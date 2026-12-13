import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { PasswordEntry } from '@shared/types'

interface CustomField {
  id: string
  label: string
  value: string
  secret?: boolean
}

const PRESET_FIELDS: { label: string; secret?: boolean }[] = [
  { label: 'Username' },
  { label: 'Password', secret: true },
  { label: 'PIN', secret: true },
  { label: 'Email' },
  { label: 'Notes' }
]

function buildInitialFields(entry: PasswordEntry): CustomField[] {
  const fields: CustomField[] = []

  // Migrate legacy username/password columns if present on older entries
  if (entry.username) {
    fields.push({ id: 'legacy-username', label: 'Username', value: entry.username })
  }
  if (entry.password) {
    fields.push({ id: 'legacy-password', label: 'Password', value: entry.password, secret: true })
  }

  const raw = entry.notes.trim()
  if (!raw) return fields

  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      for (let i = 0; i < parsed.length; i++) {
        const f = parsed[i]
        if (typeof f === 'object' && f !== null) {
          fields.push({
            id: typeof f.id === 'string' && f.id ? f.id : `cf-${i}`,
            label: typeof f.label === 'string' ? f.label : 'Field',
            value: typeof f.value === 'string' ? f.value : '',
            secret: Boolean(f.secret)
          })
        }
      }
      return fields
    }
  } catch {
    /* Legacy plain-text notes fall through below */
  }

  fields.push({ id: 'legacy-notes', label: 'Notes', value: entry.notes })
  return fields
}

const serializeCustomFields = (fields: CustomField[]): string =>
  fields.length === 0 ? '' : JSON.stringify(fields)

function FieldRow(props: {
  id: string
  label: string
  value: string
  secret?: boolean
  placeholder?: string
  onChange: (value: string) => void
  onBlur: () => void
  onCopy?: () => void
  onRemove?: () => void
}): JSX.Element {
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="row-gap">
        <input
          id={props.id}
          className="input grow"
          type={props.secret && !shown ? 'password' : 'text'}
          placeholder={props.placeholder}
          autoComplete="off"
          spellCheck={false}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onBlur={props.onBlur}
        />
        {props.secret && (
          <button type="button" className="ghost" onClick={() => setShown(!shown)}>
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
        {props.onCopy && (
          <button
            type="button"
            className={`ghost${copied ? ' is-copied' : ''}`}
            onClick={() => {
              props.onCopy?.()
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        {props.onRemove && (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${props.label}`}
            title="Remove field"
            onClick={props.onRemove}
          >
            ×
          </button>
        )}
      </div>
    </div>
  )
}

function EntryDetail(props: {
  entry: PasswordEntry
  onSaved: () => void
  onDelete: () => void
}): JSX.Element {
  const { entry } = props
  const [name, setName] = useState(entry.name)
  const [website, setWebsite] = useState(entry.website)
  const [customFields, setCustomFields] = useState<CustomField[]>(() => buildInitialFields(entry))
  const [addingField, setAddingField] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newSecret, setNewSecret] = useState(false)

  const saveName = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === entry.name) {
      setName(entry.name)
      return
    }
    await window.cliply.updateEntry(entry.id, { name: trimmed })
    props.onSaved()
  }

  const saveWebsite = async (): Promise<void> => {
    if (website === entry.website) return
    await window.cliply.updateEntry(entry.id, { website })
    props.onSaved()
  }

  const persistCustomFields = async (next: CustomField[]): Promise<void> => {
    const encoded = serializeCustomFields(next)
    const needsLegacyClear = entry.username !== '' || entry.password !== ''
    if (encoded === entry.notes && !needsLegacyClear) return
    await window.cliply.updateEntry(entry.id, {
      notes: encoded,
      ...(needsLegacyClear ? { username: '', password: '' } : {})
    })
    props.onSaved()
  }

  const appendField = async (label: string, secret: boolean): Promise<void> => {
    const cleanLabel = label.trim()
    if (!cleanLabel) return
    const next: CustomField[] = [
      ...customFields,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label: cleanLabel, value: '', secret }
    ]
    setCustomFields(next)
    setNewLabel('')
    setNewSecret(false)
    setAddingField(false)
    await persistCustomFields(next)
  }

  const handleAddSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    await appendField(newLabel, newSecret)
  }

  const updateCustomValue = (id: string, value: string): void => {
    setCustomFields((prev) => prev.map((f) => (f.id === id ? { ...f, value } : f)))
  }

  const removeCustomField = async (id: string): Promise<void> => {
    const next = customFields.filter((f) => f.id !== id)
    setCustomFields(next)
    await persistCustomFields(next)
  }

  return (
    <section className="pw-detail" aria-label="Entry details">
      <input
        className="input title-input"
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => void saveName()}
      />
      <div className="card">
        <FieldRow
          id="field-website"
          label="Website"
          placeholder="https://example.com"
          value={website}
          onChange={setWebsite}
          onBlur={() => void saveWebsite()}
          onCopy={() => void window.cliply.copyEntryField(entry.id, 'website')}
        />

        {customFields.map((field) => (
          <FieldRow
            key={field.id}
            id={`field-${field.id}`}
            label={field.label}
            secret={field.secret}
            value={field.value}
            onChange={(value) => updateCustomValue(field.id, value)}
            onBlur={() => void persistCustomFields(customFields)}
            onCopy={() => {
              if (field.value) void window.cliply.copyPrivate(field.value)
            }}
            onRemove={() => void removeCustomField(field.id)}
          />
        ))}

        {addingField ? (
          <form className="add-field-box stack" onSubmit={(e) => void handleAddSubmit(e)}>
            <div className="chips">
              {PRESET_FIELDS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="preset-pill"
                  onClick={() => void appendField(preset.label, Boolean(preset.secret))}
                >
                  + {preset.label}
                </button>
              ))}
            </div>
            <div className="row-gap">
              <input
                className="input small grow"
                aria-label="Custom field name"
                placeholder="Or type a custom field name (e.g. Customer ID, Recovery code)"
                autoFocus
                value={newLabel}
                onChange={(e) => {
                  const val = e.target.value
                  setNewLabel(val)
                  if (/pass|pin|secret|token|key/i.test(val)) setNewSecret(true)
                }}
              />
              <label className="check small">
                <input type="checkbox" checked={newSecret} onChange={(e) => setNewSecret(e.target.checked)} />
                Mask
              </label>
              <button type="submit" className="dark compact">Add</button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setAddingField(false)
                  setNewLabel('')
                  setNewSecret(false)
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="pw-card-actions">
            <button type="button" className="dark compact" onClick={() => setAddingField(true)}>
              + Add field
            </button>
          </div>
        )}
      </div>

      <div className="row-gap">
        <button type="button" className="ghost danger-ghost" onClick={props.onDelete}>
          Delete entry
        </button>
      </div>
    </section>
  )
}

export function PasswordsView(): JSX.Element {
  const [entries, setEntries] = useState<PasswordEntry[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => setEntries(await window.cliply.listEntries()), [])
  useEffect(() => void load(), [load])

  const items = useMemo(() => entries.filter((e) => e.parentId === null), [entries])
  const selected = items.find((e) => e.id === selectedId) ?? null

  async function create(event: FormEvent): Promise<void> {
    event.preventDefault()
    const result = await window.cliply.createEntry(null, name)
    if (!result.ok) return setError(result.error)
    setName('')
    setError('')
    setAdding(false)
    await load()
    setSelectedId(result.value)
  }

  async function remove(): Promise<void> {
    if (!selected) return
    if (!window.confirm(`Delete “${selected.name}”? This cannot be undone.`)) return
    await window.cliply.deleteEntry(selected.id)
    setSelectedId(null)
    await load()
  }

  return (
    <div className="pw">
      <aside className="pw-tree" aria-label="Entries">
        <div className="side-head">
          <span>Passwords</span>
          <button
            className="icon-btn accent"
            aria-label="New entry"
            title="New entry"
            onClick={() => {
              setAdding((v) => !v)
              setError('')
            }}
          >
            +
          </button>
        </div>
        {adding && (
          <form className="inline-form" onSubmit={(e) => void create(e)}>
            <input
              className="input small"
              aria-label="Entry name"
              placeholder="Entry name (e.g. Google)"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {error && <p className="error small" role="alert">{error}</p>}
          </form>
        )}
        {items.length === 0 && !adding && (
          <p className="empty">No entries yet. Click + to save a login.</p>
        )}
        {items.map((item) => (
          <button
            key={item.id}
            className={`nav-item${selectedId === item.id ? ' is-active' : ''}`}
            onClick={() => setSelectedId(item.id)}
          >
            <span className="nav-dot" aria-hidden="true" />
            <span className="nav-label">{item.name}</span>
          </button>
        ))}
      </aside>
      {selected ? (
        <EntryDetail
          key={selected.id}
          entry={selected}
          onSaved={() => void load()}
          onDelete={() => void remove()}
        />
      ) : (
        <section className="pw-detail">
          <h1>Passwords</h1>
          <p className="empty">Select an entry to view its credentials, or click + to create a new one.</p>
        </section>
      )}
    </div>
  )
}