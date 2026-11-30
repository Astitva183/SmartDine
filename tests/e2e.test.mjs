import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import * as store from '../server/store.mjs';
import { createApp } from '../server/index.mjs';

let tempDir;
let tempStatePath;
let server;
let baseUrl;

const originalFetch = globalThis.fetch;
const originalGeminiKey = process.env.GEMINI_API_KEY;
const originalSarvamKey = process.env.SARVAM_API_KEY;

function setRuntimeKeys({ gemini = '', sarvam = '' } = {}) {
  process.env.GEMINI_API_KEY = gemini;
  process.env.SARVAM_API_KEY = sarvam;
}

async function apiJson(route, { method = 'GET', body, headers = {} } = {}) {
  const res = await originalFetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json, raw: text };
}

function connectSseStream() {
  const controller = new AbortController();
  const events = [];
  const waiters = [];

  const notifyWaiters = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      const match = events.find((e, idx) => idx >= w.fromIdx && w.predicate(e));
      if (match) {
        waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(match);
      }
    }
  };

  const readyPromise = (async () => {
    const res = await originalFetch(`${baseUrl}/api/events`, {
      signal: controller.signal,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n').filter((l) => l && !l.startsWith(':'));
            if (lines.length === 0) continue;
            let eventType = 'message';
            let dataStr = '';
            let id = null;
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice(5).trim();
              } else if (line.startsWith('id:')) {
                id = line.slice(3).trim();
              }
            }
            if (dataStr) {
              let parsed = dataStr;
              try {
                parsed = JSON.parse(dataStr);
              } catch {
                // keep string
              }
              events.push({ type: eventType, data: parsed, id });
              notifyWaiters();
            }
          }
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          throw err;
        }
      }
    })();
  })();

  const waitForEvent = (predicate, timeoutMs = 4000) => {
    const existing = events.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.resolve === resolve);
        if (idx !== -1) waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for SSE event. Seen: ${events.map((e) => e.type).join(', ')}`));
      }, timeoutMs);
      waiters.push({ fromIdx: 0, predicate, resolve, timer });
    });
  };

  const close = () => {
    for (const w of waiters) clearTimeout(w.timer);
    waiters.length = 0;
    controller.abort();
  };

  return { readyPromise, events, waitForEvent, close };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wisper-e2e-'));
  tempStatePath = path.join(tempDir, 'state.json');
  store.setStateFilePath(tempStatePath);
  setRuntimeKeys({ gemini: '', sarvam: '' });

  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

beforeEach(() => {
  globalThis.fetch = originalFetch;
  setRuntimeKeys({ gemini: '', sarvam: '' });
  store.resetState();
});

it('uses browser-provided keys only for their request without exposing them', async () => {
  const headers = { 'X-SmartDine-Gemini-Key': 'test-gemini-secret', 'X-SmartDine-Sarvam-Key': 'test-sarvam-secret' };
  const [withKeys, withoutKeys] = await Promise.all([
    originalFetch(`${baseUrl}/api/health`, { headers }).then((r) => r.text()),
    originalFetch(`${baseUrl}/api/health`).then((r) => r.json()),
  ]);
  assert.deepEqual(JSON.parse(withKeys).keysConfigured, { gemini: true, sarvam: true });
  assert.equal(withKeys.includes('test-gemini-secret'), false);
  assert.equal(withKeys.includes('test-sarvam-secret'), false);
  assert.deepEqual(withoutKeys.keysConfigured, { gemini: false, sarvam: false });
});

after(async () => {
  globalThis.fetch = originalFetch;
  if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalGeminiKey;
  if (originalSarvamKey === undefined) delete process.env.SARVAM_API_KEY;
  else process.env.SARVAM_API_KEY = originalSarvamKey;

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  store.setStateFilePath(null);
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Namma Mane Tiffins Full-Stack E2E Verification', () => {
  it('requests verbatim transcription of open-ended speech without inserting menu examples', async () => {
    setRuntimeKeys({ gemini: 'test-key', sarvam: '' });
    let prompt = '';
    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith(baseUrl)) return originalFetch(url, init);
      prompt = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: 'Can you suggest something light?', language: 'en' }) }] } }] }), { status: 200 });
    };
    const result = await apiJson('/api/voice/stt', { method: 'POST', body: { audioBase64: 'YXVkaW8=', mimeType: 'audio/webm', languageHint: 'en' } });
    assert.equal(result.body.transcript, 'Can you suggest something light?');
    assert.match(prompt, /only words that are actually audible/i);
    assert.match(prompt, /never insert an example dish/i);
  });
  it('asks Gemini speech to read the displayed Tamil message verbatim', async () => {
    setRuntimeKeys({ gemini: 'test-key', sarvam: '' });
    const tamil = 'வணக்கம்! நம்ம மனே டிஃபின்ஸுக்கு வரவேற்கிறோம்.';
    let prompt = '';
    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith(baseUrl)) return originalFetch(url, init);
      prompt = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: 'UklGRg==' } }] } }] }), { status: 200 });
    };
    const result = await apiJson('/api/voice/tts', { method: 'POST', body: { text: tamil, language: 'ta' } });
    assert.equal(result.body.provider, 'gemini');
    assert.match(prompt, /exactly as written/i);
    assert.match(prompt, /Tamil pronunciation/);
    assert.ok(prompt.endsWith(tamil));
  });
  it('serves health, bootstrap, 20 menu dishes, SPA routes, and clean 404 JSON', async () => {
    const health = await apiJson('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.restaurant.name, 'Namma Mane Tiffins');
    assert.equal(health.body.aiProvider, 'fallback_nlu');
    assert.equal(health.body.voiceProvider, 'web_speech');

    const boot = await apiJson('/api/bootstrap?tableId=3');
    assert.equal(boot.status, 200);
    assert.equal(boot.body.tables.length, 8);
    assert.equal(boot.body.languages.length, 5);
    assert.equal(boot.body.menu.length, 20);
    assert.equal(boot.body.session.tableId, '3');

    const donne = boot.body.menu.find((d) => d.id === 'donne-biryani');
    const buns = boot.body.menu.find((d) => d.id === 'mangalore-buns');
    assert.equal(donne?.available, false);
    assert.equal(buns?.available, false);

    // Every dish has a local /dishes/<id>.jpg image served cleanly with valid JPEG bytes
    for (const dish of boot.body.menu) {
      assert.equal(dish.image, `/dishes/${dish.id}.jpg`);
      const imgRes = await originalFetch(`${baseUrl}${dish.image}`);
      assert.equal(imgRes.status, 200, `Expected 200 for ${dish.image}`);
      assert.match(imgRes.headers.get('content-type') || '', /image\/jpeg/);
      const buf = Buffer.from(await imgRes.arrayBuffer());
      assert.ok(buf.length > 10_000, `${dish.image} too small (${buf.length} bytes)`);
      assert.equal(buf[0], 0xff);
      assert.equal(buf[1], 0xd8);
      assert.equal(buf[2], 0xff);
    }

    for (const spaPath of ['/', '/table/3', '/table/3/menu', '/dashboard']) {
      const res = await originalFetch(`${baseUrl}${spaPath}`);
      assert.equal(res.status, 200, `Expected 200 on ${spaPath}`);
      const html = await res.text();
      assert.match(html, /Namma Mane Tiffins/);
    }

    const notFound = await apiJson('/api/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.ok, false);
    assert.equal(notFound.body.code, 'NOT_FOUND');
  });

  it('(1) Hindi query recommends only available vegetarian meals <= ₹200 in Hindi', async () => {
    const res = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: {
        tableId: '1',
        text: 'Mujhe 200 rupaye ke andar ek vegetarian meal batao',
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.language, 'hi');
    assert.equal(res.body.session.language, 'hi');
    assert.match(res.body.reply, /[\u0900-\u097F]/, 'Reply should contain Devanagari Hindi script');

    const recs = res.body.recommendedDishes;
    assert.ok(recs.length >= 3, 'Should recommend available veg meals <= 200');
    for (const dish of recs) {
      assert.equal(dish.diet, 'veg');
      assert.equal(dish.category, 'Meals');
      assert.equal(dish.available, true);
      assert.equal(dish.image, `/dishes/${dish.id}.jpg`);
      assert.ok(dish.price <= 200, `${dish.transliteration} price ${dish.price} exceeds 200`);
    }
    const ids = recs.map((d) => d.id);
    assert.ok(ids.includes('bisi-bele-bath'));
    assert.ok(ids.includes('ragi-mudde-saaru'));
    assert.ok(ids.includes('vangi-bath'));
    assert.ok(!ids.includes('donne-biryani'));
    assert.ok(!ids.includes('kori-rotti'));
  });

  it('(2) English Q&A on Bisi Bele Bath + anaphoric peanut follow-up uses grounded menu facts', async () => {
    const t1 = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: {
        tableId: '2',
        text: 'What is Bisi Bele Bath? Is it spicy?',
      },
    });
    assert.equal(t1.status, 200);
    assert.equal(t1.body.language, 'en');
    assert.equal(t1.body.intent, 'dish_details');
    assert.match(t1.body.reply, /Bisi Bele Bath/i);
    assert.match(t1.body.reply, /₹130/);
    assert.match(t1.body.reply, /3\/5|medium spicy/i);
    assert.match(t1.body.reply, /cashews/i);

    const t2 = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: {
        tableId: '2',
        text: 'Does it have peanuts?',
      },
    });
    assert.equal(t2.status, 200);
    assert.equal(t2.body.language, 'en');
    assert.match(t2.body.reply, /\bno\b.*does not contain peanuts/i);
    assert.match(t2.body.reply, /dairy,\s*cashews/i);
    assert.deepEqual(t2.body.session.dietaryPrefs.allergies, []);
  });

  it('(3) Multi-item cart command adds two masala dosas and removes coffee with server total', async () => {
    const addCoffee = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '3', text: 'Add a filter coffee' },
    });
    assert.equal(addCoffee.status, 200);
    assert.equal(addCoffee.body.cart.total, 45);
    assert.equal(addCoffee.body.cart.itemCount, 1);

    const multi = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: {
        tableId: '3',
        text: 'Add two masala dosas and remove the coffee',
      },
    });
    assert.equal(multi.status, 200);
    assert.equal(multi.body.cart.items.length, 1);
    assert.equal(multi.body.cart.items[0].dishId, 'masala-dosa');
    assert.equal(multi.body.cart.items[0].quantity, 2);
    assert.equal(multi.body.cart.items[0].unitPrice, 95);
    assert.equal(multi.body.cart.items[0].lineTotal, 190);
    assert.equal(multi.body.cart.total, 190);
    assert.equal(multi.body.cart.itemCount, 2);
  });

  it('(4) Sold-out dishes (Donne Biryani, Mangalore Buns) are rejected and suggest available alternatives', async () => {
    const addDonne = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '4', text: 'Add Donne Biryani' },
    });
    assert.equal(addDonne.status, 200);
    assert.equal(addDonne.body.cart.items.length, 0);
    assert.match(addDonne.body.reply, /sold out/i);
    assert.ok(addDonne.body.recommendedDishes.length > 0);
    for (const alt of addDonne.body.recommendedDishes) {
      assert.equal(alt.available, true);
      assert.notEqual(alt.id, 'donne-biryani');
    }

    const askBuns = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '4', text: 'Do you have Mangalore Buns?' },
    });
    assert.equal(askBuns.status, 200);
    assert.match(askBuns.body.reply, /sold out/i);
    assert.ok(askBuns.body.recommendedDishes.length > 0);
    assert.ok(askBuns.body.recommendedDishes.every((d) => d.available === true));

    const restBlocked = await apiJson('/api/cart/4/items', {
      method: 'POST',
      body: { dishIdOrName: 'donne-biryani', quantity: 1 },
    });
    assert.equal(restBlocked.status, 409);
    assert.equal(restBlocked.body.code, 'DISH_SOLD_OUT');
    assert.ok(restBlocked.body.alternatives.length > 0);

    // Sold-out inquiry with vegetarian dietary preference returns only vegetarian alternatives
    await apiJson('/api/session/4/dietary', {
      method: 'PATCH',
      body: { dietaryPrefs: { vegetarian: true } },
    });
    const vegAskDonne = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '4', text: 'Do you have Donne Biryani?' },
    });
    assert.equal(vegAskDonne.status, 200);
    assert.match(vegAskDonne.body.reply, /sold out/i);
    assert.ok(vegAskDonne.body.recommendedDishes.length > 0);
    assert.ok(vegAskDonne.body.recommendedDishes.every((d) => d.diet === 'veg' && d.available === true));
  });

  it('(5) Two-step order placement: readback confirmation, cancellation, and explicit confirmation', async () => {
    await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '5', text: 'Add two masala dosas and one filter coffee' },
    });

    // Step 1: readback without placing order
    const prep1 = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '5', text: 'Place my order' },
    });
    assert.equal(prep1.status, 200);
    assert.equal(prep1.body.awaitingConfirmation, true);
    assert.equal(prep1.body.orderPlaced, null);
    assert.equal(prep1.body.confirmationSnapshot.total, 235);
    assert.match(prep1.body.reply, /Masala Dosa/i);
    assert.match(prep1.body.reply, /Filter Coffee/i);
    assert.match(prep1.body.reply, /₹235/);

    const dashBefore = await apiJson('/api/dashboard');
    assert.equal(dashBefore.body.orders.length, 0);

    // Cancel flow preserves cart and does not place order
    const cancel = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '5', text: 'no, cancel' },
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.awaitingConfirmation, false);
    assert.equal(cancel.body.confirmationSnapshot, null);
    assert.equal(cancel.body.orderPlaced, null);
    assert.equal(cancel.body.cart.total, 235);

    // Step 1 again -> Step 2 explicit confirmation
    await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '5', text: 'Place my order' },
    });
    const confirm = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '5', text: 'yes, confirm' },
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.awaitingConfirmation, false);
    assert.ok(confirm.body.orderPlaced);
    assert.equal(confirm.body.orderPlaced.status, 'New');
    assert.equal(confirm.body.orderPlaced.total, 235);
    assert.equal(confirm.body.cart.items.length, 0);
    assert.equal(confirm.body.cart.total, 0);
  });

  it('(6) Real-time dashboard & SSE emits order_created, order_updated, and menu_updated live', async () => {
    const sse = connectSseStream();
    await sse.readyPromise;
    try {
      const connEvt = await sse.waitForEvent((e) => e.type === 'connected');
      assert.equal(connEvt.data.ok, true);

      await apiJson('/api/cart/6/items', {
        method: 'POST',
        body: { dishIdOrName: 'masala-dosa', quantity: 2 },
      });
      await apiJson('/api/orders/6/confirm-preview', { method: 'POST', body: {} });
      const placed = await apiJson('/api/orders/6', {
        method: 'POST',
        body: { confirmed: true },
      });
      assert.equal(placed.status, 201);
      const orderId = placed.body.order.id;

      const orderCreatedEvt = await sse.waitForEvent(
        (e) => e.type === 'order_created' && e.data?.order?.id === orderId
      );
      assert.equal(orderCreatedEvt.data.order.status, 'New');

      const dash1 = await apiJson('/api/dashboard');
      assert.equal(dash1.status, 200);
      assert.ok(dash1.body.orders.some((o) => o.id === orderId && o.status === 'New'));

      for (const nextStatus of ['Preparing', 'Ready', 'Served']) {
        const upd = await apiJson(`/api/dashboard/orders/${orderId}/status`, {
          method: 'PATCH',
          body: { status: nextStatus },
        });
        assert.equal(upd.status, 200);
        assert.equal(upd.body.order.status, nextStatus);

        const evt = await sse.waitForEvent(
          (e) => e.type === 'order_updated' && e.data?.order?.id === orderId && e.data?.order?.status === nextStatus
        );
        assert.equal(evt.data.order.status, nextStatus);
      }

      // Toggle Masala Dosa to Sold Out
      const markOut = await apiJson('/api/dashboard/menu/masala-dosa/availability', {
        method: 'PATCH',
        body: { available: false },
      });
      assert.equal(markOut.status, 200);
      assert.equal(markOut.body.dish.available, false);

      const menuOutEvt = await sse.waitForEvent(
        (e) => e.type === 'menu_updated' && e.data?.dishId === 'masala-dosa' && e.data?.available === false
      );
      assert.equal(menuOutEvt.data.available, false);

      const blockedCart = await apiJson('/api/cart/6/items', {
        method: 'POST',
        body: { dishIdOrName: 'masala-dosa', quantity: 1 },
      });
      assert.equal(blockedCart.status, 409);
      assert.equal(blockedCart.body.code, 'DISH_SOLD_OUT');

      const aiRec = await apiJson('/api/assistant/turn', {
        method: 'POST',
        body: { tableId: '6', text: 'Recommend a breakfast dish' },
      });
      assert.ok(!aiRec.body.recommendedDishes.some((d) => d.id === 'masala-dosa'));

      // Toggle Masala Dosa back to Available
      const markIn = await apiJson('/api/dashboard/menu/masala-dosa/availability', {
        method: 'PATCH',
        body: { available: true },
      });
      assert.equal(markIn.status, 200);
      await sse.waitForEvent(
        (e) => e.type === 'menu_updated' && e.data?.dishId === 'masala-dosa' && e.data?.available === true
      );

      const allowedCart = await apiJson('/api/cart/6/items', {
        method: 'POST',
        body: { dishIdOrName: 'masala-dosa', quantity: 1 },
      });
      assert.equal(allowedCart.status, 200);
      assert.equal(allowedCart.body.cart.total, 95);
    } finally {
      sse.close();
    }
  });

  it('(7) Mid-conversation language switches cleanly to Kannada (script and Kanglish)', async () => {
    const enTurn = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '7', text: 'What is Idli Vada Sambar?' },
    });
    assert.equal(enTurn.body.language, 'en');

    const knScriptTurn = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '7', text: 'ನನಗೆ ಎರಡು ಮಸಾಲೆ ದೋಸೆ ಕೊಡಿ' },
    });
    assert.equal(knScriptTurn.status, 200);
    assert.equal(knScriptTurn.body.language, 'kn');
    assert.equal(knScriptTurn.body.session.language, 'kn');
    assert.match(knScriptTurn.body.reply, /[\u0C80-\u0CFF]/);
    assert.equal(knScriptTurn.body.cart.items[0].dishId, 'masala-dosa');
    assert.equal(knScriptTurn.body.cart.items[0].quantity, 2);

    // Kanglish switch from Hindi on Table 8
    const hiTurn = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '8', text: 'Mujhe 200 rupaye ke andar vegetarian meal batao' },
    });
    assert.equal(hiTurn.body.language, 'hi');

    const kanglishTurn = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '8', text: 'Nanage 150 rupayi olage veg tindi torisi' },
    });
    assert.equal(kanglishTurn.status, 200);
    assert.equal(kanglishTurn.body.language, 'kn');
    assert.match(kanglishTurn.body.reply, /[\u0C80-\u0CFF]/);
    assert.ok(kanglishTurn.body.recommendedDishes.every((d) => d.diet === 'veg' && d.price <= 150));
  });

  it('(8) Pure touch/REST fallback (no mic): cart CRUD, confirm-preview -> order, waiter, dietary, STT/TTS fallback', async () => {
    const sse = connectSseStream();
    await sse.readyPromise;
    try {
      // Dietary update via REST
      const dietRes = await apiJson('/api/session/1/dietary', {
        method: 'PATCH',
        body: { dietaryPrefs: { vegetarian: true, allergies: ['cashews'] } },
      });
      assert.equal(dietRes.status, 200);
      assert.equal(dietRes.body.dietaryPrefs.vegetarian, true);
      assert.deepEqual(dietRes.body.dietaryPrefs.allergies, ['cashews']);

      // Cart CRUD via REST
      const addRes = await apiJson('/api/cart/1/items', {
        method: 'POST',
        body: { dishIdOrName: 'neer-dosa', quantity: 2 },
      });
      assert.equal(addRes.status, 200);
      assert.equal(addRes.body.cart.total, 160);

      const patchRes = await apiJson('/api/cart/1/items/neer-dosa', {
        method: 'PATCH',
        body: { quantity: 3 },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.cart.total, 240);

      const addCoffee = await apiJson('/api/cart/1/items', {
        method: 'POST',
        body: { dishIdOrName: 'filter-coffee', quantity: 1 },
      });
      assert.equal(addCoffee.body.cart.total, 285);

      const delCoffee = await apiJson('/api/cart/1/items/filter-coffee', {
        method: 'DELETE',
      });
      assert.equal(delCoffee.status, 200);
      assert.equal(delCoffee.body.cart.total, 240);

      const getCart = await apiJson('/api/cart/1');
      assert.equal(getCart.status, 200);
      assert.equal(getCart.body.total, 240);

      // Direct order without confirmed: true must fail
      const unconfirmed = await apiJson('/api/orders/1', {
        method: 'POST',
        body: { confirmed: false },
      });
      assert.equal(unconfirmed.status, 400);
      assert.equal(unconfirmed.body.code, 'CONFIRMATION_REQUIRED');

      // Confirm-preview -> Place order
      const preview = await apiJson('/api/orders/1/confirm-preview', {
        method: 'POST',
        body: {},
      });
      assert.equal(preview.status, 200);
      assert.equal(preview.body.awaitingOrderConfirmation, true);
      assert.equal(preview.body.confirmationSnapshot.total, 240);

      const placed = await apiJson('/api/orders/1', {
        method: 'POST',
        body: { confirmed: true },
      });
      assert.equal(placed.status, 201);
      assert.equal(placed.body.order.status, 'New');
      assert.equal(placed.body.order.total, 240);

      // Waiter call + acknowledge
      const waiter = await apiJson('/api/waiter/1', {
        method: 'POST',
        body: { reason: 'Need water / cutlery' },
      });
      assert.equal(waiter.status, 201);
      const wcId = waiter.body.waiterCall.id;

      await sse.waitForEvent(
        (e) => e.type === 'waiter_called' && e.data?.action === 'created' && e.data?.waiterCall?.id === wcId
      );

      const ack = await apiJson(`/api/dashboard/waiter-calls/${wcId}/acknowledge`, {
        method: 'POST',
        body: {},
      });
      assert.equal(ack.status, 200);
      assert.equal(ack.body.waiterCall.acknowledged, true);

      // STT/TTS web_speech fallback shapes when no cloud keys are configured
      const stt = await apiJson('/api/voice/stt', {
        method: 'POST',
        body: { audioBase64: Buffer.from('dummy').toString('base64'), mimeType: 'audio/webm', languageHint: 'en' },
      });
      assert.equal(stt.status, 200);
      assert.equal(stt.body.ok, false);
      assert.equal(stt.body.fallback, 'web_speech');

      const tts = await apiJson('/api/voice/tts', {
        method: 'POST',
        body: { text: 'Welcome to Namma Mane Tiffins', language: 'en' },
      });
      assert.equal(tts.status, 200);
      assert.equal(tts.body.ok, false);
      assert.equal(tts.body.fallback, 'web_speech');
    } finally {
      sse.close();
    }
  });

  it('(9) Guardrails: off-menu honesty, persistent vegan+peanut memory, and secret-safe API failure fallback', async () => {
    // 9a. Off-menu item admits ignorance and offers waiter
    const offMenu = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'Do you have Paneer Butter Masala?' },
    });
    assert.equal(offMenu.status, 200);
    assert.match(offMenu.body.reply, /not on our menu|don't have/i);
    assert.match(offMenu.body.reply, /waiter/i);
    assert.equal(offMenu.body.cart.items.length, 0);

    // 9b. Dietary memory ("I am vegan and allergic to peanuts") persists & blocks Crispy Nippattu & non-vegan
    const setDiet = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '3', text: 'I am vegan and allergic to peanuts' },
    });
    assert.equal(setDiet.status, 200);
    assert.equal(setDiet.body.session.dietaryPrefs.vegan, true);
    assert.equal(setDiet.body.session.dietaryPrefs.vegetarian, true);
    assert.ok(setDiet.body.session.dietaryPrefs.allergies.includes('peanuts'));

    const snackRec = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '3', text: 'Suggest a snack' },
    });
    assert.equal(snackRec.status, 200);
    const snackIds = snackRec.body.recommendedDishes.map((d) => d.id);
    assert.ok(snackIds.includes('maddur-vada'));
    assert.ok(!snackIds.includes('crispy-nippattu'), 'Crispy Nippattu contains peanuts and must be excluded');
    assert.ok(!snackIds.includes('mangalore-goli-baje'), 'Goli Baje has dairy (non-vegan) and must be excluded');

    const blockPeanutAdd = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '3', text: 'Add Crispy Nippattu' },
    });
    assert.equal(blockPeanutAdd.status, 200);
    assert.equal(blockPeanutAdd.body.cart.items.length, 0);
    assert.match(blockPeanutAdd.body.reply, /dietary|peanuts|skipped/i);

    const blockNonVeganAdd = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '3', text: 'Add Mysore Pak' },
    });
    assert.equal(blockNonVeganAdd.status, 200);
    assert.equal(blockNonVeganAdd.body.cart.items.length, 0);

    // 9c. Simulated API failure triggers fallbackNlu seamlessly without leaking secrets
    const fakeSecret = 'SECRET_TEST_GEMINI_TOKEN_XYZ_999';
    setRuntimeKeys({ gemini: fakeSecret, sarvam: '' });

    const originalWarn = console.warn;
    const warnLogs = [];
    console.warn = (...args) => warnLogs.push(args.join(' '));

    try {
      globalThis.fetch = async (url, init) => {
        if (String(url).startsWith(baseUrl)) {
          return originalFetch(url, init);
        }
        return new Response(
          JSON.stringify({ error: { message: `Upstream error with ${fakeSecret}` } }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const failRes = await apiJson('/api/assistant/turn', {
        method: 'POST',
        body: { tableId: '4', text: 'Mujhe 200 rupaye ke andar ek vegetarian meal batao' },
      });
      assert.equal(failRes.status, 200);
      assert.equal(failRes.body.engine, 'fallback_nlu');
      assert.equal(failRes.body.language, 'hi');
      assert.ok(failRes.body.recommendedDishes.length >= 3);
      assert.ok(!failRes.raw.includes(fakeSecret), 'Secret leaked in HTTP response');

      // Pure allergy statement under API failure fallback should confirm saved allergy, not say unclear
      const pureAllergyRes = await apiJson('/api/assistant/turn', {
        method: 'POST',
        body: { tableId: '4', text: 'I am allergic to peanuts' },
      });
      assert.equal(pureAllergyRes.status, 200);
      assert.equal(pureAllergyRes.body.engine, 'fallback_nlu');
      assert.ok(pureAllergyRes.body.session.dietaryPrefs.allergies.includes('peanuts'));
      assert.notEqual(pureAllergyRes.body.intent, 'off_menu_or_unclear');
      assert.match(pureAllergyRes.body.reply, /dietary|peanuts|saved/i);

      // STT/TTS failure with key configured also falls back cleanly without leaking secret
      const sttFail = await apiJson('/api/voice/stt', {
        method: 'POST',
        body: { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm' },
      });
      assert.equal(sttFail.status, 200);
      assert.equal(sttFail.body.ok, false);
      assert.equal(sttFail.body.fallback, 'web_speech');
      assert.ok(!sttFail.raw.includes(fakeSecret));

      const ttsFail = await apiJson('/api/voice/tts', {
        method: 'POST',
        body: { text: 'Hello', language: 'en' },
      });
      assert.equal(ttsFail.status, 200);
      assert.equal(ttsFail.body.ok, false);
      assert.equal(ttsFail.body.fallback, 'web_speech');
      assert.ok(!ttsFail.raw.includes(fakeSecret));

      for (const line of warnLogs) {
        assert.ok(!line.includes(fakeSecret), 'Secret leaked in console.warn log');
      }
    } finally {
      console.warn = originalWarn;
      globalThis.fetch = originalFetch;
    }
  });

  it('(10) Hybrid AI tool-calling loop enforces tool-layer confirmation guard and filters thought parts', async () => {
    setRuntimeKeys({ gemini: 'TEST_MOCKED_GEMINI_KEY', sarvam: '' });
    let round = 0;

    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith(baseUrl)) {
        return originalFetch(url, init);
      }
      round += 1;
      if (round === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: 'Internal thinking should be skipped' },
                    {
                      functionCall: {
                        name: 'add_to_cart',
                        args: { dishIdOrName: 'masala-dosa', quantity: 2 },
                      },
                    },
                    {
                      functionCall: {
                        name: 'place_order',
                        args: { confirmed: true },
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Secret thought tokens' },
                  { text: 'Added 2x Masala Dosa (ಮಸಾಲೆ ದೋಸೆ) for ₹190. Please say "place my order" when you are ready to confirm.' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const res = await apiJson('/api/assistant/turn', {
        method: 'POST',
        body: { tableId: '5', text: 'Add two masala dosas and place order' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.engine, 'gemini');
      assert.equal(res.body.orderPlaced, null);
      assert.equal(res.body.cart.total, 190);
      assert.ok(!res.body.reply.includes('Secret thought tokens'));
      assert.match(res.body.reply, /Masala Dosa/);

      const placeCall = res.body.toolCalls.find((tc) => tc.name === 'place_order');
      assert.ok(placeCall);
      assert.equal(placeCall.result.ok, false);
      assert.equal(placeCall.result.code, 'CONFIRMATION_READBACK_REQUIRED');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('(11) Keyless mode runs full Hindi/English/Kannada/cart/order/dashboard flow with zero API keys', async () => {
    setRuntimeKeys({ gemini: '', sarvam: '' });

    const health = await apiJson('/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body.keysConfigured, { gemini: false, sarvam: false });
    assert.equal(health.body.aiProvider, 'fallback_nlu');
    assert.equal(health.body.voiceProvider, 'web_speech');

    const boot = await apiJson('/api/bootstrap?tableId=2');
    assert.equal(boot.status, 200);
    assert.equal(boot.body.capabilities.cloudAi, false);
    assert.equal(boot.body.capabilities.cloudVoice, false);

    // Hindi turn
    const hiRes = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'Mujhe 200 rupaye ke andar ek vegetarian meal batao' },
    });
    assert.equal(hiRes.status, 200);
    assert.equal(hiRes.body.engine, 'fallback_nlu');
    assert.equal(hiRes.body.language, 'hi');
    assert.ok(hiRes.body.recommendedDishes.every((d) => d.diet === 'veg' && d.price <= 200));

    // English turn
    const enRes = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'What is Bisi Bele Bath? Is it spicy?' },
    });
    assert.equal(enRes.status, 200);
    assert.equal(enRes.body.engine, 'fallback_nlu');
    assert.equal(enRes.body.language, 'en');
    assert.match(enRes.body.reply, /Bisi Bele Bath/i);

    // Kannada switch + cart addition
    const knRes = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'ನನಗೆ ಎರಡು ಮಸಾಲೆ ದೋಸೆ ಕೊಡಿ' },
    });
    assert.equal(knRes.status, 200);
    assert.equal(knRes.body.engine, 'fallback_nlu');
    assert.equal(knRes.body.language, 'kn');
    assert.equal(knRes.body.cart.total, 190);
    assert.equal(knRes.body.cart.itemCount, 2);

    // Two-step order flow + dashboard update
    const preview = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'Place my order' },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.awaitingConfirmation, true);
    assert.equal(preview.body.orderPlaced, null);

    const confirmed = await apiJson('/api/assistant/turn', {
      method: 'POST',
      body: { tableId: '2', text: 'yes, confirm' },
    });
    assert.equal(confirmed.status, 200);
    assert.ok(confirmed.body.orderPlaced);
    assert.equal(confirmed.body.orderPlaced.status, 'New');
    assert.equal(confirmed.body.orderPlaced.total, 190);

    const dash = await apiJson('/api/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.body.orders.some((o) => o.id === confirmed.body.orderPlaced.id));

    const prep = await apiJson(`/api/dashboard/orders/${confirmed.body.orderPlaced.id}/status`, {
      method: 'PATCH',
      body: { status: 'Preparing' },
    });
    assert.equal(prep.status, 200);
    assert.equal(prep.body.order.status, 'Preparing');
  });
});
