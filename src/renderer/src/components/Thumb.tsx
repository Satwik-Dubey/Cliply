import { useImage } from '../useImage'

export function Thumb({ id }: { id: number }): JSX.Element {
  const src = useImage(id, 'thumb')
  return src ? <img className="thumb" src={src} alt="" /> : <span className="thumb" />
}
