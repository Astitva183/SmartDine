import { ORDER_STAGES, type Bill, type MenuItem, type OrderStage, type OrderView, type TicketWithItems } from '@smartdine/shared';

/** Restaurant food in India: 5% GST, split as 2.5% CGST and 2.5% SGST. */
export const GST_RATE = 0.05;

export type DinerTicket = TicketWithItems & {
  source?: 'staff' | 'diner_ai';
  session_id?: string | null;
  order_code?: string | null;
  order_note?: string;
  served_at?: string | null;
  closed_at?: string | null;
};

const billable = (t: DinerTicket) => t.items.filter((i) => i.item_status !== 'removed' && i.item_status !== 'cannot_make');

export function orderCodeFor(ticket: Pick<DinerTicket, 'id' | 'table_number' | 'order_code'>) {
  return ticket.order_code || `SD-${String(ticket.table_number).padStart(2, '0')}-${ticket.id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeBill(ticket: DinerTicket, menuById: Map<string, MenuItem>, restaurant: string, now = new Date()): Bill {
  // Same dish with different notes is one bill line
  const byDish = new Map<string, { quantity: number }>();
  for (const i of billable(ticket)) {
    const row = byDish.get(i.menu_item_id) ?? { quantity: 0 };
    row.quantity += i.quantity;
    byDish.set(i.menu_item_id, row);
  }
  const lines = [...byDish.entries()].map(([id, { quantity }]) => {
    const item = menuById.get(id);
    const unit = item?.price ?? 0;
    return { menu_item_id: id, name: item?.name ?? id, quantity, unit_price: unit, amount: unit * quantity };
  });
  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  const cgst = round2((subtotal * GST_RATE) / 2);
  const sgst = round2((subtotal * GST_RATE) / 2);
  const exact = subtotal + cgst + sgst;
  const total = Math.round(exact);
  return {
    ticket_id: ticket.id,
    bill_number: orderCodeFor(ticket),
    table_number: ticket.table_number,
    restaurant,
    issued_at: now.toISOString(),
    lines,
    subtotal,
    cgst,
    sgst,
    round_off: round2(total - exact),
    total,
    gst_rate_percent: GST_RATE * 100,
  };
}

/** Typical minutes from the kitchen picking a dish up to the pass. */
function prepMinutes(item: MenuItem | undefined) {
  if (!item) return 6;
  const c = item.category.toLowerCase();
  if (/beverage|drink/.test(c)) return 3;
  if (/sweet|dessert/.test(c)) return 2;
  if (/dosa/.test(c)) return 8;
  if (/idli|vada/.test(c)) return 4;
  return 7;
}

export function orderStage(ticket: DinerTicket): OrderStage {
  if (ticket.served_at) return 'served';
  if (ticket.status === 'closed') return 'closed';
  if (ticket.status === 'ready') return 'ready';
  if (ticket.status === 'in_progress') return 'preparing';
  return 'placed';
}

/**
 * A rough wait: the slowest dish still cooking, plus a minute for every three more,
 * less the time already passed. Shown to diners as an estimate, never a promise.
 */
export function estimateMinutes(ticket: DinerTicket, menuById: Map<string, MenuItem>, now = Date.now()): number | null {
  const cooking = billable(ticket).filter((i) => i.item_status !== 'ready');
  if (cooking.length === 0 || ticket.served_at || ticket.status === 'closed') return null;
  const slowest = Math.max(...cooking.map((i) => prepMinutes(menuById.get(i.menu_item_id))));
  const extra = Math.floor(cooking.reduce((n, i) => n + i.quantity, 0) / 3);
  const updatedMs = new Date(ticket.updated_at || ticket.created_at).getTime();
  const elapsed = Number.isFinite(updatedMs) ? (now - updatedMs) / 60000 : 0;
  return Math.max(1, Math.round(slowest + extra - Math.max(0, elapsed)));
}

export function toOrderView(ticket: DinerTicket, menuById: Map<string, MenuItem>, hasFeedback: boolean, now = Date.now()): OrderView {
  const stage = orderStage(ticket);
  return {
    ticket_id: ticket.id,
    order_code: orderCodeFor(ticket),
    table_number: ticket.table_number,
    stage,
    stage_index: stage === 'closed' ? ORDER_STAGES.length - 1 : ORDER_STAGES.indexOf(stage),
    placed_at: ticket.created_at,
    estimate_minutes: estimateMinutes(ticket, menuById, now),
    items: ticket.items
      .filter((i) => i.item_status !== 'removed')
      .map((i) => ({
        id: i.id,
        menu_item_id: i.menu_item_id,
        name: menuById.get(i.menu_item_id)?.name ?? i.menu_item_id,
        quantity: i.quantity,
        modifiers: i.modifiers,
        status: i.item_status,
        unit_price: menuById.get(i.menu_item_id)?.price ?? 0,
      })),
    note: ticket.order_note ?? '',
    has_feedback: hasFeedback,
  };
}
