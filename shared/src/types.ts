export type IngredientTag = 'onion' | 'garlic' | 'egg' | 'nuts' | 'dairy';

export interface MenuItem {
  id: string;
  name: string;
  aliases: string[];
  price: number;
  category: string;
  contains: IngredientTag[];
  valid_modifiers: string[];
  available: boolean;
}

export type TicketStatus = 'draft' | 'sent' | 'in_progress' | 'ready' | 'closed';

export type TicketItemStatus =
  | 'new'
  | 'acknowledged'
  | 'preparing'
  | 'ready'
  | 'removed'
  | 'cannot_make';

export type TicketEventType =
  | 'sent'
  | 'edited'
  | 'acknowledged'
  | 'cannot_make'
  | 'already_started'
  | 'ready'
  | 'removed';

export interface TicketItem {
  id: string;
  ticket_id: string;
  menu_item_id: string;
  quantity: number;
  modifiers: string[];
  item_status: TicketItemStatus;
  is_changed: boolean;
  change_note: string | null;
}

export interface Ticket {
  id: string;
  table_number: number;
  status: TicketStatus;
  waiter_name: string;
  raw_transcript: string;
  created_at: string;
  updated_at: string;
  revision: number;
  items?: TicketItem[];
}

export interface TicketWithItems extends Ticket {
  items: TicketItem[];
}

export interface TicketEvent {
  id: string;
  ticket_id: string;
  ticket_item_id: string | null;
  type: TicketEventType;
  created_at: string;
}

export interface CreateTicketItemInput {
  menu_item_id: string;
  quantity: number;
  modifiers: string[];
}

export interface CreateTicketPayload {
  table_number: number;
  waiter_name: string;
  raw_transcript: string;
  items: CreateTicketItemInput[];
}

export interface UpdateTicketItemInput {
  id?: string;
  menu_item_id: string;
  quantity: number;
  modifiers: string[];
  item_status?: TicketItemStatus;
  is_changed?: boolean;
  change_note?: string | null;
}

export interface UpdateTicketPayload {
  raw_transcript?: string;
  items: UpdateTicketItemInput[];
  already_started_confirmed?: boolean;
}

export interface UpdateTicketItemStatusPayload {
  item_status: TicketItemStatus;
  acknowledge_removal?: boolean;
}

export interface ToggleMenuAvailabilityPayload {
  available: boolean;
}

export interface OrderLineInput {
  line_id: string;
  menu_item_id: string;
  quantity: number;
  modifiers: string[];
  item_status?: TicketItemStatus;
}

export type ParseOperation =
  | {
      op: 'add_item';
      menu_item_id: string;
      quantity: number;
      modifiers: string[];
    }
  | {
      op: 'update_quantity';
      target: string;
      quantity: number;
    }
  | {
      op: 'remove_item';
      target: string;
    }
  | {
      op: 'add_modifier';
      target: string;
      modifier: string;
    }
  | {
      op: 'remove_modifier';
      target: string;
      modifier: string;
    }
  | {
      op: 'ask_question';
      question: string;
      options: string[];
      ambiguity_type?: 'item' | 'quantity' | 'modifier' | 'general';
    };

export interface UnavailableItemReport {
  requested: string;
  alternatives: string[];
  alternatives_requested?: boolean;
}

export interface UnsupportedModifierReport {
  menu_item_id: string;
  item_name: string;
  modifier: string;
  valid_options: string[];
  quantity?: number;
}

export interface ParseResponse {
  operations: ParseOperation[];
  unavailable: UnavailableItemReport[];
  unknown: string[];
  unsupported_modifiers?: UnsupportedModifierReport[];
  /**
   * The transcript rewritten against the menu: misheard words replaced with the dish or
   * number the waiter meant ("salad dosa" -> "Masala Dosa", "he had" -> "one").
   */
  corrected_transcript?: string;
}

export interface ParseRequestPayload {
  transcript: string;
  table_number: number;
  current_draft_or_ticket: OrderLineInput[];
  use_demo?: boolean;
}

export interface ParseApiResponse extends ParseResponse {
  processed_ms: number;
  provider: 'gemini' | 'deepseek' | 'demo';
  model: string;
}

export interface FewShotExample {
  id: string;
  description: string;
  languages: string[];
  transcript: string;
  current_order: OrderLineInput[];
  menu_overrides?: Record<string, { available: boolean }>;
  expected_output: ParseResponse;
}
