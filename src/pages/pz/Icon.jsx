// A picture cut from one of the two generated sheets: 32px item icons, 64px build-menu icons.
import { createContext, useContext } from 'react'
import icons from '../../data/pz/icons.png'
import builds from '../../data/pz/builds.png'

export const EngineContext = createContext(null)
export const useEngine = () => useContext(EngineContext)

export default function Icon({ id, size }) {
  const { data, I, name } = useEngine()
  const it = I[id]
  const at = it?.a ?? it?.b
  if (at == null) return <span className="ic none" style={{ width: size, height: size, fontSize: size * 0.6 }}>{name(id)[0] || '?'}</span>
  const isBuild = it.a == null
  return (
    <span className={isBuild ? 'ic' : 'ic px'} aria-hidden="true" style={{
      width: size, height: size,
      backgroundImage: `url(${isBuild ? builds : icons})`,
      backgroundSize: `${data.cols * size}px ${(isBuild ? data.brows : data.rows) * size}px`,
      backgroundPosition: `-${(at % data.cols) * size}px -${Math.floor(at / data.cols) * size}px`,
    }} />
  )
}
