import type {
  CreateTicketPayload,
  MenuItem,
  ParseApiResponse,
  ParseRequestPayload,
  TicketWithItems,
  UpdateTicketItemStatusPayload,
  UpdateTicketPayload,
} from '@smartdine/shared';

async function parseJson<T>(res: Response): Promise<T> {
  const rawText = await res.text();
  let data: (T & { error?: string }) | null = null;
  try {
    data = rawText ? (JSON.parse(rawText) as T & { error?: string }) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  if (!data) {
    throw new Error(`Empty response from server (HTTP ${res.status})`);
  }
  return data;
}

export async function fetchMenu(): Promise<MenuItem[]> {
  const data = await parseJson<{ items: MenuItem[] }>(await fetch('/api/menu'));
  return data.items;
}

export async function updateMenuAvailability(id: string, available: boolean): Promise<MenuItem> {
  const data = await parseJson<{ item: MenuItem }>(
    await fetch(`/api/menu/${encodeURIComponent(id)}/availability`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ available }),
    })
  );
  return data.item;
}

export async function fetchActiveTickets(): Promise<TicketWithItems[]> {
  const data = await parseJson<{ tickets: TicketWithItems[] }>(await fetch('/api/tickets'));
  return data.tickets;
}

export async function createTicket(payload: CreateTicketPayload): Promise<TicketWithItems> {
  const data = await parseJson<{ ticket: TicketWithItems }>(
    await fetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.ticket;
}

export async function updateTicket(
  ticketId: string,
  payload: UpdateTicketPayload
): Promise<TicketWithItems> {
  const data = await parseJson<{ ticket: TicketWithItems }>(
    await fetch(`/api/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  return data.ticket;
}

export async function updateTicketItemStatus(
  ticketId: string,
  itemId: string,
  payload: UpdateTicketItemStatusPayload
): Promise<TicketWithItems> {
  const data = await parseJson<{ ticket: TicketWithItems }>(
    await fetch(
      `/api/tickets/${encodeURIComponent(ticketId)}/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )
  );
  return data.ticket;
}

export async function readyAllTicketItems(ticketId: string): Promise<TicketWithItems> {
  const data = await parseJson<{ ticket: TicketWithItems }>(
    await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/ready-all`, {
      method: 'POST',
    })
  );
  return data.ticket;
}

export async function closeTicket(ticketId: string): Promise<void> {
  await parseJson<{ ok: boolean }>(
    await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/close`, {
      method: 'POST',
    })
  );
}

export async function parseTranscript(
  payload: ParseRequestPayload,
  timeoutMs = 20_000
): Promise<ParseApiResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await parseJson<ParseApiResponse>(
      await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Order parsing timed out. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
