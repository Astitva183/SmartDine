import type {
  TicketItemStatus,
  TicketStatus,
  UnavailableItemReport,
  UnsupportedModifierReport,
} from '@smartdine/shared';

export type MicState = 'idle' | 'listening' | 'thinking' | 'asking' | 'error';

export type LineChangeMarker = 'none' | 'new' | 'changed' | 'removed';

export interface WaiterOrderLine {
  lineId: string;
  menuItemId: string;
  quantity: number;
  modifiers: string[];
  itemStatus: TicketItemStatus;
  changeMarker: LineChangeMarker;
  changeNote?: string;
}

export interface QuestionState {
  question: string;
  options: string[];
  ambiguityType?: 'item' | 'quantity' | 'modifier' | 'general';
}

export interface ClarificationSession {
  tableNumber: number;
  originalTranscript: string;
  baseLines: WaiterOrderLine[];
  answers: Array<{ question: string; answer: string }>;
}

export interface KitchenToast {
  id: string;
  tableNumber: number;
  itemName: string;
  status: TicketItemStatus;
  message: string;
  isMenuBroadcast?: boolean;
}

export interface AlreadyStartedPrompt {
  lineId: string;
  dishName: string;
  actionLabel: string;
  pendingAction: () => void;
}

export interface TableOrderState {
  tableNumber: number;
  ticketStatus: TicketStatus;
  revision: number;
  hasUnsentEdits: boolean;
  alreadyStartedConfirmed?: boolean;
  rawTranscript: string;
  processedSeconds: number | null;
  lines: WaiterOrderLine[];
  question: QuestionState | null;
  unavailableItems: UnavailableItemReport[];
  unknownItems: string[];
  unsupportedModifiers?: UnsupportedModifierReport[];
}
