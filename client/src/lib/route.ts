import { useSyncExternalStore } from 'react'

const listen = (changed: () => void) => {
  addEventListener('popstate', changed)

  return () => removeEventListener('popstate', changed)
}

/** The address of the page that's open. */
export const usePath = () => useSyncExternalStore(listen, () => location.pathname)

export function goTo(path: string) {
  if (path === location.pathname) return

  history.pushState(null, '', path)
  dispatchEvent(new PopStateEvent('popstate'))
}

export const ADMIN_PATH = '/admin'

/** The parts of an address inside the admin area, or null outside it. */
export function adminParts(path: string) {
  const [first, ...rest] = path.split('/').filter(Boolean)

  return `/${first}` === ADMIN_PATH ? rest.map(decodeURIComponent) : null
}
