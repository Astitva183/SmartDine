import type {
  AssistantReply,
  Bill,
  CartLine,
  DinerLanguage,
  DinerMenuItem,
  DinerPreferences,
  InsightsReport,
  LoyaltyStatus,
  OrderView,
  ReviewsPayload,
  ServiceRequest,
  ServiceRequestKind,
  SessionView,
} from '@smartdine/shared';
import { ApiError, requestJson } from './api';

const json = (body: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export interface StartedSession extends SessionView {
  joined: boolean;
  greeting: string;
  suggestions: string[];
}

export interface StoredMessage {
  role: 'diner' | 'assistant';
  content: string;
  intent: string | null;
  recommended: string[];
  via: 'text' | 'voice' | 'chip';
  language?: DinerLanguage;
  created_at?: string;
}

/* ------------------------------ diner ------------------------------ */

export async function fetchDinerMenu(signal?: AbortSignal) {
  return (await requestJson<{ items: DinerMenuItem[] }>('/api/menu', { signal })).items;
}

export function startSession(table_number: number, language?: DinerLanguage, token?: string) {
  return requestJson<StartedSession>('/api/sessions', json({ table_number, language, token: token || undefined }));
}

export function getSession(id: string, signal?: AbortSignal) {
  return requestJson<SessionView>(`/api/sessions/${id}`, { signal });
}

export function updateSession(id: string, patch: { language?: DinerLanguage; order_note?: string; preferences?: Omit<DinerPreferences, 'max_spice' | 'budget'> & { max_spice?: 0 | 1 | 2 | null; budget?: number | null } }) {
  return requestJson<SessionView>(`/api/sessions/${id}`, json(patch, 'PATCH'));
}

export async function fetchMessages(id: string) {
  return (await requestJson<{ messages: StoredMessage[] }>(`/api/sessions/${id}/messages`)).messages;
}

export function replaceCart(id: string, lines: Array<Omit<CartLine, 'line_id'> & { line_id?: string }>, order_note?: string) {
  return requestJson<SessionView>(`/api/sessions/${id}/cart`, json({ lines, order_note }, 'PUT'));
}

export function addToCart(id: string, menu_item_id: string, quantity: number, modifiers: string[] = []) {
  return requestJson<SessionView>(`/api/sessions/${id}/cart/items`, json({ menu_item_id, quantity, modifiers }));
}

export function askAssistant(id: string, message: string, opts: { via?: 'text' | 'chip' | 'voice'; speak?: boolean; language?: DinerLanguage } = {}) {
  return requestJson<AssistantReply>(`/api/sessions/${id}/assistant`, {
    ...json({ message, via: opts.via, speak: opts.speak, language: opts.language }),
    timeoutMs: 30_000,
    timeoutMessage: 'The assistant took too long to answer. Try again.',
  });
}

/** Speech to text only, for the diner to check and edit before sending. auto: Sarvam detects the language. */
export function transcribe(id: string, audio: Blob, auto: boolean) {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audio, `diner.${ext}`);
  form.append('auto', String(auto));
  return requestJson<{ text: string; language: DinerLanguage }>(`/api/sessions/${id}/transcribe`, {
    method: 'POST',
    body: form,
    timeoutMs: 40_000,
    timeoutMessage: 'Listening took too long. Try again, or type your question.',
  });
}

/** auto: Sarvam detects the language (any of the six, or a mix) instead of assuming the table's. */
export function askAssistantByVoice(id: string, audio: Blob, speak: boolean, auto = false) {
  const form = new FormData();
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audio, `diner.${ext}`);
  form.append('speak', String(speak));
  form.append('auto', String(auto));
  return requestJson<AssistantReply>(`/api/sessions/${id}/assistant/voice`, {
    method: 'POST',
    body: form,
    timeoutMs: 45_000,
    timeoutMessage: 'Listening took too long. Try again, or type your question.',
  });
}

/** Start the conversation over. The cart, allergies and any order are kept. */
export async function clearMessages(id: string) {
  await requestJson<unknown>(`/api/sessions/${id}/messages`, { method: 'DELETE' });
}

export async function speak(id: string, text: string, language?: DinerLanguage): Promise<Blob> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(id)}/speech`, {
      ...json(language ? { text, language } : { text }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      throw new ApiError(body?.error ?? 'Speech is unavailable right now.', res.status, body?.code);
    }
    return await res.blob();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError('Speech timed out.', 504, 'UPSTREAM_TIMEOUT');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export function placeOrder(id: string, order_note?: string) {
  return requestJson<{ order: OrderView; added_to_existing: boolean; unavailable_items?: string[] }>(
    `/api/sessions/${encodeURIComponent(id)}/order`,
    order_note !== undefined ? json({ order_note }) : { method: 'POST' }
  );
}

export async function requestService(id: string, kind: ServiceRequestKind, note?: string) {
  return (await requestJson<{ request: ServiceRequest }>(`/api/sessions/${id}/service-requests`, json({ kind, note }))).request;
}

export async function fetchOrder(ticketId: string, sessionId: string, signal?: AbortSignal) {
  return (await requestJson<{ order: OrderView }>(`/api/orders/${ticketId}?session_id=${sessionId}`, { signal })).order;
}

export async function fetchBill(ticketId: string, sessionId: string) {
  return (await requestJson<{ bill: Bill }>(`/api/orders/${ticketId}/bill?session_id=${sessionId}`)).bill;
}

export function sendFeedback(ticketId: string, session_id: string, rating: number, comment: string) {
  return requestJson<{ feedback: unknown }>(`/api/orders/${ticketId}/feedback`, json({ session_id, rating, comment: comment || undefined }));
}

export async function joinLoyalty(ticketId: string, session_id: string, phone: string, name: string) {
  return (
    await requestJson<{ loyalty: LoyaltyStatus }>(
      `/api/orders/${ticketId}/loyalty`,
      json({ session_id, phone, name: name || undefined, whatsapp_consent: true })
    )
  ).loyalty;
}

export function fetchReviews(signal?: AbortSignal) {
  return requestJson<ReviewsPayload>('/api/reviews', { signal });
}

/* ------------------------------ staff ------------------------------ */

const STAFF_KEY = 'smartdine.staffKey';
export const staffKey = {
  get: () => (typeof localStorage !== 'undefined' ? localStorage.getItem(STAFF_KEY) ?? '' : ''),
  set: (v: string) => localStorage.setItem(STAFF_KEY, v),
};

function staff(init: RequestInit = {}): RequestInit {
  return { ...init, headers: { ...(init.headers as Record<string, string>), 'x-staff-key': staffKey.get() } };
}

export interface StaffTable {
  table_number: number;
  label: string | null;
  active: boolean;
  qr_url: string;
}

export async function fetchStaffTables() {
  return (await requestJson<{ tables: StaffTable[] }>('/api/staff/tables', staff())).tables;
}

export async function fetchServiceRequests(signal?: AbortSignal) {
  return (await requestJson<{ requests: ServiceRequest[] }>('/api/staff/service-requests?status=open,acknowledged', staff({ signal }))).requests;
}

export async function setServiceRequestStatus(id: string, status: 'acknowledged' | 'done') {
  return (await requestJson<{ request: ServiceRequest }>(`/api/staff/service-requests/${id}`, staff(json({ status }, 'PATCH')))).request;
}

export async function fetchInsights(days: number) {
  return (await requestJson<{ insights: InsightsReport }>(`/api/staff/insights?days=${days}`, staff())).insights;
}

export async function markServed(ticketId: string) {
  return (await requestJson<{ order: OrderView }>(`/api/orders/${ticketId}/served`, staff({ method: 'POST' }))).order;
}
