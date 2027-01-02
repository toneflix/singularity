import type { FellowList, FellowPage } from '@singularity/shared'

export type FellowPages = Partial<Record<FellowList, FellowPage>>

/** Adds another page to what's already there, or starts again from the first one. */
export function withPage(pages: FellowPages, page: FellowPage): FellowPages {
  const before = page.after ? pages[page.list] : undefined

  if (page.after && (before?.next !== page.after || before.search !== page.search)) return pages

  return { ...pages, [page.list]: { ...page, handlers: [...(before?.handlers ?? []), ...page.handlers] } }
}
