import { randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CartLine,
  DinerLanguage,
  DinerPreferences,
  InsightsReport,
  MenuItem,
  ServiceRequest,
  ServiceRequestKind,
  TableSession,
} from '@smartdine/shared';
import { HttpError, type TicketRepository } from './repository.js';
import { computeBill, type DinerTicket } from '../diner/billing.js';

/** Name shown on kitchen tickets that diners placed through the assistant. */
export const AI_ORDER_TAKER = 'SmartDine AI';

const MIGRATION_HINT = 'Run supabase/migrations/002_diner_ai_ordering.sql in the Supabase SQL editor.';

/** Postgres "relation does not exist" / "column does not exist": the migration has not run. */
function wrap(error: { message: string; code?: string } | null, what: string): never | void {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703' || /does not exist|schema cache/i.test(error.message)) {
    throw new HttpError(503, `${what}: the diner tables are missing. ${MIGRATION_HINT}`, 'MIGRATION_REQUIRED');
  }
  throw new Error(`${what}: ${error.message}`);
}

export interface DiningTable {
  table_number: number;
  label: string;
  qr_token: string;
  active: boolean;
}

export interface StoredMessage {
  role: 'diner' | 'assistant';
  content: string;
  language: string;
  intent: string | null;
  recommended: string[];
  via: 'text' | 'voice' | 'chip';
  created_at?: string;
}

export class DinerRepository {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly tickets: TicketRepository
  ) {}

  /* ------------------------------ tables ------------------------------ */

  async getTable(tableNumber: number): Promise<DiningTable | null> {
    const { data, error } = await this.supabase.from('dining_tables').select('*').eq('table_number', tableNumber).maybeSingle();
    wrap(error, 'Failed to load table');
    return (data as DiningTable | null) ?? null;
  }

  async listTables(): Promise<DiningTable[]> {
    const { data, error } = await this.supabase.from('dining_tables').select('*').order('table_number', { ascending: true });
    wrap(error, 'Failed to list tables');
    return (data ?? []) as DiningTable[];
  }

  /* ----------------------------- sessions ----------------------------- */

  async getSession(id: string): Promise<TableSession | null> {
    const { data, error } = await this.supabase.from('table_sessions').select('*').eq('id', id).maybeSingle();
    wrap(error, 'Failed to load session');
    return (data as TableSession | null) ?? null;
  }

  async findLiveSession(tableNumber: number): Promise<TableSession | null> {
    const { data, error } = await this.supabase
      .from('table_sessions')
      .select('*')
      .eq('table_number', tableNumber)
      .in('status', ['open', 'ordered'])
      .limit(1);
    wrap(error, 'Failed to look up table session');
    return ((data ?? [])[0] as TableSession | undefined) ?? null;
  }

  /** Everyone who scans the same table joins the same session and cart. */
  async openSession(tableNumber: number, language: DinerLanguage | undefined): Promise<{ session: TableSession; joined: boolean }> {
    const live = await this.findLiveSession(tableNumber);
    if (live) return { session: live, joined: true };
    const { data, error } = await this.supabase
      .from('table_sessions')
      .insert({ table_number: tableNumber, language: language ?? 'en', status: 'open', cart: [], preferences: {} })
      .select('*')
      .single();
    if (error?.code === '23505') {
      // Someone at the same table got there first
      const again = await this.findLiveSession(tableNumber);
      if (again) return { session: again, joined: true };
    }
    wrap(error, 'Failed to start table session');
    return { session: data as TableSession, joined: false };
  }

  async updateSession(
    id: string,
    patch: Partial<Pick<TableSession, 'language' | 'cart' | 'order_note' | 'preferences' | 'status' | 'ticket_id'>> & { closed_at?: string }
  ): Promise<TableSession> {
    const { data, error } = await this.supabase.from('table_sessions').update(patch).eq('id', id).select('*').single();
    wrap(error, 'Failed to update session');
    if (!data) throw new HttpError(404, 'Session not found.');
    return data as TableSession;
  }

  /* ------------------------------ messages ---------------------------- */

  async addMessages(sessionId: string, messages: StoredMessage[]): Promise<void> {
    const { error } = await this.supabase.from('assistant_messages').insert(messages.map((m) => ({ session_id: sessionId, ...m })));
    wrap(error, 'Failed to save conversation');
  }

  async clearMessages(sessionId: string): Promise<void> {
    const { error } = await this.supabase.from('assistant_messages').delete().eq('session_id', sessionId);
    wrap(error, 'Failed to clear the conversation');
  }

  async recentMessages(sessionId: string, limit = 10): Promise<StoredMessage[]> {
    const { data, error } = await this.supabase
      .from('assistant_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(limit);
    wrap(error, 'Failed to load conversation');
    return ((data ?? []) as StoredMessage[]).reverse();
  }

  /* ------------------------------- orders ----------------------------- */

  async getTicket(ticketId: string): Promise<DinerTicket | null> {
    return (await this.tickets.getTicketById(ticketId)) as DinerTicket | null;
  }

  /** The table's active kitchen ticket, whoever placed it. */
  private async activeTicketForTable(tableNumber: number): Promise<DinerTicket | null> {
    const { data, error } = await this.supabase
      .from('tickets')
      .select('id')
      .eq('table_number', tableNumber)
      .in('status', ['sent', 'in_progress', 'ready'])
      .limit(1);
    wrap(error, 'Failed to look up active ticket');
    const id = (data ?? [])[0]?.id as string | undefined;
    return id ? this.getTicket(id) : null;
  }

  /**
   * Sends the cart to the kitchen. The first order creates the ticket; a later round
   * ("one more coffee") is added to the same ticket and shows as NEW on the kitchen display.
   */
  async placeOrder(session: TableSession): Promise<{ ticket: DinerTicket; added_to_existing: boolean }> {
    if (session.status === 'closed') throw new HttpError(409, 'This table session is closed. Scan the table QR again.', 'SESSION_CLOSED');
    if (session.cart.length === 0) throw new HttpError(400, 'The cart is empty.', 'EMPTY_CART');

    const lines = session.cart.map((l) => ({ menu_item_id: l.menu_item_id, quantity: l.quantity, modifiers: l.modifiers }));
    const note = session.order_note.trim();
    let ticket: DinerTicket | null = null;
    let addedToExisting = false;

    const existing =
      (session.ticket_id ? await this.getTicket(session.ticket_id) : null) ?? (await this.activeTicketForTable(session.table_number));

    if (existing && existing.status !== 'closed') {
      ticket = (await this.tickets.updateTicket(existing.id, {
        raw_transcript: [existing.raw_transcript, note && `Diner note: ${note}`].filter(Boolean).join(' · ').slice(0, 2000),
        items: [
          ...existing.items.map((i) => ({
            id: i.id,
            menu_item_id: i.menu_item_id,
            quantity: i.quantity,
            modifiers: i.modifiers,
            item_status: i.item_status,
          })),
          ...lines,
        ],
      })) as DinerTicket;
      if (note) {
        const mergedNote = [existing.order_note, note].filter(Boolean).join(' · ').slice(0, 250);
        const { error: noteErr } = await this.supabase
          .from('tickets')
          .update({ order_note: mergedNote })
          .eq('id', ticket.id);
        wrap(noteErr, 'Failed to save order note');
        ticket = { ...ticket, order_note: mergedNote };
      }
      addedToExisting = true;
    } else {
      ticket = (await this.tickets.createTicket({
        table_number: session.table_number,
        waiter_name: AI_ORDER_TAKER,
        raw_transcript: note ? `Diner note: ${note}` : '',
        items: lines,
      })) as DinerTicket;
      const code = `SD-${String(session.table_number).padStart(2, '0')}-${randomInt(1000, 10000)}`;
      const { error } = await this.supabase
        .from('tickets')
        .update({ source: 'diner_ai', session_id: session.id, order_code: code, order_note: note })
        .eq('id', ticket.id);
      wrap(error, 'Failed to tag the order');
      ticket = { ...ticket, source: 'diner_ai', session_id: session.id, order_code: code, order_note: note };
    }

    await this.updateSession(session.id, { cart: [], order_note: '', status: 'ordered', ticket_id: ticket.id });
    return { ticket, added_to_existing: addedToExisting };
  }

  /** Average SmartDine feedback rating, shown beside the restaurant's reviews. */
  async ratingSummary(): Promise<{ average: number | null; count: number }> {
    const { data, error } = await this.supabase.from('feedback').select('rating').limit(2000);
    wrap(error, 'Failed to load ratings');
    const ratings = ((data ?? []) as Array<{ rating: number }>).map((r) => r.rating);
    if (!ratings.length) return { average: null, count: 0 };
    return { average: Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10, count: ratings.length };
  }

  async markServed(ticketId: string): Promise<DinerTicket> {
    const { error } = await this.supabase.from('tickets').update({ served_at: new Date().toISOString() }).eq('id', ticketId);
    wrap(error, 'Failed to mark the order served');
    const t = await this.getTicket(ticketId);
    if (!t) throw new HttpError(404, 'Order not found.');
    return t;
  }

  /** Called when staff close a ticket: the table's session ends with it. */
  async onTicketClosed(ticketId: string): Promise<void> {
    const now = new Date().toISOString();
    const { error } = await this.supabase.from('tickets').update({ closed_at: now }).eq('id', ticketId);
    if (error) return; // Older schema: nothing to record
    const { data } = await this.supabase.from('table_sessions').select('id').eq('ticket_id', ticketId).in('status', ['open', 'ordered']);
    await Promise.all(
      (data ?? []).map((row) => this.updateSession(row.id as string, { status: 'closed', closed_at: now }))
    );
  }

  /* ------------------------------ feedback ---------------------------- */

  async hasFeedback(ticketId: string): Promise<boolean> {
    const { data, error } = await this.supabase.from('feedback').select('id').eq('ticket_id', ticketId).limit(1);
    if (error) return false;
    return (data ?? []).length > 0;
  }

  async addFeedback(input: { ticket_id: string; session_id: string | null; rating: number; comment: string; language: string }) {
    const { data, error } = await this.supabase.from('feedback').insert(input).select('*').single();
    if (error?.code === '23505') throw new HttpError(409, 'Feedback for this order is already saved.', 'FEEDBACK_EXISTS');
    wrap(error, 'Failed to save feedback');
    return data;
  }

  /* -------------------------- service requests ------------------------ */

  async createServiceRequest(input: { table_number: number; session_id: string | null; kind: ServiceRequestKind; note: string }): Promise<ServiceRequest> {
    // One open request of a kind per table: tapping "water" twice does not call twice
    const { data: open, error: openErr } = await this.supabase
      .from('service_requests')
      .select('*')
      .eq('table_number', input.table_number)
      .eq('kind', input.kind)
      .in('status', ['open', 'acknowledged'])
      .limit(1);
    wrap(openErr, 'Failed to check service requests');
    if ((open ?? []).length) return open![0] as ServiceRequest;

    const { data, error } = await this.supabase.from('service_requests').insert({ ...input, status: 'open' }).select('*').single();
    wrap(error, 'Failed to call staff');
    return data as ServiceRequest;
  }

  async listServiceRequests(status: Array<ServiceRequest['status']>): Promise<ServiceRequest[]> {
    const { data, error } = await this.supabase
      .from('service_requests')
      .select('*')
      .in('status', status)
      .order('created_at', { ascending: true });
    wrap(error, 'Failed to list service requests');
    return (data ?? []) as ServiceRequest[];
  }

  async updateServiceRequest(id: string, status: 'acknowledged' | 'done'): Promise<ServiceRequest> {
    const { data, error } = await this.supabase.from('service_requests').update({ status }).eq('id', id).select('*').single();
    if (!data && !error) throw new HttpError(404, 'Service request not found.');
    if (error && /not found|0 rows/i.test(error.message)) throw new HttpError(404, 'Service request not found.');
    wrap(error, 'Failed to update service request');
    return data as ServiceRequest;
  }

  /* ------------------------------- loyalty ---------------------------- */

  /**
   * Opt in with explicit WhatsApp consent. Points: 1 per ₹10 of the bill, once per order.
   */
  async optInLoyalty(input: { phone: string; name: string; ticket: DinerTicket | null; menuById: Map<string, MenuItem>; restaurant: string }) {
    const { data: existing, error: getErr } = await this.supabase.from('loyalty_members').select('*').eq('phone', input.phone).maybeSingle();
    wrap(getErr, 'Failed to load loyalty member');
    const now = new Date().toISOString();
    let member = existing as { phone: string; points: number; visits: number; whatsapp_opt_in: boolean } | null;
    if (!member) {
      const { data, error } = await this.supabase
        .from('loyalty_members')
        .insert({ phone: input.phone, name: input.name, whatsapp_opt_in: true, consent_at: now, points: 0, visits: 0 })
        .select('*')
        .single();
      wrap(error, 'Failed to join loyalty');
      member = data as typeof member;
    } else if (!member.whatsapp_opt_in) {
      const { error: optErr } = await this.supabase
        .from('loyalty_members')
        .update({ whatsapp_opt_in: true, consent_at: now })
        .eq('phone', input.phone);
      wrap(optErr, 'Failed to update loyalty consent');
      member = { ...member, whatsapp_opt_in: true };
    }

    let pointsThisOrder = 0;
    if (input.ticket) {
      const { data: link, error: linkQueryErr } = await this.supabase
        .from('loyalty_links')
        .select('ticket_id')
        .eq('ticket_id', input.ticket.id)
        .maybeSingle();
      wrap(linkQueryErr, 'Failed to check loyalty link');
      if (!link) {
        pointsThisOrder = Math.floor(computeBill(input.ticket, input.menuById, input.restaurant).total / 10);
        const { error: linkErr } = await this.supabase
          .from('loyalty_links')
          .insert({ ticket_id: input.ticket.id, phone: input.phone, points_awarded: pointsThisOrder });
        wrap(linkErr, 'Failed to link order to loyalty');
        const next = { points: member!.points + pointsThisOrder, visits: member!.visits + 1 };
        const { error: ptsErr } = await this.supabase
          .from('loyalty_members')
          .update(next)
          .eq('phone', input.phone);
        wrap(ptsErr, 'Failed to award loyalty points');
        member = { ...member!, ...next };
      }
    }
    return { member: member!, pointsThisOrder };
  }

  /* ------------------------------- insights --------------------------- */

  async insights(days: number, menuById: Map<string, MenuItem>, restaurant: string, now = new Date()): Promise<InsightsReport> {
    const since = new Date(now.getTime() - days * 86_400_000).toISOString();
    const gte = <T>(table: string) =>
      this.supabase.from(table).select('*').gte('created_at', since).then(({ data, error }) => {
        wrap(error, `Failed to read ${table}`);
        return (data ?? []) as T[];
      });

    const [tickets, feedback, messages, sessions, requests] = await Promise.all([
      gte<DinerTicket>('tickets'),
      gte<{ rating: number; comment: string; created_at: string }>('feedback'),
      gte<StoredMessage & { session_id: string }>('assistant_messages'),
      gte<{ id: string; ticket_id: string | null }>('table_sessions'),
      this.listServiceRequests(['open', 'acknowledged']),
    ]);

    const ids = tickets.map((t) => t.id);
    let items: DinerTicket['items'] = [];
    if (ids.length) {
      const { data, error } = await this.supabase.from('ticket_items').select('*').in('ticket_id', ids);
      wrap(error, 'Failed to read ticket items');
      items = (data ?? []) as DinerTicket['items'];
    }
    const itemsByTicket = new Map<string, DinerTicket['items']>();
    for (const i of items) itemsByTicket.set(i.ticket_id, [...(itemsByTicket.get(i.ticket_id) ?? []), i]);

    let revenue = 0;
    const dishes = new Map<string, { quantity: number; revenue: number }>();
    const hours = new Map<number, number>();
    for (const t of tickets) {
      const full = { ...t, items: itemsByTicket.get(t.id) ?? [] };
      revenue += computeBill(full, menuById, restaurant).subtotal;
      const h = new Date(t.created_at).getHours();
      hours.set(h, (hours.get(h) ?? 0) + 1);
      for (const i of full.items) {
        if (i.item_status === 'removed' || i.item_status === 'cannot_make') continue;
        const d = dishes.get(i.menu_item_id) ?? { quantity: 0, revenue: 0 };
        d.quantity += i.quantity;
        d.revenue += (menuById.get(i.menu_item_id)?.price ?? 0) * i.quantity;
        dishes.set(i.menu_item_id, d);
      }
    }

    const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } as InsightsReport['rating']['distribution'];
    for (const f of feedback) distribution[String(f.rating) as keyof typeof distribution] += 1;

    const intents: Record<string, number> = {};
    const languages: Record<string, number> = {};
    const recommended = new Map<string, number>();
    const talked = new Set<string>();
    for (const m of messages) {
      if (m.role === 'diner') {
        talked.add(m.session_id);
        languages[m.language] = (languages[m.language] ?? 0) + 1;
      } else {
        if (m.intent) intents[m.intent] = (intents[m.intent] ?? 0) + 1;
        for (const r of m.recommended ?? []) recommended.set(r, (recommended.get(r) ?? 0) + 1);
      }
    }
    const ordered = sessions.filter((s) => talked.has(s.id) && s.ticket_id).length;

    let loyaltyMembers = 0;
    const { data: members, error: memErr } = await this.supabase.from('loyalty_members').select('phone');
    if (!memErr) loyaltyMembers = (members ?? []).length;

    const name = (id: string) => menuById.get(id)?.name ?? id;
    return {
      range_days: days,
      orders: tickets.length,
      diner_orders: tickets.filter((t) => t.source === 'diner_ai').length,
      revenue,
      average_order_value: tickets.length ? Math.round(revenue / tickets.length) : 0,
      top_dishes: [...dishes.entries()]
        .sort((a, b) => b[1].quantity - a[1].quantity)
        .slice(0, 8)
        .map(([id, d]) => ({ menu_item_id: id, name: name(id), ...d })),
      rating: {
        average: feedback.length ? Math.round((feedback.reduce((n, f) => n + f.rating, 0) / feedback.length) * 10) / 10 : null,
        count: feedback.length,
        distribution,
      },
      recent_comments: feedback
        .filter((f) => f.comment.trim())
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 6)
        .map(({ rating, comment, created_at }) => ({ rating, comment, created_at })),
      assistant: {
        conversations: talked.size,
        messages: messages.length,
        intents,
        languages,
        most_recommended: [...recommended.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([id, times]) => ({ menu_item_id: id, name: name(id), times })),
        conversion_rate: talked.size ? Math.round((ordered / talked.size) * 100) / 100 : null,
      },
      busiest_hours: [...hours.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([hour, orders]) => ({ hour, orders })),
      open_service_requests: requests.length,
      loyalty_members: loyaltyMembers,
    };
  }
}

export type { CartLine, DinerPreferences };
