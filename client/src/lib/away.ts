const KEPT = 'singularity-never-away'

/** What this tab remembers while someone signs in somewhere else. */
interface Away {
  server: string
  key: string
  /** They were already signed in, and are adding another way in. */
  connecting: boolean
}

export interface Return extends Away {
  ticket: string | null
  problem: string
}

export function leaveFor(url: string, away: Away) {
  sessionStorage.setItem(KEPT, JSON.stringify(away))
  location.assign(url)
}

function read(): Return | null {
  const hash = new URLSearchParams(location.hash.slice(1))
  const ticket = hash.get('arrive')
  const ended = hash.get('sign-in')

  if (!ticket && !ended) return null

  history.replaceState(null, '', location.pathname + location.search)

  try {
    const away = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Away | null

    sessionStorage.removeItem(KEPT)

    return {
      server: away?.server ?? '',
      key: away?.key ?? '',
      connecting: away?.connecting ?? false,
      ticket: away && ticket,
      problem:
        ended === 'cancelled'
          ? away?.connecting
            ? 'No problem, nothing has changed.'
            : 'No problem, you can still sign in another way.'
          : ended || !away
            ? 'That sign-in didn’t work. Try again.'
            : '',
    }
  } catch {
    return null
  }
}

/** How this page was opened, if someone has just come back from signing in somewhere else. */
export const returned = read()
