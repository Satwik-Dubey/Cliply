/** First-run setup and locked-session screens. Credential operations stay in the main process. */
import { useState, type FormEvent, type ReactNode } from 'react'
import type { AuthResult } from '@shared/types'

const MIN_LENGTH = 8

const RESULT_MESSAGE: Record<Exclude<AuthResult, 'ok'>, string> = {
  wrong: 'That did not work. Check it and try again.',
  wait: 'Too many tries. Wait a few seconds and try again.'
}

function Frame({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className="auth">
      <div className="auth-card">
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
        {children}
      </div>
    </div>
  )
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" {...props} />
    </label>
  )
}

/** First launch: choose a password, then see the recovery key once. */
export function Setup({ onStart, onFinish }: { onStart: () => void; onFinish: () => void }): JSX.Element {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`)
    if (password !== confirm) return setError('The two passwords do not match.')
    setBusy(true)
    onStart()
    try {
      setRecoveryKey((await window.cliply.setupPassword(password)).recoveryKey)
      setError('')
    } catch {
      setError('Something went wrong. Please try again.')
      onFinish()
    } finally {
      setBusy(false)
    }
  }

  if (recoveryKey) {
    // Setup only advances after the user confirms they have stored the one-time recovery key.
    return (
      <Frame>
        <h1>Save your recovery key</h1>
        <p className="muted">
          If you forget your password, this key is the only way back in. Cliply does not keep a copy and cannot recover your data without it.
        </p>
        <p className="recovery" aria-label="Recovery key">{recoveryKey}</p>
        <button
          className="ghost"
          onClick={() => void window.cliply.copyPrivate(recoveryKey).then(() => setCopied(true))}
        >
          {copied ? 'Copied' : 'Copy key'}
        </button>
        <label className="check">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          I saved my recovery key somewhere safe
        </label>
        <button className="dark" disabled={!saved} onClick={onFinish}>Continue</button>
      </Frame>
    )
  }

  return (
    <Frame>
      <h1>Welcome to Cliply</h1>
      <p className="muted">Choose a password. It protects everything Cliply saves, and you enter it each time you open the app.</p>
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Password" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        <Field label="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="dark" disabled={busy}>{busy ? 'Setting up…' : 'Create password'}</button>
      </form>
    </Frame>
  )
}

export function Unlock(): JSX.Element {
  const [recovering, setRecovering] = useState(false)
  const [password, setPassword] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (recovering && newPassword.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters for the new password.`)
    setBusy(true)
    try {
      const result = recovering
        ? await window.cliply.resetWithRecovery(recoveryKey, newPassword)
        : await window.cliply.unlock(password)
      if (result !== 'ok') setError(RESULT_MESSAGE[result])
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame>
      <h1>{recovering ? 'Use your recovery key' : 'Welcome back'}</h1>
      <p className="muted">
        {recovering ? 'Enter the recovery key from setup and choose a new password.' : 'Enter your password to open Cliply.'}
      </p>
      <form onSubmit={(e) => void submit(e)}>
        {recovering ? (
          <>
            <Field label="Recovery key" autoFocus autoComplete="off" spellCheck={false} value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} />
            <Field label="New password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </>
        ) : (
          <Field label="Password" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="dark" disabled={busy}>{recovering ? 'Reset and open' : 'Unlock'}</button>
      </form>
      <button
        className="link"
        onClick={() => {
          setRecovering(!recovering)
          setError('')
        }}
      >
        {recovering ? 'Back to password' : 'Forgot your password?'}
      </button>
      {recovering && (
        <button
          className="link"
          onClick={() => {
            if (
              window.confirm(
                'Start over?\n\nCliply will go back to first-time setup and start empty. Everything saved so far is moved to a "legacy" folder on this computer, not deleted, but it cannot be opened without the old password or recovery key.'
              )
            ) {
              void window.cliply.startOver()
            }
          }}
        >
          I do not have a recovery key. Start over.
        </button>
      )}
    </Frame>
  )
}
