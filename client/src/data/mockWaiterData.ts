import type { TableOrderState } from '../types/waiter';

export const DEMO_UTTERANCE_PRESETS = [
  {
    label: 'One of two dosas without onion, plus a coffee',
    transcript: 'Table six, two masala dosa, one no onion, uh, one filter coffee less sugar',
  },
  {
    label: 'Hindi, Kannada and English, with a correction',
    transcript: 'Ek plain dosa, no wait, two plain dosa, ondu bisibele bath, spicy kam',
  },
  {
    label: 'Which dosa? The app asks',
    transcript: 'Two dosa, one no onion',
  },
  {
    label: 'Jain order, plus a dish not on the menu',
    transcript: 'Ondu BBB jain madri, bina pyaz lehsun, aur ek pizza dena',
  },
  {
    label: 'Change an order already sent',
    transcript: 'Remove the plain dosa and add one idli',
  },
] as const;

export function createEmptyTableState(tableNumber: number): TableOrderState {
  return {
    tableNumber,
    ticketStatus: 'draft',
    revision: 1,
    hasUnsentEdits: false,
    rawTranscript: '',
    processedSeconds: null,
    lines: [],
    question: null,
    unavailableItems: [],
    unknownItems: [],
    unsupportedModifiers: [],
  };
}
