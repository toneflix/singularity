/** A problem worth explaining to the person who asked. */
export class Sorry extends Error {}

/** What to tell someone when something didn't work. Anything unexpected is logged. */
export function explain(e: unknown) {
  if (e instanceof Sorry) return e.message

  console.error(e)

  return 'Something went wrong on our side. Try again in a moment.'
}
