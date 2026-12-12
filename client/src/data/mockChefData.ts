import seedMenuJson from '../../../data/seed_menu.json';
import type { MenuItem } from '@smartdine/shared';
import type { ChefTicket } from '../types/chef';

export const CHEF_CANONICAL_MENU: MenuItem[] = seedMenuJson as MenuItem[];

export function createInitialChefTickets(nowMs: number = Date.now()): ChefTicket[] {
  return [
    {
      id: 'ticket-t2',
      tableNumber: 2,
      waiterName: 'Karthik',
      status: 'in_progress',
      revision: 1,
      // 11 minutes old -> triggers RED/Late threshold (>10 min)
      createdAtMs: nowMs - 11 * 60 * 1000 - 15 * 1000,
      updatedAtMs: nowMs - 11 * 60 * 1000 - 15 * 1000,
      hasUnacknowledgedChanges: false,
      items: [
        {
          id: 't2-item-1',
          menuItemId: 'masala_dosa',
          quantity: 1,
          modifiers: ['no onion'],
          itemStatus: 'acknowledged',
          changeMarker: 'none',
        },
        {
          id: 't2-item-2',
          menuItemId: 'tea',
          quantity: 2,
          modifiers: ['less sugar'],
          itemStatus: 'preparing',
          changeMarker: 'none',
        },
      ],
    },
    {
      id: 'ticket-t6',
      tableNumber: 6,
      waiterName: 'Priya',
      status: 'in_progress',
      revision: 2,
      // 6 minutes old -> triggers AMBER/Getting long threshold (5-10 min)
      createdAtMs: nowMs - 6 * 60 * 1000 - 20 * 1000,
      updatedAtMs: nowMs - 45 * 1000,
      hasUnacknowledgedChanges: true,
      items: [
        {
          id: 't6-item-1',
          menuItemId: 'bisi_bele_bath',
          quantity: 1,
          modifiers: ['no garlic', 'less spicy'],
          itemStatus: 'new',
          changeMarker: 'changed',
          changeNote: 'Added no garlic',
        },
        {
          id: 't6-item-2',
          menuItemId: 'medu_vada',
          quantity: 2,
          modifiers: ['no onion'],
          itemStatus: 'new',
          changeMarker: 'new',
        },
        {
          id: 't6-item-3',
          menuItemId: 'plain_dosa',
          quantity: 1,
          modifiers: [],
          itemStatus: 'removed',
          changeMarker: 'removed',
          removalAcknowledged: false,
        },
      ],
    },
    {
      id: 'ticket-t3',
      tableNumber: 3,
      waiterName: 'Arjun',
      status: 'sent',
      revision: 1,
      // 1.5 minutes old -> NEUTRAL/On time (<5 min)
      createdAtMs: nowMs - 90 * 1000,
      updatedAtMs: nowMs - 90 * 1000,
      hasUnacknowledgedChanges: false,
      items: [
        {
          id: 't3-item-1',
          menuItemId: 'rava_idli',
          quantity: 1,
          modifiers: ['no nuts'],
          itemStatus: 'new',
          changeMarker: 'none',
        },
        {
          id: 't3-item-2',
          menuItemId: 'idli_vada',
          quantity: 2,
          modifiers: ['sambar dip'],
          itemStatus: 'new',
          changeMarker: 'none',
        },
        {
          id: 't3-item-3',
          menuItemId: 'badam_milk',
          quantity: 1,
          modifiers: ['less sugar'],
          itemStatus: 'new',
          changeMarker: 'none',
        },
      ],
    },
  ];
}

export function createMockIncomingTicket(seq: number, nowMs: number = Date.now()): ChefTicket {
  const tableNum = ((seq + 3) % 8) + 1;
  return {
    id: `ticket-sim-${nowMs}`,
    tableNumber: tableNum,
    waiterName: seq % 2 === 0 ? 'Priya' : 'Karthik',
    status: 'sent',
    revision: 1,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    hasUnacknowledgedChanges: false,
    items: [
      {
        id: `sim-item-1-${nowMs}`,
        menuItemId: 'masala_dosa',
        quantity: 2,
        modifiers: ['jain', 'extra crispy'],
        itemStatus: 'new',
        changeMarker: 'none',
      },
      {
        id: `sim-item-2-${nowMs}`,
        menuItemId: 'khara_pongal',
        quantity: 1,
        modifiers: ['extra ghee'],
        itemStatus: 'new',
        changeMarker: 'none',
      },
    ],
  };
}
