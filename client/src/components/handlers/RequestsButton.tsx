import { FELLOW_WORDS } from '@singularity/shared'
import { Button } from '../ui/bits.tsx'

/** The button on the map for requests that need an answer. */
export const RequestsButton = ({ requests, onClick }: { requests: number; onClick: () => void }) => (
  <Button main icon="eye" onClick={onClick}>
    {requests === 1 ? `A ${FELLOW_WORDS.request}` : `${requests} ${FELLOW_WORDS.request}s`}
  </Button>
)
