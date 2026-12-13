import type { Settings, ThemeMode } from '@shared/types'
import type { Db } from './index'

export const DEFAULT_SETTINGS: Settings = {
  retentionDays: 0,
  autoLockMinutes: 30,
  storageWarnGb: 5,
  screenshotDir: '',
  theme: 'dark'
}

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

const normalizeTheme = (value: unknown, fallback: ThemeMode): ThemeMode =>
  value === 'light' || value === 'dark' || value === 'system' ? value : fallback

function sanitize(patch: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {}
  if (patch.retentionDays !== undefined) out.retentionDays = clampInt(patch.retentionDays, 0, 3650, 0)
  if (patch.autoLockMinutes !== undefined) out.autoLockMinutes = clampInt(patch.autoLockMinutes, 0, 1440, 30)
  if (patch.storageWarnGb !== undefined) out.storageWarnGb = clampInt(patch.storageWarnGb, 1, 1000, 5)
  if (patch.screenshotDir !== undefined) out.screenshotDir = String(patch.screenshotDir).slice(0, 1000)
  if (patch.theme !== undefined) out.theme = normalizeTheme(patch.theme, DEFAULT_SETTINGS.theme)
  return out
}

export function getSettings(db: Db): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const stored: Record<string, string> = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  return {
    retentionDays: clampInt(stored.retentionDays, 0, 3650, DEFAULT_SETTINGS.retentionDays),
    autoLockMinutes: clampInt(stored.autoLockMinutes, 0, 1440, DEFAULT_SETTINGS.autoLockMinutes),
    storageWarnGb: clampInt(stored.storageWarnGb, 1, 1000, DEFAULT_SETTINGS.storageWarnGb),
    screenshotDir: stored.screenshotDir ?? DEFAULT_SETTINGS.screenshotDir,
    theme: normalizeTheme(stored.theme, DEFAULT_SETTINGS.theme)
  }
}

export function updateSettings(db: Db, patch: Partial<Settings>): Settings {
  const clean = sanitize(patch)
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  db.transaction(() => {
    for (const [key, value] of Object.entries(clean)) stmt.run(key, String(value))
  })()
  return getSettings(db)
}