/** Whether someone has asked for less movement, so nobody's shown on their way through the city. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
