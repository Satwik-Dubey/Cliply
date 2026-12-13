import { useEffect, useState } from 'react'
import type { ImageKind } from '@shared/types'

export function useImage(id: number, kind: ImageKind, enabled = true): string | null {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void window.cliply.getImage(id, kind).then((data) => {
      if (!cancelled) setSrc(data)
    })
    return () => {
      cancelled = true
    }
  }, [id, kind, enabled])
  return src
}
