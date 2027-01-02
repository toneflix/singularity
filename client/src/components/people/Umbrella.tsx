import { COLOURS, type Colour } from '@singularity/shared'

/** An open umbrella, big enough to go over someone's face on the map. */
export const Umbrella = ({ colour, size }: { colour: Colour; size: number }) => (
  <svg
    className="umbrella"
    width={size}
    height={size * 0.62}
    viewBox="0 0 64 40"
    stroke="var(--line)"
    strokeWidth="3"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M32 2v5" strokeLinecap="round" />
    <path
      d="M3 34C4 16 16 6 32 6s28 10 29 28c-4-5-10-5-14 0-4-5-11-5-15 0-4-5-11-5-15 0-4-5-10-5-14 0z"
      fill={COLOURS[colour].hex}
    />
    <path d="M32 7c-8 6-14 16-15 26M32 7c8 6 14 16 15 26" fill="none" strokeWidth="1.5" opacity=".55" />
  </svg>
)
