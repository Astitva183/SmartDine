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

let serverClockOffsetMs = 0;

/**
 * Returns the current estimated server clock epoch (ms), compensating only when
 * browser/server clock skew exceeds 2s so normal local latency does not jitter UI timers.
 */
export function getServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

function syncServerClockFromResponse(res: Response, sentAtMs: number): void {
  const headerVal = res.headers?.get?.('X-Server-Time');
  if (!headerVal) return;
  const serverMs = Number(headerVal);
  if (!Number.isFinite(serverMs) || serverMs <= 0) return;
  const estimatedClientMidMs = Math.round((sentAtMs + Date.now()) / 2);
  const offset = serverMs - estimatedClientMidMs;
  serverClockOffsetMs = Math.abs(offset) > 2_000 ? offset : 0;
}

function attachAbortSignal(
  target: AbortController,
  timeoutMs: number,
  externalSignal?: AbortSignal | null
): { didTimeout: () => boolean; cleanup: () => void } {
  let timedOut = false;
  const onExternalAbort = () => target.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      target.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    target.abort();
  }, timeoutMs);

  return {
    didTimeout: () => timedOut,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function requestJson<T>(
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
  const { didTimeout, cleanup } = attachAbortSignal(controller, timeoutMs, externalSignal);

  try {
    const sentAtMs = Date.now();
    const res = await fetch(url, {
      ...fetchInit,
      signal: controller.signal,
    });
    syncServerClockFromResponse(res, sentAtMs);
    return await parseJson<T>(res);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && didTimeout()) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthPayload> {
  const controller = new AbortController();
  const { didTimeout, cleanup } = attachAbortSignal(controller, 8_000, signal);

  try {
    const sentAtMs = Date.now();
    const res = await fetch('/api/health', { signal: controller.signal });
    syncServerClockFromResponse(res, sentAtMs);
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
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && didTimeout()) {
      throw new Error('Order server health check timed out. Check if it is running and retry.');
    }
    throw err;
  } finally {
    cleanup();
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
