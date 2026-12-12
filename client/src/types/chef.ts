import type { TicketItemStatus, TicketStatus } from '@smartdine/shared';

export type ChefTab = 'tickets' | 'menu';

export type ChefLineChangeMarker = 'none' | 'new' | 'changed' | 'removed';

export interface ChefTicketItem {
  id: string;
  menuItemId: string;
  quantity: number;
  modifiers: string[];
  itemStatus: TicketItemStatus;
  changeMarker: ChefLineChangeMarker;
  changeNote?: string | null;
  removalAcknowledged?: boolean;
}

export interface ChefTicket {
  id: string;
  tableNumber: number;
  waiterName: string;
  status: TicketStatus;
  revision: number;
  createdAtMs: number;
  updatedAtMs: number;
  hasUnacknowledgedChanges: boolean;
  items: ChefTicketItem[];
}
