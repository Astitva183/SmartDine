function keyHeaders() {
  try {
    const headers = {};
    const gemini = sessionStorage.getItem('smartdine_gemini_key');
    const sarvam = sessionStorage.getItem('smartdine_sarvam_key');
    if (gemini) headers['X-SmartDine-Gemini-Key'] = gemini;
    if (sarvam) headers['X-SmartDine-Sarvam-Key'] = sarvam;
    return headers;
  } catch { return {}; }
}

async function requestJson(url, options = {}) {
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...keyHeaders(),
      ...(options.headers || {}),
    },
    ...options,
  };

  const response = await fetch(url, config);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${response.status}` };
  }

  if (!response.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data;
}

export function fetchHealth() {
  return requestJson('/api/health');
}

export function fetchBootstrap(tableId) {
  return requestJson(`/api/bootstrap?tableId=${encodeURIComponent(tableId)}`);
}

export function updateSessionLanguage(tableId, language) {
  return requestJson(`/api/session/${encodeURIComponent(tableId)}/language`, {
    method: 'PATCH',
    body: JSON.stringify({ language }),
  });
}

export function updateSessionDietary(tableId, dietaryPrefs) {
  return requestJson(`/api/session/${encodeURIComponent(tableId)}/dietary`, {
    method: 'PATCH',
    body: JSON.stringify({ dietaryPrefs }),
  });
}

export function resetTableSession(tableId) {
  return requestJson(`/api/session/${encodeURIComponent(tableId)}/reset`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function sendAssistantTurn({ tableId, text, language }) {
  return requestJson('/api/assistant/turn', {
    method: 'POST',
    body: JSON.stringify({ tableId, text, language }),
  });
}

export async function transcribeVoiceAudio({ audioBase64, mimeType, languageHint }) {
  const response = await fetch('/api/voice/stt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...keyHeaders() },
    body: JSON.stringify({ audioBase64, mimeType, languageHint }),
  });
  const data = await response.json().catch(() => ({ ok: false, fallback: 'web_speech' }));
  return data;
}

export async function synthesizeVoiceSpeech({ text, language }) {
  const response = await fetch('/api/voice/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...keyHeaders() },
    body: JSON.stringify({ text, language }),
  });
  const data = await response.json().catch(() => ({ ok: false, fallback: 'web_speech' }));
  return data;
}

export function addCartItem(tableId, { dishIdOrName, quantity = 1, notes = '' }) {
  return requestJson(`/api/cart/${encodeURIComponent(tableId)}/items`, {
    method: 'POST',
    body: JSON.stringify({ dishIdOrName, quantity, notes }),
  });
}

export function updateCartItemQty(tableId, dishId, quantity) {
  return requestJson(
    `/api/cart/${encodeURIComponent(tableId)}/items/${encodeURIComponent(dishId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }
  );
}

export function removeCartItem(tableId, dishId) {
  return requestJson(
    `/api/cart/${encodeURIComponent(tableId)}/items/${encodeURIComponent(dishId)}`,
    {
      method: 'DELETE',
    }
  );
}

export function requestOrderConfirmPreview(tableId) {
  return requestJson(`/api/orders/${encodeURIComponent(tableId)}/confirm-preview`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function placeConfirmedOrder(tableId) {
  return requestJson(`/api/orders/${encodeURIComponent(tableId)}`, {
    method: 'POST',
    body: JSON.stringify({ confirmed: true }),
  });
}

export function callWaiterForTable(tableId, reason = 'Assistance requested') {
  return requestJson(`/api/waiter/${encodeURIComponent(tableId)}`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function fetchDashboardData() {
  return requestJson('/api/dashboard');
}

export function updateDashboardOrderStatus(orderId, status) {
  return requestJson(`/api/dashboard/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function updateDashboardMenuAvailability(dishId, available) {
  return requestJson(`/api/dashboard/menu/${encodeURIComponent(dishId)}/availability`, {
    method: 'PATCH',
    body: JSON.stringify({ available }),
  });
}

export function acknowledgeDashboardWaiterCall(id) {
  return requestJson(`/api/dashboard/waiter-calls/${encodeURIComponent(id)}/acknowledge`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function subscribeSseEvents({
  onOpen,
  onError,
  onOrderCreated,
  onOrderUpdated,
  onMenuUpdated,
  onCartUpdated,
  onWaiterCalled,
}) {
  if (typeof window === 'undefined' || !window.EventSource) {
    return () => {};
  }

  const es = new EventSource('/api/events');

  const safeParse = (event) => {
    try {
      return JSON.parse(event.data);
    } catch {
      return null;
    }
  };

  es.onopen = () => {
    onOpen?.();
  };

  es.onerror = () => {
    onError?.();
  };

  es.addEventListener('order_created', (event) => {
    const payload = safeParse(event);
    if (payload) onOrderCreated?.(payload);
  });

  es.addEventListener('order_updated', (event) => {
    const payload = safeParse(event);
    if (payload) onOrderUpdated?.(payload);
  });

  es.addEventListener('menu_updated', (event) => {
    const payload = safeParse(event);
    if (payload) onMenuUpdated?.(payload);
  });

  es.addEventListener('cart_updated', (event) => {
    const payload = safeParse(event);
    if (payload) onCartUpdated?.(payload);
  });

  es.addEventListener('waiter_called', (event) => {
    const payload = safeParse(event);
    if (payload) onWaiterCalled?.(payload);
  });

  return () => {
    es.close();
  };
}
