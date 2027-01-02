const read = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** Who runs this website and sells its plans. Set when the client is built, see docs/DEPLOY.md. */
export const OPERATOR = {
  name: read(import.meta.env.VITE_LEGAL_NAME),
  address: read(import.meta.env.VITE_LEGAL_ADDRESS),
  email: read(import.meta.env.VITE_CONTACT_EMAIL),
  /** Whose law the terms follow, such as "Ireland" or "England and Wales". */
  law: read(import.meta.env.VITE_LEGAL_COUNTRY),
}
