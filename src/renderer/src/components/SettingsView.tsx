import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Insights, PlatformInfo, Settings, StorageStats } from '@shared/types'
import { formatSize, TYPE_LABEL } from '../format'
import { applyTheme, type Theme } from '../theme'

const MIN_LENGTH = 8
const THEMES = [['dark', 'Dark'], ['light', 'Light'], ['system', 'Match system']] as const
const RETENTION = [[0, 'Keep forever'], [30, 'Delete after 30 days'], [90, 'Delete after 90 days'], [180, 'Delete after 6 months'], [365, 'Delete after 1 year']] as const
const AUTO_LOCK = [[0, 'Never'], [5, 'After 5 minutes'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour']] as const
const CLEAR = [[7, 'a week'], [30, '30 days'], [90, '90 days'], [365, 'a year']] as const

const shortcutLabel = (accelerator: string, platform: string): string =>
  accelerator.replace('CommandOrControl', platform === 'darwin' ? 'Cmd' : 'Ctrl').replace(/\+/g, ' + ')

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="card section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

export function SettingsView({ onDataChanged }: { onDataChanged: () => void }): JSX.Element {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [storage, setStorage] = useState<StorageStats | null>(null)
  const [insights, setInsights] = useState<Insights | null>(null)
  const [platform, setPlatform] = useState<PlatformInfo | null>(null)
  const [message, setMessage] = useState('')

  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [pwMessage, setPwMessage] = useState('')
  const [keyPw, setKeyPw] = useState('')
  const [newKey, setNewKey] = useState<string | null>(null)
  const [clearDays, setClearDays] = useState<number>(90)

  const load = useCallback(async () => {
    const api = window.cliply
    const [s, st, ins, p] = await Promise.all([api.getSettings(), api.storageStats(), api.insights(), api.platformInfo()])
    setSettings(s)
    setStorage(st)
    setInsights(ins)
    setPlatform(p)
  }, [])
  useEffect(() => void load(), [load])

  if (!settings || !storage || !insights || !platform) return <main className="settings" />

  const update = async (patch: Partial<Settings>): Promise<void> => {
    const next = await window.cliply.updateSettings(patch)
    setSettings(next)
    applyTheme(next.theme)
    await load()
    onDataChanged()
  }

  async function changePassword(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (newPw.length < MIN_LENGTH) return setPwMessage(`Use at least ${MIN_LENGTH} characters.`)
    if (newPw !== confirmPw) return setPwMessage('The new passwords do not match.')
    const result = await window.cliply.changePassword(oldPw, newPw)
    if (result === 'ok') {
      setOldPw('')
      setNewPw('')
      setConfirmPw('')
    }
    setPwMessage(result === 'ok' ? 'Password changed.' : result === 'wait' ? 'Too many tries. Wait a few seconds.' : 'The current password is not right.')
  }

  async function makeKey(event: FormEvent): Promise<void> {
    event.preventDefault()
    const key = await window.cliply.newRecoveryKey(keyPw)
    setKeyPw('')
    if (key) setNewKey(key)
    else setPwMessage('The password is not right.')
  }

  const warnPercent = Math.min(100, Math.round((storage.totalBytes / storage.warnBytes) * 100))
  const folder = settings.screenshotDir || platform.defaultScreenshotDir

  return (
    <main className="settings">
      <h1>Settings</h1>

      <Section title="Appearance">
        <label className="field">
          <span>Theme</span>
          <select
            className="ghost"
            value={settings.theme}
            onChange={(e) => {
              const theme = e.target.value as Theme
              applyTheme(theme)
              void update({ theme })
            }}
          >
            {THEMES.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="App password">
        <form className="stack" onSubmit={(e) => void changePassword(e)}>
          <input className="input" type="password" aria-label="Current password" placeholder="Current password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
          <input className="input" type="password" aria-label="New password" placeholder="New password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          <input className="input" type="password" aria-label="Confirm new password" placeholder="Confirm new password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
          <div className="row-gap">
            <button className="dark compact">Change password</button>
            {pwMessage && <span className="muted small" role="status">{pwMessage}</span>}
          </div>
        </form>
        <p className="muted small">If you forget your password, the recovery key from setup is the only way back in. Your data cannot be recovered without one of the two.</p>
        <form className="row-gap" onSubmit={(e) => void makeKey(e)}>
          <input className="input grow" type="password" aria-label="Password to confirm" placeholder="Password, to create a new recovery key" value={keyPw} onChange={(e) => setKeyPw(e.target.value)} />
          <button className="ghost">New recovery key</button>
        </form>
        {newKey && (
          <div>
            <p className="recovery">{newKey}</p>
            <p className="muted small">Save this now. The old recovery key no longer works, and this one will not be shown again.</p>
            <button className="ghost" onClick={() => void window.cliply.copyPrivate(newKey)}>Copy key</button>{' '}
            <button className="link" onClick={() => setNewKey(null)}>Done</button>
          </div>
        )}
      </Section>

      <Section title="Security">
        <label className="field">
          <span>Lock Cliply when the computer is idle</span>
          <select className="ghost" value={settings.autoLockMinutes} onChange={(e) => void update({ autoLockMinutes: Number(e.target.value) })}>
            {AUTO_LOCK.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="muted small">Cliply also locks when the screen locks. While it is locked, nothing is captured.</p>
      </Section>

      <Section title="Capture">
        <p className="small"><strong>Screenshot folder:</strong> <span className="muted">{folder}</span></p>
        <div className="row-gap">
          <button className="ghost" onClick={() => void window.cliply.chooseScreenshotDir().then((dir) => { if (dir) void update({ screenshotDir: dir }) })}>Choose folder</button>
          {settings.screenshotDir && <button className="ghost" onClick={() => void update({ screenshotDir: '' })}>Use default</button>}
        </div>
        <label className="check">
          <input type="checkbox" checked={platform.openAtLogin} onChange={(e) => void window.cliply.setOpenAtLogin(e.target.checked).then(load)} />
          Open Cliply when I log in (you still enter your password to start capturing)
        </label>
        <p className="muted small">
          Open Cliply: {shortcutLabel(platform.shortcuts.openApp, platform.platform)} · Quick paste: {shortcutLabel(platform.shortcuts.quickPaste, platform.platform)}
        </p>
      </Section>

      <Section title="Storage and cleanup">
        <div className="bar" role="progressbar" aria-valuenow={warnPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
          <div style={{ width: `${Math.max(warnPercent, 2)}%` }} />
        </div>
        <p className="muted small">
          {formatSize(storage.totalBytes)} used by {storage.items} items · warning at {formatSize(storage.warnBytes)}
          {storage.totalBytes >= storage.warnBytes && ' · over the limit, consider cleaning up'}
        </p>
        <label className="field">
          <span>Automatic cleanup (pinned items are never removed)</span>
          <select
            className="ghost"
            value={settings.retentionDays}
            onChange={(e) => {
              const days = Number(e.target.value)
              if (days === 0 || window.confirm(`Items older than ${days} days will be deleted now and then every day. Pinned items stay. Continue?`)) void update({ retentionDays: days })
            }}
          >
            {RETENTION.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="row-gap">
          <span className="small">Clear everything older than</span>
          <select className="ghost" aria-label="Clear older than" value={clearDays} onChange={(e) => setClearDays(Number(e.target.value))}>
            {CLEAR.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button
            className="ghost"
            onClick={() => {
              if (!window.confirm(`Delete every unpinned item older than ${clearDays} days? This cannot be undone.`)) return
              void window.cliply.clearOlderThan(clearDays).then((n) => {
                setMessage(`Deleted ${n} item${n === 1 ? '' : 's'}.`)
                void load()
                onDataChanged()
              })
            }}
          >
            Clear
          </button>
          {message && <span className="muted small" role="status">{message}</span>}
        </div>
      </Section>

      <Section title="Backup">
        <p className="muted small">A backup is encrypted. Restoring it needs the password it was made with.</p>
        <div className="row-gap">
          <button className="dark compact" onClick={() => void window.cliply.exportBackup().then((ok) => ok && setMessage('Backup saved.'))}>Export backup</button>
          <button className="ghost" onClick={() => void window.cliply.restoreBackup()}>Restore backup</button>
        </div>
      </Section>

      <Section title="Insights">
        <p className="small">{insights.neverUsedCount} of {storage.items} items have never been copied back out.</p>
        <div className="insights">
          <div>
            <strong className="small">Most used</strong>
            {insights.mostUsed.length === 0 && <p className="muted small">Nothing yet.</p>}
            <ul>
              {insights.mostUsed.map((i) => (
                <li key={i.id}><span className="muted">{TYPE_LABEL[i.type]} · {i.useCount}×</span> {i.type === 'image' ? 'Screenshot' : (i.contentText ?? '').slice(0, 60)}</li>
              ))}
            </ul>
          </div>
          <div>
            <strong className="small">Oldest and never used</strong>
            {insights.oldestNeverUsed.length === 0 && <p className="muted small">Nothing yet.</p>}
            <ul>
              {insights.oldestNeverUsed.map((i) => (
                <li key={i.id}><span className="muted">{TYPE_LABEL[i.type]}</span> {i.type === 'image' ? 'Screenshot' : (i.contentText ?? '').slice(0, 60)}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>
    </main>
  )
}