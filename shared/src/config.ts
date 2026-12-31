/**
 * Central product and UI threshold configuration.
 * Timer thresholds are kept here so both views and tests share one source of truth.
 */
export const SMARTDINE_CONFIG = {
  restaurantName: 'Namma Darshini',
  currencySymbol: '₹',
  supportedLanguages: ['Kannada', 'Hindi', 'English'] as const,
  sttLanguageHints: ['en-IN', 'hi-IN', 'kn-IN'] as const,
  defaultSttLanguageHint: 'en-IN' as const,
  /** Kitchen ticket timer thresholds in minutes */
  ticketTimerThresholds: {
    amberAfterMinutes: 5,
    redAfterMinutes: 10,
  },
  /** Dietary modifiers that require explicit chef acknowledgement */
  protectedModifiers: [
    'no onion',
    'no garlic',
    'no egg',
    'no nuts',
    'no dairy',
    'jain',
    'vegan',
    'allergy',
  ] as const,
  /** How many dining tables the restaurant has: tables 1..tableCount each get a QR code */
  tableCount: 30,
} as const;

export function isProtectedModifier(modifier: string): boolean {
  const normalized = modifier.trim().toLowerCase();
  return SMARTDINE_CONFIG.protectedModifiers.some(
    (protectedMod) => normalized === protectedMod || normalized.includes(protectedMod)
  );
}
