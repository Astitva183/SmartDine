export const SD_COLORS = {
  charcoal: '#24231F',
  charcoalDeep: '#1B1A17',
  espresso: '#33312B',
  espressoElevated: '#3D3A33',
  espressoBorder: '#4F4B42',
  terracotta: '#D97745',
  terracottaHover: '#C46433',
  terracottaSoft: '#F7E8DF',
  cream: '#F5F0E7',
  creamCard: '#FDFBF7',
  creamRecessed: '#EDE5D8',
  creamBorder: '#E2DACD',
  creamMuted: '#C8C1B4',
  inkMuted: '#5E5A50',
  brickRed: '#B94A48',
  brickRedDark: '#9B3937',
  sageGreen: '#43866B',
  sageGreenDark: '#366E57',
} as const;

export const SD_SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  touchMin: 48,
  touchHero: 56,
} as const;

export const SD_RADII = {
  sm: '0.5rem',
  md: '0.75rem',
  lg: '1rem',
  xl: '1.5rem',
  pill: '9999px',
} as const;

export const SD_BREAKPOINTS = {
  mobileSm: 360,
  mobile: 440,
  tablet: 768,
  desktop: 1280,
  kdsWide: 1536,
} as const;

export const SD_MOTION = {
  /** 120-180ms micro-interactions (button taps, toggles, chips) */
  micro: { duration: 0.15, ease: 'easeOut' as const },
  /** 180-250ms sheets, drawers, modals, alerts */
  dialog: { duration: 0.21, ease: [0.22, 1, 0.36, 1] as const },
  /** 200-280ms card entrances & ticket status updates */
  card: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
  /** 250-350ms route / view transitions */
  page: { duration: 0.26, ease: [0.22, 1, 0.36, 1] as const },
} as const;
