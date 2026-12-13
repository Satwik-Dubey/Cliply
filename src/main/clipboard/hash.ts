import { createHash } from 'node:crypto'

/** SHA-256 hex digest. This is an item's identity, so the same content is stored once. */
export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}
