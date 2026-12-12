import type {
  CreateTicketPayload,
  MenuItem,
  ParseApiResponse,
  ParseRequestPayload,
  TicketWithItems,
  UpdateTicketItemStatusPayload,
  UpdateTicketPayload,
} from '@smartdine/shared';

export interface HealthPayload {
  ok: boolean;
  restaurant: string;
  demoMode: boolean;
  sttProvider: string;
  sarvamConfigured?: boolean;
  geminiConfigured?: boolean;
  supabaseConnected: boolean;
  menuCount: number;
  error?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const rawText = await res.text();
  let data: (T & { error?: string; code?: string }) | null = null;
  try {
    data = rawText ? (JSON.parse(rawText) as T & { error?: string; code?: string }) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${res.status}`,
      res.status,
      data?.code
    );
  }
  if (!data) {
    throw new ApiError(`Empty response from server (HTTP ${res.status})`, res.status);
  }
  return data;
}

async function requestJson<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number; timeoutMessage?: string } = {}
): Promise<T> {
  const {
    timeoutMs = 15_000,
    timeoutMessage = 'Request timed out. Check your connection and try again.',
    signal: externalSignal,
    ...fetchInit
  } = options;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await parseJson<T>(
      await fetch(url, {
        ...fetchInit,
        signal: controller.signal,
      })
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timedOut) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthPayload> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch('/api/health', { signal: controller.signal });
    const rawText = await res.text();
    let parsed: HealthPayload | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as HealthPayload) : null;
    } catch {
      parsed = null;
    }
    if (!parsed) {
      throw new Error('The order server is not running. Start it with npm run dev.');
    }
    return parsed;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchMenu(signal?: AbortSignal): Promise<MenuItem[]> {
  const data = await requestJson<{ items: MenuItem[] }>('/api/menu', { signal });
  return data.items;
}

export async function updateMenuAvailability(id: string, available: boolean): Promise<MenuItem> {
  const data = await requestJson<{ item: MenuItem }>(
    `/api/menu/${encodeURIComponent(id)}/availability`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ available }),
    }
  );
  return data.item;
}

export async function fetchActiveTickets(signal?: AbortSignal): Promise<TicketWithItems[]> {
  const data = await requestJson<{ tickets: TicketWithItems[] }>('/api/tickets', { signal });
  return data.tickets;
}

export async function createTicket(payload: CreateTicketPayload): Promise<TicketWithItems> {
  const data = await requestJson<{ ticket: TicketWithItems }>('/api/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return data.ticket;
}

export async function updateTicket(
  ticketId: string,
  payload: UpdateTicketPayload
): Promise<TicketWithItems> {
  const data = await requestJson<{ ticket: TicketWithItems }>(
    `/api/tickets/${encodeURIComponent(ticketId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.ticket;
}

export async function updateTicketItemStatus(
  ticketId: string,
  itemId: string,
  payload: UpdateTicketItemStatusPayload
): Promise<TicketWithItems> {
  const data = await requestJson<{ ticket: TicketWithItems }>(
    `/api/tickets/${encodeURIComponent(ticketId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return data.ticket;
}

export async function readyAllTicketItems(ticketId: string): Promise<TicketWithItems> {
  const data = await requestJson<{ ticket: TicketWithItems }>(
    `/api/tickets/${encodeURIComponent(ticketId)}/ready-all`,
    { method: 'POST' }
  );
  return data.ticket;
}

export async function closeTicket(ticketId: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/tickets/${encodeURIComponent(ticketId)}/close`, {
    method: 'POST',
  });
}

export async function parseTranscript(
  payload: ParseRequestPayload,
  timeoutMs = 26_000
): Promise<ParseApiResponse> {
  return requestJson<ParseApiResponse>('/api/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs,
    timeoutMessage: 'Order parsing timed out. Please try again.',
  });
}
