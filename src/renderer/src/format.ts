const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

/** "Today 10:42", "Yesterday", or "8 Dec". */
export function formatWhen(timestamp: number, now = new Date()): string {
  const date = new Date(timestamp)
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const dayMs = 24 * 60 * 60 * 1000
  if (timestamp >= startOfToday) return `Today ${time.format(date)}`
  if (timestamp >= startOfToday - dayMs) return 'Yesterday'
  return day.format(date)
}

export function formatSize(bytes: number | null): string {
  if (bytes === null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const TYPE_LABEL = {
  text: 'Text',
  link: 'Link',
  code: 'Code',
  image: 'Screenshot',
  file: 'File'
} as const
