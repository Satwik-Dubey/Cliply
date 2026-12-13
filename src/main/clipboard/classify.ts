import type { ItemType } from '@shared/types'

const COMMON_TLDS = 'com|org|net|io|dev|app|edu|in|co|ai|gov'
const URL_WITH_PROTOCOL = /^https?:\/\/\S+$/i
const WWW_URL = /^www\.\S+\.\S+$/i
const BARE_DOMAIN_WITH_PATH = new RegExp(`^[a-z0-9-]+(\\.[a-z0-9-]+)*\\.(${COMMON_TLDS})(/\\S*)?$`, 'i')
const PATH_LINE = /^(?:~?\/|[A-Za-z]:\\)\S[^\n\t]*$/

const CODE_KEYWORDS =
  /\b(const|let|var|function|def|class|import|from|return|if|else|for|while|public|private|void|int|fn|async|await|print)\b/g

/** True when the text is a single URL or domain-with-path. */
export function isLink(text: string): boolean {
  const t = text.trim()
  if (!t || /\s/.test(t)) return false
  return URL_WITH_PROTOCOL.test(t) || WWW_URL.test(t) || BARE_DOMAIN_WITH_PATH.test(t)
}

/** True when every line looks like an absolute or home-relative file path. */
export function isFilePath(text: string): boolean {
  const lines = text.trim().split('\n')
  return lines.length > 0 && lines.every((line) => PATH_LINE.test(line.trim()))
}

/** A small scoring heuristic. It will not be perfect, so the UI should let users change the type later. */
export function looksLikeCode(text: string): boolean {
  let score = 0
  const keywords = new Set(text.match(CODE_KEYWORDS) ?? [])
  score += Math.min(keywords.size, 3)
  if ((text.match(/^(\s{2,}|\t)\S/gm) ?? []).length >= 2) score += 2
  if (/[;{}]\s*$/m.test(text)) score += 2
  if (/=>|::|->|===|!==/.test(text)) score += 1
  if (/\w\(.*\)/.test(text)) score += 1
  if (/\w+\s*=\s*\S/.test(text)) score += 1
  return score >= 3
}

/** Decide the type of copied text. The first matching rule wins. */
export function classifyText(text: string): ItemType {
  if (isFilePath(text)) return 'file'
  if (isLink(text)) return 'link'
  if (looksLikeCode(text)) return 'code'
  return 'text'
}
