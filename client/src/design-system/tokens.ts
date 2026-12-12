/**
 * JS mirror of tokens.css for places that need raw values (motion, canvas, inline styles).
 */
export const SD_COLORS = {
  ink: '#0F2A1D',
  ink2: '#3D5247',
  ink3: '#5A6C62',
  steel: '#E8ECE8',
  steel2: '#DCE2DD',
  steel3: '#C3CCC5',
  paper: '#FBFCFA',
  leaf: '#1E7A46',
  leafDeep: '#145A33',
  leafTint: '#DCEFE2',
  turmeric: '#F4B400',
  turmericDeep: '#C98F00',
  turmericTint: '#FDF1C7',
  kumkum: '#C8243A',
  kumkumDeep: '#9E1A2C',
  kumkumTint: '#FBE3E6',
  chalkBoard: '#1F3A2F',
  chalkBoard2: '#284838',
  chalkLine: '#3B5C4B',
  chalk: '#EEF2EA',
  chalkMuted: '#A9BDB1',
} as const;

export const SD_BREAKPOINTS = {
  mobileSm: 360,
  mobile: 440,
  tablet: 768,
  desktop: 1280,
  kdsWide: 1536,
} as const;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const SD_MOTION = {
  /** Taps, toggles, chips */
  micro: { duration: 0.16, ease: EASE_OUT },
  /** Sheets, dialogs, alerts */
  dialog: { duration: 0.28, ease: EASE_OUT },
  /** Rows and slips entering or changing */
  card: { duration: 0.32, ease: EASE_OUT },
  /** Route changes */
  page: { duration: 0.36, ease: EASE_OUT },
  /** Physical things: knobs, pills sliding under tabs, stamps */
  spring: { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.8 },
  /** A paper slip swinging on the kitchen rail */
  swing: { type: 'spring' as const, stiffness: 140, damping: 9, mass: 0.9 },
  /** Bottom sheets */
  sheet: { type: 'spring' as const, stiffness: 380, damping: 36 },
} as const;
