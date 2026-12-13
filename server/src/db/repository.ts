import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isProtectedModifier,
  type CreateTicketPayload,
  type MenuItem,
  type Ticket,
  type TicketEventType,
  type TicketItem,
  type TicketStatus,
  type TicketWithItems,
  type UpdateTicketItemInput,
  type UpdateTicketItemStatusPayload,
  type UpdateTicketPayload,
} from '@smartdine/shared';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
  }
}

function sameModifiers(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const normA = a.map((m) => m.trim().toLowerCase()).sort();
  const normB = b.map((m) => m.trim().toLowerCase()).sort();
  return normA.every((val, idx) => val === normB[idx]);
}

function diffTicketItem(prev: TicketItem, incoming: UpdateTicketItemInput) {
  const isRemoved = incoming.item_status === 'removed';
  const becameRemoved = isRemoved && prev.item_status !== 'removed';
  const qtyChanged = prev.quantity !== incoming.quantity;
  const modsChanged = !sameModifiers(prev.modifiers, incoming.modifiers);
  const hasChanges = becameRemoved || qtyChanged || modsChanged;
  const prevModsLower = new Set(prev.modifiers.map((m) => m.trim().toLowerCase()));
  const addedProtectedMod = incoming.modifiers.some(
    (m) => isProtectedModifier(m) && !prevModsLower.has(m.trim().toLowerCase())
  );
  return {
    isRemoved,
    becameRemoved,
    qtyChanged,
    modsChanged,
    hasChanges,
    addedProtectedMod,
  };
}

function computeTicketStatus(items: TicketItem[], currentStatus: TicketStatus): TicketStatus {
  const activeItems = items.filter(
    (i) => i.item_status !== 'removed' && i.item_status !== 'cannot_make'
  );

  if (activeItems.length > 0 && activeItems.every((i) => i.item_status === 'ready')) {
    return 'ready';
  }
  if (
    items.some((i) => ['acknowledged', 'preparing', 'ready', 'cannot_make'].includes(i.item_status))
  ) {
    return 'in_progress';
  }
  if (currentStatus === 'ready') {
    return 'in_progress';
  }
  return currentStatus;
}

export class MenuRepository {
  private cachedMenu: MenuItem[] | null = null;
  private cachedMenuAtMs = 0;
  private static readonly MENU_CACHE_TTL_MS = 5_000;

  constructor(private readonly supabase: SupabaseClient) {}

  async listMenuItems(): Promise<MenuItem[]> {
    if (
      this.cachedMenu &&
      Date.now() - this.cachedMenuAtMs < MenuRepository.MENU_CACHE_TTL_MS
    ) {
      return this.cachedMenu;
    }

    const { data, error } = await this.supabase
      .from('menu_items')
      .select('id, name, aliases, price, category, contains, valid_modifiers, available')
      .order('category', { ascending: true })
      .order('name', { ascending: true });

    if (error) {
      throw new Error(`Failed to fetch menu_items from Supabase: ${error.message}`);
    }

    const items = (data ?? []) as MenuItem[];
    this.cachedMenu = items;
    this.cachedMenuAtMs = Date.now();
    return items;
  }

  async countMenuItems(): Promise<number> {
    const { count, error } = await this.supabase
      .from('menu_items')
      .select('id', { count: 'exact' })
      .limit(1);

    if (error) {
      throw new Error(`Failed to count menu_items in Supabase: ${error.message}`);
    }

    return count ?? 0;
  }

  async setMenuItemAvailability(id: string, available: boolean): Promise<MenuItem> {
    const { data, error } = await this.supabase
      .from('menu_items')
      .update({ available })
      .eq('id', id)
      .select('id, name, aliases, price, category, contains, valid_modifiers, available')
      .single();

    if (error || !data) {
      throw new HttpError(404, `Menu item "${id}" not found or could not be updated.`);
    }

    const updated = data as MenuItem;
    if (this.cachedMenu) {
      this.cachedMenu = this.cachedMenu.map((item) => (item.id === updated.id ? updated : item));
      this.cachedMenuAtMs = Date.now();
    }
    return updated;
  }
}

export class TicketRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listActiveTickets(): Promise<TicketWithItems[]> {
    const { data: ticketRows, error: ticketError } = await this.supabase
      .from('tickets')
      .select('*')
      .in('status', ['draft', 'sent', 'in_progress', 'ready'])
      .order('created_at', { ascending: true });

    if (ticketError) {
      throw new Error(`Failed to fetch tickets: ${ticketError.message}`);
    }

    const tickets = (ticketRows ?? []) as Ticket[];
    if (tickets.length === 0) {
      return [];
    }

    const ticketIds = tickets.map((t) => t.id);
    const { data: itemRows, error: itemError } = await this.supabase
      .from('ticket_items')
      .select('*')
      .in('ticket_id', ticketIds)
      .order('id', { ascending: true });

    if (itemError) {
      throw new Error(`Failed to fetch ticket_items: ${itemError.message}`);
    }

    const itemsByTicket = new Map<string, TicketItem[]>();
    for (const item of (itemRows ?? []) as TicketItem[]) {
      const list = itemsByTicket.get(item.ticket_id) ?? [];
      list.push(item);
      itemsByTicket.set(item.ticket_id, list);
    }

    return tickets.map((ticket) => ({
      ...ticket,
      items: itemsByTicket.get(ticket.id) ?? [],
    }));
  }

  async getTicketById(ticketId: string): Promise<TicketWithItems | null> {
    const { data: ticketRow, error: ticketError } = await this.supabase
      .from('tickets')
      .select('*')
      .eq('id', ticketId)
      .maybeSingle();

    if (ticketError) {
      throw new Error(`Failed to fetch ticket ${ticketId}: ${ticketError.message}`);
    }

    if (!ticketRow) return null;

    const { data: itemRows, error: itemError } = await this.supabase
      .from('ticket_items')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('id', { ascending: true });

    if (itemError) {
      throw new Error(`Failed to fetch items for ticket ${ticketId}: ${itemError.message}`);
    }

    return {
      ...(ticketRow as Ticket),
      items: (itemRows ?? []) as TicketItem[],
    };
  }

  private async logEvent(
    ticketId: string,
    ticketItemId: string | null,
    type: TicketEventType
  ): Promise<void> {
    const { error } = await this.supabase.from('ticket_events').insert({
      ticket_id: ticketId,
      ticket_item_id: ticketItemId,
      type,
    });

    if (error) {
      throw new Error(`Failed to insert ticket_event (${type}): ${error.message}`);
    }
  }

  private async validateOrderItemsAgainstMenu(
    items: Array<{ id?: string; menu_item_id: string; quantity: number; modifiers: string[]; item_status?: string }>,
    existingItemIds?: Set<string>
  ): Promise<
    Map<string, { id: string; name: string; valid_modifiers: string[]; available: boolean }>
  > {
    const requestedIds = Array.from(new Set(items.map((i) => i.menu_item_id)));
    if (requestedIds.length === 0) {
      throw new HttpError(400, 'Order must contain at least one item.');
    }

    const { data: menuRows, error } = await this.supabase
      .from('menu_items')
      .select('id, name, valid_modifiers, available')
      .in('id', requestedIds);

    if (error) {
      throw new Error(`Failed to validate order items against menu: ${error.message}`);
    }

    const menuById = new Map<
      string,
      { id: string; name: string; valid_modifiers: string[]; available: boolean }
    >();
    for (const row of menuRows ?? []) {
      menuById.set(row.id as string, row as {
        id: string;
        name: string;
        valid_modifiers: string[];
        available: boolean;
      });
    }

    for (const line of items) {
      if (line.item_status === 'removed') continue;

      const menuItem = menuById.get(line.menu_item_id);
      if (!menuItem) {
        throw new HttpError(400, `Unknown menu item "${line.menu_item_id}" cannot be saved.`);
      }

      const isNewLine = !line.id || !existingItemIds?.has(line.id);
      if (isNewLine && !menuItem.available) {
        throw new HttpError(
          409,
          `${menuItem.name} is currently unavailable and cannot be added to the order.`
        );
      }

      const validLower = new Set(menuItem.valid_modifiers.map((m) => m.toLowerCase()));
      for (const mod of line.modifiers) {
        const clean = mod.trim();
        if (
          !validLower.has(clean.toLowerCase()) &&
          !isProtectedModifier(clean) &&
          !clean.toLowerCase().startsWith('special note:')
        ) {
          throw new HttpError(
            400,
            `Modifier "${clean}" is not supported for ${menuItem.name}.`
          );
        }
      }
    }

    return menuById;
  }

  async createTicket(payload: CreateTicketPayload): Promise<TicketWithItems> {
    await this.validateOrderItemsAgainstMenu(payload.items);

    // Prevent duplicate active tickets for the same table
    const { data: existingOpen, error: existingErr } = await this.supabase
      .from('tickets')
      .select('id')
      .eq('table_number', payload.table_number)
      .in('status', ['sent', 'in_progress', 'ready'])
      .limit(1);

    if (existingErr) {
      throw new Error(`Failed to check existing tickets: ${existingErr.message}`);
    }

    if ((existingOpen ?? []).length > 0) {
      throw new HttpError(
        409,
        `Table ${payload.table_number} already has an active ticket. Update the existing ticket instead.`
      );
    }

    const { data: insertedTicket, error: insertTicketErr } = await this.supabase
      .from('tickets')
      .insert({
        table_number: payload.table_number,
        status: 'sent',
        waiter_name: payload.waiter_name,
        raw_transcript: payload.raw_transcript,
        revision: 1,
      })
      .select('*')
      .single();

    if (insertTicketErr || !insertedTicket) {
      if (insertTicketErr?.code === '23505') {
        throw new HttpError(
          409,
          `Table ${payload.table_number} already has an active ticket. Update the existing ticket instead.`
        );
      }
      throw new Error(`Failed to create ticket: ${insertTicketErr?.message ?? 'Unknown error'}`);
    }

    const ticket = insertedTicket as Ticket;
    const itemRows = payload.items.map((item) => ({
      ticket_id: ticket.id,
      menu_item_id: item.menu_item_id,
      quantity: item.quantity,
      modifiers: item.modifiers,
      item_status: 'new',
      is_changed: false,
      change_note: null,
    }));

    const { data: insertedItems, error: insertItemsErr } = await this.supabase
      .from('ticket_items')
      .insert(itemRows)
      .select('*');

    if (insertItemsErr) {
      // Clean up orphan ticket header if item insert failed
      await this.supabase.from('tickets').delete().eq('id', ticket.id);
      throw new Error(`Failed to create ticket_items: ${insertItemsErr.message}`);
    }

    await this.logEvent(ticket.id, null, 'sent');

    return {
      ...ticket,
      items: (insertedItems ?? []) as TicketItem[],
    };
  }

  async updateTicket(ticketId: string, payload: UpdateTicketPayload): Promise<TicketWithItems> {
    const existing = await this.getTicketById(ticketId);
    if (!existing) {
      throw new HttpError(404, `Ticket ${ticketId} not found.`);
    }
    if (existing.status === 'closed') {
      throw new HttpError(
        409,
        'This ticket has already been closed. Refresh to start a new order.',
        'TICKET_CLOSED'
      );
    }

    const existingItemsMap = new Map<string, TicketItem>();
    for (const item of existing.items) {
      existingItemsMap.set(item.id, item);
    }

    const menuMap = await this.validateOrderItemsAgainstMenu(
      payload.items,
      new Set(existingItemsMap.keys())
    );

    // Pre-flight guard: edits or removals on 'preparing' items require explicit waiter confirmation
    for (const incoming of payload.items) {
      if (!incoming.id || !existingItemsMap.has(incoming.id)) continue;
      const prev = existingItemsMap.get(incoming.id)!;
      if (prev.item_status !== 'preparing') continue;

      const { hasChanges } = diffTicketItem(prev, incoming);
      if (hasChanges && !payload.already_started_confirmed) {
        const dishName = menuMap.get(prev.menu_item_id)?.name ?? prev.menu_item_id;
        throw new HttpError(
          409,
          `Chef has already started ${dishName}. Ask the chef or keep it.`,
          'ALREADY_STARTED'
        );
      }
    }

    let anyRemoved = false;
    const itemMutations: Promise<void>[] = [];
    const newItemsToInsert: Array<{
      ticket_id: string;
      menu_item_id: string;
      quantity: number;
      modifiers: string[];
      item_status: 'new';
      is_changed: boolean;
      change_note: string;
    }> = [];
    const eventsToLog: Array<{ itemId: string | null; type: TicketEventType }> = [];

    for (const incoming of payload.items) {
      if (incoming.id && existingItemsMap.has(incoming.id)) {
        const prev = existingItemsMap.get(incoming.id)!;
        const { becameRemoved, qtyChanged, modsChanged, hasChanges, addedProtectedMod } =
          diffTicketItem(prev, incoming);
        if (!hasChanges) continue;

        if (becameRemoved) {
          anyRemoved = true;
        }

        const wasAlreadyStarted = prev.item_status === 'preparing';
        // Preserve server item status unless waiter removed it, added a protected dietary instruction, or re-edited a ready item
        const nextStatus = becameRemoved
          ? 'removed'
          : addedProtectedMod || prev.item_status === 'ready'
            ? 'new'
            : prev.item_status;

        const baseNote =
          incoming.change_note ??
          (becameRemoved
            ? 'Removed by waiter'
            : qtyChanged
              ? `Qty ${prev.quantity} → ${incoming.quantity}`
              : modsChanged
                ? 'Modifiers updated'
                : prev.change_note);

        const nextNote =
          wasAlreadyStarted && baseNote && !baseNote.toLowerCase().includes('started')
            ? `Started item · ${baseNote}`
            : baseNote;

        itemMutations.push(
          (async () => {
            const { error: updateItemErr } = await this.supabase
              .from('ticket_items')
              .update({
                quantity: incoming.quantity,
                modifiers: incoming.modifiers,
                item_status: nextStatus,
                is_changed: true,
                change_note: nextNote,
              })
              .eq('id', prev.id);

            if (updateItemErr) {
              throw new Error(`Failed to update ticket_item ${prev.id}: ${updateItemErr.message}`);
            }
          })()
        );

        if (becameRemoved) {
          eventsToLog.push({ itemId: prev.id, type: 'removed' });
        }
        if (wasAlreadyStarted) {
          eventsToLog.push({ itemId: prev.id, type: 'already_started' });
        }
      } else if (incoming.item_status !== 'removed') {
        newItemsToInsert.push({
          ticket_id: ticketId,
          menu_item_id: incoming.menu_item_id,
          quantity: incoming.quantity,
          modifiers: incoming.modifiers,
          item_status: 'new',
          is_changed: true,
          change_note: incoming.change_note ?? 'New item',
        });
      }
    }

    if (newItemsToInsert.length > 0) {
      itemMutations.push(
        (async () => {
          const { error: insertErr } = await this.supabase
            .from('ticket_items')
            .insert(newItemsToInsert);

          if (insertErr) {
            throw new Error(`Failed to insert new ticket_item: ${insertErr.message}`);
          }
        })()
      );
    }

    if (itemMutations.length > 0) {
      await Promise.all(itemMutations);
    }

    const afterItemsSnapshot = await this.getTicketById(ticketId);
    if (!afterItemsSnapshot) {
      throw new Error(`Ticket ${ticketId} disappeared during update.`);
    }

    const nextTicketStatus = computeTicketStatus(afterItemsSnapshot.items, existing.status);

    const { error: updateTicketErr } = await this.supabase
      .from('tickets')
      .update({
        revision: existing.revision + 1,
        status: nextTicketStatus,
        ...(payload.raw_transcript !== undefined ? { raw_transcript: payload.raw_transcript } : {}),
      })
      .eq('id', ticketId);

    if (updateTicketErr) {
      throw new Error(`Failed to update ticket ${ticketId}: ${updateTicketErr.message}`);
    }

    eventsToLog.push({ itemId: null, type: anyRemoved ? 'removed' : 'edited' });
    await Promise.all(eventsToLog.map((ev) => this.logEvent(ticketId, ev.itemId, ev.type)));

    const refreshed = await this.getTicketById(ticketId);
    if (!refreshed) {
      throw new Error(`Ticket ${ticketId} disappeared after update.`);
    }
    return refreshed;
  }

  async updateTicketItemStatus(
    ticketId: string,
    itemId: string,
    payload: UpdateTicketItemStatusPayload
  ): Promise<TicketWithItems> {
    const existing = await this.getTicketById(ticketId);
    if (!existing) {
      throw new HttpError(404, `Ticket ${ticketId} not found.`);
    }
    if (existing.status === 'closed') {
      throw new HttpError(
        409,
        'This ticket has already been closed. Refresh to view current tickets.',
        'TICKET_CLOSED'
      );
    }

    const targetItem = existing.items.find((i) => i.id === itemId);
    if (!targetItem) {
      throw new HttpError(404, `Ticket item ${itemId} not found.`);
    }

    if (payload.acknowledge_removal) {
      const { error } = await this.supabase
        .from('ticket_items')
        .update({
          item_status: 'removed',
          is_changed: false,
          change_note: 'Removal acknowledged',
        })
        .eq('id', itemId);

      if (error) {
        throw new Error(`Failed to acknowledge removal: ${error.message}`);
      }

      await this.logEvent(ticketId, itemId, 'acknowledged');
    } else {
      // Clear is_changed once chef acts on the item; prevents stale change flags from locking later edits
      const clearChanged =
        payload.item_status === 'acknowledged' ||
        payload.item_status === 'preparing' ||
        payload.item_status === 'ready' ||
        payload.item_status === 'cannot_make';

      const { error } = await this.supabase
        .from('ticket_items')
        .update({
          item_status: payload.item_status,
          ...(clearChanged ? { is_changed: false } : {}),
        })
        .eq('id', itemId);

      if (error) {
        throw new Error(`Failed to update ticket_item status: ${error.message}`);
      }

      const eventType: TicketEventType =
        payload.item_status === 'acknowledged'
          ? 'acknowledged'
          : payload.item_status === 'cannot_make'
          ? 'cannot_make'
          : payload.item_status === 'ready'
          ? 'ready'
          : 'edited';

      await this.logEvent(ticketId, itemId, eventType);
    }

    // Recompute parent ticket status
    const afterUpdate = await this.getTicketById(ticketId);
    if (!afterUpdate) {
      throw new Error(`Ticket ${ticketId} not found after item update.`);
    }

    const nextTicketStatus = computeTicketStatus(afterUpdate.items, afterUpdate.status);

    if (nextTicketStatus !== afterUpdate.status) {
      const { error: statusErr } = await this.supabase
        .from('tickets')
        .update({ status: nextTicketStatus })
        .eq('id', ticketId);

      if (statusErr) {
        throw new Error(`Failed to update parent ticket status: ${statusErr.message}`);
      }
      afterUpdate.status = nextTicketStatus;
    }

    return afterUpdate;
  }

  async readyAllTicketItems(ticketId: string): Promise<TicketWithItems> {
    const existing = await this.getTicketById(ticketId);
    if (!existing) {
      throw new HttpError(404, `Ticket ${ticketId} not found.`);
    }
    if (existing.status === 'closed') {
      throw new HttpError(
        409,
        'This ticket has already been closed.',
        'TICKET_CLOSED'
      );
    }

    const cookable = existing.items.filter(
      (i) => i.item_status !== 'removed' && i.item_status !== 'cannot_make'
    );
    if (cookable.length === 0) {
      throw new HttpError(409, 'No cookable items remaining on this ticket.');
    }
    if (
      cookable.some(
        (i) => i.item_status === 'new' && i.modifiers.some((mod) => isProtectedModifier(mod))
      )
    ) {
      throw new HttpError(409, 'Confirm dietary items before marking ticket ready.');
    }

    const { error: itemsErr } = await this.supabase
      .from('ticket_items')
      .update({ item_status: 'ready', is_changed: false })
      .eq('ticket_id', ticketId)
      .not('item_status', 'in', '(removed,cannot_make)');

    if (itemsErr) {
      throw new Error(`Failed to mark ticket items ready: ${itemsErr.message}`);
    }

    const { error: ticketErr } = await this.supabase
      .from('tickets')
      .update({ status: 'ready' })
      .eq('id', ticketId);

    if (ticketErr) {
      throw new Error(`Failed to mark ticket ready: ${ticketErr.message}`);
    }

    await this.logEvent(ticketId, null, 'ready');

    const refreshed = await this.getTicketById(ticketId);
    if (!refreshed) {
      throw new Error(`Ticket ${ticketId} not found after ready-all.`);
    }
    return refreshed;
  }

  async closeTicket(ticketId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('tickets')
      .update({ status: 'closed' })
      .eq('id', ticketId)
      .select('id');

    if (error) {
      throw new Error(`Failed to close ticket ${ticketId}: ${error.message}`);
    }
    if (!data || data.length === 0) {
      throw new HttpError(404, `Ticket ${ticketId} not found.`);
    }
  }
}
