import type { Sky } from '@singularity/shared'
import type { IconName } from '../ui/icons.tsx'

const ICONS: Record<Sky, IconName> = {
  clear: 'sun',
  cloudy: 'cloud',
  windy: 'wind',
  rain: 'drops',
  storm: 'thunder',
  snow: 'flakes',
}

export const skyIcon = (sky: Sky, night: boolean) => (sky === 'clear' && night ? 'moon2' : ICONS[sky])
