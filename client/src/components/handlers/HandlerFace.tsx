import { createContext, useContext } from 'react'
import { socketAddress } from '../../lib/settings.ts'

/** The address of the world this handler is in, as they typed it. */
export const Host = createContext('')

/** A handler's picture, or the first letter of their name. */
export function HandlerFace({ name, picture, size = 44 }: { name: string; picture: string | null; size?: number }) {
  const server = socketAddress(useContext(Host))?.replace(/^ws/, 'http')
  const style = { width: size, height: size, fontSize: size * 0.45 }

  if (picture && server) return <img className="square handler-face" style={style} src={`${server}pictures/${picture}`} alt="" />

  return (
    <i className="square initial" style={style} aria-hidden="true">
      {[...name][0]}
    </i>
  )
}
