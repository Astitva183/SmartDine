import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import type { MenuItem } from '../shared/src/index.ts';
import { MenuRepository, TicketRepository } from '../server/src/db/repository.ts';
import { DinerRepository } from '../server/src/db/dinerRepository.ts';
import { createMenuRouter } from '../server/src/routes/menu.ts';
import { createTicketsRouter } from '../server/src/routes/tickets.ts';
import { createSessionsRouter } from '../server/src/routes/sessions.ts';
import { createOrdersRouter, normalisePhone } from '../server/src/routes/orders.ts';
import { createStaffRouter } from '../server/src/routes/staff.ts';
import { computeBill } from '../server/src/diner/billing.ts';
import { applyCartOperations } from '../server/src/diner/cart.ts';
import { toDinerMenuItem } from '../server/src/diner/menuDetails.ts';
import { recommendByRules } from '../server/src/diner/recommender.ts';
import type { ServerEnv } from '../server/src/env.ts';
import { createMemorySupabase } from './helpers/memorySupabase.ts';

const seedMenu = JSON.parse(fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')) as MenuItem[];
const dinerMenu = seedMenu.map(toDinerMenuItem);

function env(over: Partial<ServerEnv> = {}): ServerEnv {
  return {
    demoMode: true,
    port: 0,
    sttProvider: 'sarvam',
    sttApiKey: '',
    sarvamSttModel: 'saaras:v4',
    ttsProvider: 'sarvam',
    sarvamTtsModel: 'bulbul:v3',
    sarvamTtsSpeaker: '',
    sarvamTtsPace: 1,
    googlePlacesApiKey: '',
    googlePlaceId: '',
    llmProvider: 'gemini',
    llmModel: 'gemini-3.5-flash-lite',
    geminiApiKey: '',
    supabaseUrl: '',
    supabaseServiceRoleKey: '',
    staffApiKey: '',
    requireTableToken: false,
    publicAppUrl: 'http://localhost:5173',
    ...over,
  };
}

function server(e = env()) {
  const db = createMemorySupabase({
    menu_items: seedMenu,
    dining_tables: Array.from({ length: 12 }, (_, i) => ({ table_number: i + 1, label: `Table ${i + 1}`, qr_token: `tok${i + 1}abcdef`, active: true })),
  });
  const menuRepo = new MenuRepository(db as never);
  const ticketRepo = new TicketRepository(db as never);
  const dinerRepo = new DinerRepository(db as never, ticketRepo);
  const deps = { env: e, restaurant: 'Namma Darshini', getMenuRepo: () => menuRepo, getDinerRepo: () => dinerRepo };
  const app = express();
  app.use(express.json());
  app.use('/api/menu', createMenuRouter(() => menuRepo));
  app.use('/api/tickets', createTicketsRouter(() => ticketRepo, { onClosed: (id) => dinerRepo.onTicketClosed(id) }));
  app.use('/api/sessions', createSessionsRouter(deps));
  app.use('/api/orders', createOrdersRouter(deps));
  app.use('/api/staff', createStaffRouter(deps));
  return { app, db };
}

async function call(app: express.Express, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const s = app.listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  const { port } = s.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (await res.json()) as any };
  } finally {
    s.close();
  }
}

test('Menu API carries what a diner needs: description, ingredients, spice and diet', async () => {
  const { app } = server();
  const r = await call(app, 'GET', '/api/menu');
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 28);
  const dosa = r.body.items.find((i: { id: string }) => i.id === 'masala_dosa');
  assert.match(dosa.description, /potato/);
  assert.ok(dosa.ingredients.includes('urad dal'));
  assert.equal(dosa.is_veg, true);
  const egg = r.body.items.find((i: { id: string }) => i.id === 'egg_dosa');
  assert.equal(egg.is_veg, false, 'egg dishes are non-vegetarian');
  for (const item of r.body.items) assert.ok(item.description, `${item.id} has a description`);
});

test('Scanning the QR starts a table session; a second phone joins the same one; a wrong token is refused', async () => {
  const { app } = server();
  const first = await call(app, 'POST', '/api/sessions', { table_number: 4, language: 'kn' });
  assert.equal(first.status, 201);
  assert.equal(first.body.session.language, 'kn');
  assert.match(first.body.greeting, /ನಮ್ಮ ದರ್ಶಿನಿ/, 'the Kannada greeting names the restaurant');
  assert.match(first.body.greeting, /ಅಲರ್ಜಿ/, 'and asks about allergies before anything is suggested');
  const second = await call(app, 'POST', '/api/sessions', { table_number: 4 });
  assert.equal(second.status, 200);
  assert.equal(second.body.joined, true);
  assert.equal(second.body.session.id, first.body.session.id);

  assert.equal((await call(app, 'POST', '/api/sessions', { table_number: 5, token: 'wrong' })).status, 403);
  assert.equal((await call(app, 'POST', '/api/sessions', { table_number: 5, token: 'tok5abcdef' })).status, 201);
  assert.equal((await call(app, 'POST', '/api/sessions', { table_number: 99 })).status, 404);

  const strict = server(env({ requireTableToken: true }));
  assert.equal((await call(strict.app, 'POST', '/api/sessions', { table_number: 1 })).status, 403);
});

test('Rule-based assistant: recommends within diet and budget, remembers allergies, explains dishes, edits the cart', async () => {
  const { app, db } = server();
  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 2 });
  const sid = body.session.id;
  const say = async (message: string) => {
    const r = await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message });
    if (process.env.DEBUG_DINER) console.log(message, '=>', JSON.stringify({ i: r.body.intent, reply: r.body.reply, recs: r.body.recommendations?.map((x: { menu_item_id: string }) => x.menu_item_id), cart: r.body.cart?.lines?.map((l: { menu_item_id: string; quantity: number; modifiers: string[] }) => [l.menu_item_id, l.quantity, l.modifiers]), err: r.body.error }));
    return r;
  };

  const veg = await say('Recommend something vegetarian under 80');
  assert.equal(veg.status, 200);
  assert.equal(veg.body.intent, 'recommend');
  assert.ok(veg.body.recommendations.length > 0);
  for (const r of veg.body.recommendations) {
    const item = dinerMenu.find((m) => m.id === r.menu_item_id)!;
    assert.ok(item.is_veg && item.price <= 80, `${item.name} fits veg under ₹80`);
  }

  const allergy = await say('I am allergic to nuts, suggest something');
  assert.deepEqual(allergy.body.preferences.avoid, ['nuts']);
  for (const r of allergy.body.recommendations) {
    const item = dinerMenu.find((m) => m.id === r.menu_item_id)!;
    assert.ok(!item.contains.includes('nuts') && !/cashew|almond|peanut/.test(item.ingredients.join(' ')), `${item.name} has no nuts`);
  }

  const info = await say('What is bisi bele bath?');
  assert.equal(info.body.intent, 'dish_info');
  assert.equal(info.body.dish_info_id, 'bisi_bele_bath');
  assert.match(info.body.reply, /tamarind/);

  const add = await say('add two masala dosa no onion');
  assert.equal(add.body.intent, 'add_to_cart');
  const line = add.body.cart.lines.find((l: { menu_item_id: string }) => l.menu_item_id === 'masala_dosa');
  assert.equal(line.quantity, 2);
  assert.ok(line.modifiers.includes('no onion'));
  assert.equal(add.body.cart.subtotal, 180);

  const one = await say('a tea please');
  assert.ok(one.body.cart.lines.some((l: { menu_item_id: string; quantity: number }) => l.menu_item_id === 'tea' && l.quantity === 1), 'one tea added');

  // Filter Coffee is sold out in the seed menu
  const soldOut = await say('filter coffee please');
  assert.match(soldOut.body.reply, /sold out/);
  assert.ok(!soldOut.body.recommendations.some((r: { menu_item_id: string }) => r.menu_item_id === 'filter_coffee'), 'a sold-out dish is never offered');
  assert.ok(!soldOut.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'filter_coffee'), 'or added');

  const water = await say('can we get some water');
  assert.equal(water.body.service_request.kind, 'water');
  assert.equal(db.tables.service_requests.length, 1);
  await say('water please');
  assert.equal(db.tables.service_requests.length, 1, 'a second ask does not call twice');

  const done = await say("that's all, place the order");
  assert.equal(done.body.confirm_order, true, 'the assistant asks to confirm; it never sends by itself');
  assert.equal(db.tables.tickets.length, 0);

  const history = await call(app, 'GET', `/api/sessions/${sid}/messages`);
  assert.equal(history.body.messages.length, 18);
});

test('Gemini assistant output is checked against the menu: no invented dishes, no allergens, no unknown notes', async () => {
  const realFetch = globalThis.fetch;
  const modelOutput = {
    reply: 'ನಿಮಗೆ ಇವು ಇಷ್ಟವಾಗಬಹುದು.',
    intent: 'recommend',
    recommendations: [
      { menu_item_id: 'butter_chicken', reason: 'invented' },
      { menu_item_id: 'rava_dosa', reason: 'has cashew' },
      { menu_item_id: 'idli', reason: 'soft and mild' },
      { menu_item_id: 'idli', reason: 'duplicate' },
    ],
    dish_info_id: 'not_a_dish',
    operations: [
      { op: 'add_item', menu_item_id: 'masala_dosa', quantity: 1, modifiers: ['extra cheese'] },
      { op: 'add_item', menu_item_id: 'pizza', quantity: 1, modifiers: [] },
      { op: 'drop_table' },
    ],
    preferences: { avoid: ['cashew', 'onion'] },
    confirm_order: false,
    staff_request: null,
    suggestions: ['ಸಿಹಿ ಏನಿದೆ?'],
  };
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes('generativelanguage')) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelOutput) }] } }] }), { status: 200 });
    }
    return realFetch(url, init);
  }) as typeof fetch;
  try {
    const { app } = server(env({ demoMode: false, geminiApiKey: 'test-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 3, language: 'kn' });
    const r = await call(app, 'POST', `/api/sessions/${body.session.id}/assistant`, { message: 'mild food without nuts or onion' });
    assert.equal(r.status, 200);
    assert.equal(r.body.provider, 'gemini');
    assert.deepEqual(r.body.recommendations.map((x: { menu_item_id: string }) => x.menu_item_id), ['idli']);
    assert.equal(r.body.dish_info_id, null);
    assert.deepEqual(r.body.preferences.avoid.sort(), ['nuts', 'onion']);
    const dosa = r.body.cart.lines.find((l: { menu_item_id: string }) => l.menu_item_id === 'masala_dosa');
    assert.ok(dosa, 'the real dish was added');
    assert.ok(!dosa.modifiers.includes('extra cheese'), 'a note the kitchen does not offer is dropped');
    assert.ok(dosa.modifiers.includes('no onion'), 'the table avoids onion, so the dish gets "no onion"');
    assert.equal(r.body.cart.lines.length, 1, 'the invented pizza is not added');
    // Rava Dosa (cashew) was named, so the words and chips are replaced, whatever script they were in
    assert.notEqual(r.body.reply, modelOutput.reply);
    assert.match(r.body.reply, /Idli/);
    assert.ok(!r.body.suggestions.includes('ಸಿಹಿ ಏನಿದೆ?'));

    // A dish named only in the text (Kannada script) is caught through "mentioned"
    Object.assign(modelOutput, {
      reply: 'ಕೇಸರಿ ಬಾತ್ ಗೋಡಂಬಿ ಮುಕ್ತವಾಗಿದೆ.',
      recommendations: [{ menu_item_id: 'mysore_pak', reason: 'sweet' }],
      mentioned: ['kesari_bath', 'mysore_pak'],
      operations: [],
      suggestions: ['ಕೇಸರಿ ಬಾತ್ ಸೇರಿಸಿ'],
    });
    const sweet = await call(app, 'POST', `/api/sessions/${body.session.id}/assistant`, { message: 'ಏನಾದರೂ ಸಿಹಿ' });
    assert.ok(!sweet.body.reply.includes('ಕೇಸರಿ'), 'the cashew dish is not suggested to a table that avoids nuts');
    assert.ok(!sweet.body.suggestions.some((x: string) => x.includes('ಕೇಸರಿ')));
    assert.match(sweet.body.reply, /Mysore Pak/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Gemini failure falls back to the rules assistant instead of failing the diner', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) =>
    String(url).includes('generativelanguage') ? new Response('{"error":{"message":"down"}}', { status: 503 }) : realFetch(url, init)) as typeof fetch;
  try {
    const { app } = server(env({ demoMode: false, geminiApiKey: 'test-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 6 });
    const r = await call(app, 'POST', `/api/sessions/${body.session.id}/assistant`, { message: 'suggest something spicy' });
    assert.equal(r.status, 200);
    assert.equal(r.body.provider, 'rules');
    assert.ok(r.body.recommendations.length > 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Full diner journey: cart -> order on the kitchen display -> second round -> stages -> bill -> feedback -> loyalty -> close', async () => {
  const { app, db } = server();
  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 7, language: 'en' });
  const sid = body.session.id;

  assert.equal((await call(app, 'POST', `/api/sessions/${sid}/order`)).status, 400, 'empty cart');
  assert.equal((await call(app, 'PUT', `/api/sessions/${sid}/cart`, { lines: [{ menu_item_id: 'pizza', quantity: 1 }] })).status, 400);
  assert.equal((await call(app, 'PUT', `/api/sessions/${sid}/cart`, { lines: [{ menu_item_id: 'idli', quantity: 1, modifiers: ['extra cheese'] }] })).status, 400);

  const cart = await call(app, 'PUT', `/api/sessions/${sid}/cart`, {
    lines: [
      { menu_item_id: 'masala_dosa', quantity: 2, modifiers: ['no onion'] },
      { menu_item_id: 'idli', quantity: 1, modifiers: [] },
    ],
    order_note: 'Less spicy please',
  });
  assert.equal(cart.status, 200);
  assert.equal(cart.body.cart.subtotal, 230);

  const placed = await call(app, 'POST', `/api/sessions/${sid}/order`);
  assert.equal(placed.status, 201);
  assert.equal(placed.body.order.stage, 'placed');
  assert.match(placed.body.order.order_code, /^SD-07-\d{4}$/);
  const ticketId = placed.body.order.ticket_id;
  const ticket = db.tables.tickets[0];
  assert.equal(ticket.waiter_name, 'SmartDine AI');
  assert.equal(ticket.source, 'diner_ai');
  assert.match(String(ticket.raw_transcript), /Less spicy/);

  const kitchen = await call(app, 'GET', '/api/tickets');
  assert.equal(kitchen.body.tickets.length, 1, 'the kitchen display sees the diner order');

  const view = await call(app, 'GET', `/api/sessions/${sid}`);
  assert.equal(view.body.session.status, 'ordered');
  assert.equal(view.body.cart.item_count, 0);
  assert.equal(view.body.order.ticket_id, ticketId);

  // One more round from the same table goes onto the same ticket
  const more = await call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'tea', quantity: 2 });
  assert.equal(more.status, 201, JSON.stringify(more.body));
  const again = await call(app, 'POST', `/api/sessions/${sid}/order`);
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal(again.body.added_to_existing, true);
  assert.equal(again.body.order.ticket_id, ticketId);
  assert.equal(db.tables.tickets.length, 1);
  assert.equal(again.body.order.items.length, 3);

  // Kitchen works through it; the diner sees the stage move
  const items = db.tables.ticket_items.filter((i) => i.ticket_id === ticketId);
  const dosaItem = items.find((i) => i.menu_item_id === 'masala_dosa')!;
  await call(app, 'PATCH', `/api/tickets/${ticketId}/items/${dosaItem.id}`, { item_status: 'acknowledged' });
  let order = await call(app, 'GET', `/api/orders/${ticketId}?session_id=${sid}`);
  assert.equal(order.body.order.stage, 'preparing');
  assert.ok(order.body.order.estimate_minutes >= 1);
  await call(app, 'POST', `/api/tickets/${ticketId}/ready-all`);
  order = await call(app, 'GET', `/api/orders/${ticketId}?session_id=${sid}`);
  assert.equal(order.body.order.stage, 'ready');
  assert.equal(order.body.order.estimate_minutes, null);
  const served = await call(app, 'POST', `/api/orders/${ticketId}/served`);
  assert.equal(served.body.order.stage, 'served');

  // Another table's session cannot read this order
  const other = await call(app, 'POST', '/api/sessions', { table_number: 8 });
  assert.equal((await call(app, 'GET', `/api/orders/${ticketId}?session_id=${other.body.session.id}`)).status, 404);

  // Bill: 2×90 + 50 + 2×35 = 300, GST 5% = 15, total 315
  const bill = await call(app, 'GET', `/api/orders/${ticketId}/bill?session_id=${sid}`);
  assert.equal(bill.body.bill.subtotal, 300);
  assert.equal(bill.body.bill.cgst, 7.5);
  assert.equal(bill.body.bill.sgst, 7.5);
  assert.equal(bill.body.bill.total, 315);
  assert.equal(bill.body.bill.round_off, 0);

  assert.equal((await call(app, 'POST', `/api/orders/${ticketId}/feedback`, { session_id: sid, rating: 6 })).status, 400);
  assert.equal((await call(app, 'POST', `/api/orders/${ticketId}/feedback`, { session_id: sid, rating: 5, comment: 'Crisp dosa!' })).status, 201);
  assert.equal((await call(app, 'POST', `/api/orders/${ticketId}/feedback`, { session_id: sid, rating: 4 })).status, 409);

  assert.equal((await call(app, 'POST', `/api/orders/${ticketId}/loyalty`, { session_id: sid, phone: '98450', whatsapp_consent: true })).status, 400);
  assert.equal((await call(app, 'POST', `/api/orders/${ticketId}/loyalty`, { session_id: sid, phone: '9845012345', whatsapp_consent: false })).status, 400);
  const joined = await call(app, 'POST', `/api/orders/${ticketId}/loyalty`, { session_id: sid, phone: '98450 12345', name: 'Asha', whatsapp_consent: true });
  assert.equal(joined.status, 201);
  assert.equal(joined.body.loyalty.points_this_order, 31);
  assert.equal(joined.body.loyalty.phone_masked, '+91••••••2345');
  const twice = await call(app, 'POST', `/api/orders/${ticketId}/loyalty`, { session_id: sid, phone: '9845012345', whatsapp_consent: true });
  assert.equal(twice.body.loyalty.points, 31, 'points are given once per order');

  // Staff close the ticket: the table session ends and the table is free for the next diners
  await call(app, 'POST', `/api/tickets/${ticketId}/close`);
  const closed = await call(app, 'GET', `/api/sessions/${sid}`);
  assert.equal(closed.body.session.status, 'closed');
  assert.equal((await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'hi' })).status, 409);
  const next = await call(app, 'POST', '/api/sessions', { table_number: 7 });
  assert.equal(next.status, 201);
  assert.notEqual(next.body.session.id, sid);
});

test('Staff routes: QR links, calls from tables, insights; locked behind STAFF_API_KEY when set', async () => {
  const { app } = server(env({ staffApiKey: 'kitchen-secret' }));
  assert.equal((await call(app, 'GET', '/api/staff/tables')).status, 401);
  const key = { 'x-staff-key': 'kitchen-secret' };
  const tables = await call(app, 'GET', '/api/staff/tables', undefined, key);
  assert.equal(tables.body.tables[3].qr_url, 'http://localhost:5173/table/4?t=tok4abcdef');

  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 4 });
  const sid = body.session.id;
  await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'suggest something with high protein' });
  await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'add one egg dosa' });
  const call1 = await call(app, 'POST', `/api/sessions/${sid}/service-requests`, { kind: 'bill' });
  assert.equal(call1.status, 201);
  const open = await call(app, 'GET', '/api/staff/service-requests', undefined, key);
  assert.equal(open.body.requests.length, 1);
  const ack = await call(app, 'PATCH', `/api/staff/service-requests/${call1.body.request.id}`, { status: 'done' }, key);
  assert.equal(ack.body.request.status, 'done');

  const placed = await call(app, 'POST', `/api/sessions/${sid}/order`);
  await call(app, 'POST', `/api/orders/${placed.body.order.ticket_id}/feedback`, { session_id: sid, rating: 4, comment: 'Good' });

  const report = await call(app, 'GET', '/api/staff/insights?days=7', undefined, key);
  const ins = report.body.insights;
  assert.equal(ins.orders, 1);
  assert.equal(ins.diner_orders, 1);
  assert.equal(ins.revenue, 95);
  assert.equal(ins.top_dishes[0].menu_item_id, 'egg_dosa');
  assert.equal(ins.rating.average, 4);
  assert.equal(ins.assistant.conversations, 1);
  assert.equal(ins.assistant.conversion_rate, 1);
  assert.ok(ins.assistant.intents.recommend >= 1);
});

test('Pure helpers: cart merge, combo budget, bill rounding, phone numbers', () => {
  const cart = applyCartOperations([], [
    { op: 'add_item', menu_item_id: 'idli', quantity: 1, modifiers: [] },
    { op: 'add_item', menu_item_id: 'idli', quantity: 2, modifiers: [] },
    { op: 'add_item', menu_item_id: 'idli', quantity: 1, modifiers: ['extra chutney'] },
  ]);
  assert.equal(cart.length, 2, 'same dish, same notes merge');
  assert.equal(cart[0].quantity, 3);
  const removed = applyCartOperations(cart, [{ op: 'remove_item', target: cart[1].line_id }]);
  assert.equal(removed.length, 1);

  const combo = recommendByRules('a full meal under 200', dinerMenu, {}, 'en');
  assert.ok(combo.items.length >= 2);
  assert.ok(combo.total <= 200);
  assert.equal(combo.total, combo.items.reduce((n, x) => n + x.item.price, 0));

  const nonVeg = recommendByRules('non veg food', dinerMenu, {}, 'en');
  assert.ok(nonVeg.items.every((x) => !x.item.is_veg));

  const menuById = new Map(seedMenu.map((m) => [m.id, m]));
  const bill = computeBill(
    {
      id: '00000000-0000-4000-a000-000000000001', table_number: 1, status: 'sent', waiter_name: 'x', raw_transcript: '', created_at: '', updated_at: '', revision: 1,
      items: [
        { id: 'a', ticket_id: 't', menu_item_id: 'tea', quantity: 1, modifiers: [], item_status: 'new', is_changed: false, change_note: null },
        { id: 'b', ticket_id: 't', menu_item_id: 'tea', quantity: 1, modifiers: ['less sugar'], item_status: 'new', is_changed: false, change_note: null },
        { id: 'c', ticket_id: 't', menu_item_id: 'idli', quantity: 1, modifiers: [], item_status: 'removed', is_changed: false, change_note: null },
      ],
    },
    menuById,
    'Namma Darshini'
  );
  assert.equal(bill.lines.length, 1, 'one line per dish, removed dishes not billed');
  assert.equal(bill.subtotal, 70);
  assert.equal(bill.total, 74); // 70 + 3.50 = 73.50 -> 74

  assert.equal(normalisePhone('098450 12345'), '+919845012345');
  assert.equal(normalisePhone('+447700900123'), '+447700900123');
  assert.equal(normalisePhone('12345'), null);
});

test('Sarvam speaks the assistant: Bulbul request in the table language, spoken replies, and text still works if speech fails', async () => {
  const realFetch = globalThis.fetch;
  const sent: Array<Record<string, unknown>> = [];
  let ttsDown = false;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url) === 'https://api.sarvam.ai/text-to-speech') {
      assert.equal((init?.headers as Record<string, string>)['api-subscription-key'], 'sarvam-key');
      sent.push(JSON.parse(String(init?.body)));
      if (ttsDown) return new Response('{"error":{"message":"Quota Exceeded"}}', { status: 429 });
      return new Response(JSON.stringify({ request_id: 'r1', audios: [Buffer.from(`ID3-audio-${sent.length}`).toString('base64')] }), { status: 200 });
    }
    return realFetch(url, init);
  }) as typeof fetch;
  try {
    const { app } = server(env({ sttApiKey: 'sarvam-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 9, language: 'kn' });
    const sid = body.session.id;

    const r = await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'What is bisi bele bath?', speak: true });
    assert.equal(r.status, 200);
    assert.equal(r.body.speech.mime, 'audio/mpeg');
    assert.equal(Buffer.from(r.body.speech.audio_base64, 'base64').toString(), 'ID3-audio-1');
    assert.equal(r.body.speech.voice, 'neha', 'the Kannada voice');
    assert.equal(sent[0].language_code, 'kn-IN');
    assert.equal(sent[0].model, 'bulbul:v3');
    assert.equal(sent[0].output_audio_codec, 'mp3');
    assert.equal(sent[0].enable_preprocessing, true);

    const quiet = await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'hi' });
    assert.equal(quiet.body.speech, undefined, 'no speech unless asked');
    assert.equal(sent.length, 1);

    // Same words again come from the cache, not another Sarvam call
    await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'What is bisi bele bath?', speak: true });
    assert.equal(sent.length, 1);

    // The speech endpoint returns playable audio; prices are read as rupees
    const s = app.listen(0, '127.0.0.1');
    await new Promise((res) => s.once('listening', res));
    const { port } = s.address() as { port: number };
    const audio = await realFetch(`http://127.0.0.1:${port}/api/sessions/${sid}/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Masala Dosa is ₹90.' }),
    });
    s.close();
    assert.equal(audio.status, 200);
    assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), 'ID3-audio-2');
    assert.equal(sent[1].text, 'Masala Dosa is 90 rupees.');

    ttsDown = true;
    const down = await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'suggest something mild', speak: true });
    assert.equal(down.status, 200, 'the reply still arrives');
    assert.equal(down.body.speech, null);
    assert.match(down.body.speech_error, /quota/i);
    assert.ok(down.body.reply);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Regression: Hinglish multi-dish + aur bas adds items, reports sold-out, formats ₹1,020, and does not leak line modifiers to table prefs', async () => {
  const { app } = server();
  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 10, language: 'en' });
  const sid = body.session.id;

  // Partial modifier on a dish order must stay split and NOT poison table-wide avoid
  const split = await call(app, 'POST', `/api/sessions/${sid}/assistant`, {
    message: 'add two masala dosa, one no onion',
  });
  assert.equal(split.status, 200);
  assert.equal(split.body.cart.lines.length, 2, 'plain and no-onion lines stay distinct');
  assert.equal(split.body.preferences.avoid ?? undefined, undefined, 'dish modifier must not become table allergy');

  // Clear cart and test multi-dish Hinglish + "aur bas" with Filter Coffee sold out
  await call(app, 'PUT', `/api/sessions/${sid}/cart`, { lines: [] });
  const orderRes = await call(app, 'POST', `/api/sessions/${sid}/assistant`, {
    message: '2 idli, 4 masala dosa aur 5 filter coffee aur bas.',
  });
  assert.equal(orderRes.status, 200);
  assert.equal(orderRes.body.confirm_order, true);
  assert.equal(orderRes.body.cart.item_count, 6);
  assert.equal(orderRes.body.cart.subtotal, 460);
  assert.match(orderRes.body.reply, /Added to your cart:.*2× Idli.*4× Masala Dosa/);
  assert.match(orderRes.body.reply, /Filter Coffee: sold out/);
  assert.match(orderRes.body.reply, /6 items, ₹460 in all/);

  // Make Filter Coffee available and reach ₹1,020 total -> formatted as ₹1,020 (matching UI button)
  await call(app, 'PATCH', '/api/menu/filter_coffee/availability', { available: true });
  const topUp = await call(app, 'POST', `/api/sessions/${sid}/assistant`, {
    message: '2 masala dosa, 2 idli, 7 filter coffee aur bas',
  });
  assert.equal(topUp.status, 200);
  assert.equal(topUp.body.confirm_order, true);
  assert.equal(topUp.body.cart.subtotal, 1020);
  assert.match(topUp.body.reply, /₹1,020 in all/);

  // Concurrent cart/item additions on the same session must not lose updates
  const c1 = call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'tea', quantity: 1 });
  const c2 = call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'medu_vada', quantity: 1 });
  await Promise.all([c1, c2]);
  const afterConcurrent = await call(app, 'GET', `/api/sessions/${sid}`);
  assert.ok(afterConcurrent.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'tea'));
  assert.ok(afterConcurrent.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'medu_vada'));

  // Atomic order_note passed on POST /order is saved on round 1 and appended on round 2
  const placed1 = await call(app, 'POST', `/api/sessions/${sid}/order`, { order_note: 'Serve hot' });
  assert.equal(placed1.status, 201);
  assert.equal(placed1.body.order.note, 'Serve hot');

  await call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'tea', quantity: 1 });
  const placed2 = await call(app, 'POST', `/api/sessions/${sid}/order`, { order_note: 'Extra cups' });
  assert.equal(placed2.status, 201);
  assert.match(placed2.body.order.note, /Extra cups/);
});

test('Regression: Gemini mentioning a sold-out dish is not blocked as an allergy violation, and SpeechRequestSchema accepts 1200 chars', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes('generativelanguage')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: 'Filter Coffee is sold out right now. Would you like Tea instead?',
                      intent: 'recommend',
                      recommendations: [{ menu_item_id: 'tea', reason: 'Hot and fresh' }],
                      dish_info_id: null,
                      mentioned: ['filter_coffee', 'tea'],
                      operations: [],
                      preferences: {},
                      confirm_order: false,
                      staff_request: null,
                      suggestions: ['Add Tea'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return realFetch(url, init);
  }) as typeof fetch;

  try {
    const { app } = server(env({ demoMode: false, geminiApiKey: 'test-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 11, language: 'en' });
    const r = await call(app, 'POST', `/api/sessions/${body.session.id}/assistant`, {
      message: 'one filter coffee',
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.provider, 'gemini');
    assert.match(r.body.reply, /Filter Coffee is sold out/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Any-language voice: Sarvam detects the language, the reply follows it, and the table language is kept', async () => {
  const { replyLanguageFor } = await import('../server/src/diner/spokenLanguage.ts');
  // Kannada table: a Hindi speaker gets Hindi; Kannada with English dish names stays Kannada
  assert.equal(replyLanguageFor('kn', 'hi-IN', 'दो मसाला डोसा देना'), 'hi');
  assert.equal(replyLanguageFor('kn', 'kn-IN', 'ಎರಡು masala dosa, less spicy'), 'kn');
  // English is detected for bare dish names: not enough to leave the table's language
  assert.equal(replyLanguageFor('kn', 'en-IN', 'masala dosa'), 'kn');
  assert.equal(replyLanguageFor('hi', 'en-IN', 'two masala dosa and one coffee please'), 'en');
  assert.equal(replyLanguageFor('hi', 'en-IN', 'two masala दोसा and one coffee'), 'hi');
  // Unknown or unsupported detections keep the table's language
  assert.equal(replyLanguageFor('ta', null, 'anything'), 'ta');
  assert.equal(replyLanguageFor('ta', 'bn-IN', 'anything'), 'ta');

  const realFetch = globalThis.fetch;
  const sttForms: FormData[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url) === 'https://api.sarvam.ai/speech-to-text') {
      const form = init?.body as FormData;
      sttForms.push(form);
      const auto = form.get('language_code') === 'unknown';
      return new Response(
        JSON.stringify(auto ? { request_id: 's1', transcript: 'मुझे कुछ मीठा चाहिए', language_code: 'hi-IN' } : { request_id: 's2', transcript: 'ಏನಾದರೂ ಸಿಹಿ ಬೇಕು', language_code: 'kn-IN' }),
        { status: 200 }
      );
    }
    return realFetch(url, init);
  }) as typeof fetch;
  try {
    const { app } = server(env({ sttApiKey: 'sarvam-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 3, language: 'kn' });
    const sid = body.session.id;
    const s = app.listen(0, '127.0.0.1');
    await new Promise((r) => s.once('listening', r));
    const { port } = s.address() as { port: number };
    const voice = async (auto: boolean) => {
      const form = new FormData();
      form.append('audio', new Blob([new Uint8Array(4000)], { type: 'audio/webm' }), 'diner.webm');
      form.append('speak', 'false');
      form.append('auto', String(auto));
      const res = await realFetch(`http://127.0.0.1:${port}/api/sessions/${sid}/assistant/voice`, { method: 'POST', body: form });
      return { status: res.status, body: await res.json() };
    };
    try {
      const auto = await voice(true);
      assert.equal(auto.status, 200);
      assert.equal(sttForms[0].get('language_code'), 'unknown', 'Sarvam is asked to detect the language');
      assert.equal(sttForms[0].get('mode'), 'codemix');
      assert.equal(auto.body.language, 'hi', 'the reply is in the language the diner spoke');
      assert.equal(auto.body.heard, 'मुझे कुछ मीठा चाहिए');

      const fixed = await voice(false);
      assert.equal(sttForms[1].get('language_code'), 'kn-IN', 'without auto, the table language is used');
      assert.equal(fixed.body.language, 'kn');

      const after = await call(app, 'GET', `/api/sessions/${sid}`);
      assert.equal(after.body.session.language, 'kn', 'the table keeps its own language');
    } finally {
      s.close();
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Clearing the chat empties the conversation but keeps the cart and allergies', async () => {
  const { app } = server();
  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 5, language: 'en' });
  const sid = body.session.id;
  await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'I am allergic to nuts' });
  await call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'masala_dosa', quantity: 1 });
  const before = await call(app, 'GET', `/api/sessions/${sid}/messages`);
  assert.ok(before.body.messages.length >= 2);

  const cleared = await call(app, 'DELETE', `/api/sessions/${sid}/messages`);
  assert.equal(cleared.status, 200);
  const after = await call(app, 'GET', `/api/sessions/${sid}/messages`);
  assert.equal(after.body.messages.length, 0);
  const view = await call(app, 'GET', `/api/sessions/${sid}`);
  assert.equal(view.body.cart.item_count, 1, 'the cart stays');
  assert.ok(view.body.session.preferences.avoid.length > 0, 'allergies stay');
});

test('Speak, check, then send: transcribe returns the words only, and the checked message is answered in the spoken language', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url) === 'https://api.sarvam.ai/speech-to-text') {
      return new Response(JSON.stringify({ request_id: 's1', transcript: 'दो मसाला डोसा', language_code: 'hi-IN' }), { status: 200 });
    }
    return realFetch(url, init);
  }) as typeof fetch;
  try {
    const { app } = server(env({ sttApiKey: 'sarvam-key' }));
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 8, language: 'kn' });
    const sid = body.session.id;
    const s = app.listen(0, '127.0.0.1');
    await new Promise((r) => s.once('listening', r));
    const { port } = s.address() as { port: number };
    try {
      const form = new FormData();
      form.append('audio', new Blob([new Uint8Array(4000)], { type: 'audio/webm' }), 'diner.webm');
      form.append('auto', 'true');
      const res = await realFetch(`http://127.0.0.1:${port}/api/sessions/${sid}/transcribe`, { method: 'POST', body: form });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { text: 'दो मसाला डोसा', language: 'hi' });
    } finally {
      s.close();
    }
    // Nothing was sent to the assistant, and the cart is untouched, until the diner sends it
    assert.equal((await call(app, 'GET', `/api/sessions/${sid}/messages`)).body.messages.length, 0);
    assert.equal((await call(app, 'GET', `/api/sessions/${sid}`)).body.cart.item_count, 0);

    const sent = await call(app, 'POST', `/api/sessions/${sid}/assistant`, { message: 'दो मसाला डोसा', via: 'voice', language: 'hi' });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.language, 'hi');
    const stored = (await call(app, 'GET', `/api/sessions/${sid}/messages`)).body.messages;
    assert.equal(stored[0].via, 'voice');
    assert.equal((await call(app, 'GET', `/api/sessions/${sid}`)).body.session.language, 'kn');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Unavailable items are called out while available items continue ordering across rules, Gemini, and checkout', async () => {
  // 1. Rules assistant: bare multi-dish + multiple sold-out dishes still add available items
  const { app } = server();
  await call(app, 'PATCH', '/api/menu/plain_dosa/availability', { available: false });
  const { body } = await call(app, 'POST', '/api/sessions', { table_number: 12, language: 'en' });
  const sid = body.session.id;

  const bareMixed = await call(app, 'POST', `/api/sessions/${sid}/assistant`, {
    message: 'filter coffee and masala dosa',
  });
  assert.equal(bareMixed.status, 200);
  assert.match(bareMixed.body.reply, /Filter Coffee: sold out/);
  assert.match(bareMixed.body.reply, /1× Masala Dosa/);
  assert.ok(bareMixed.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'masala_dosa'));

  const twoSoldOut = await call(app, 'POST', `/api/sessions/${sid}/assistant`, {
    message: 'add plain dosa, filter coffee and 2 idli',
  });
  assert.equal(twoSoldOut.status, 200);
  assert.match(twoSoldOut.body.reply, /Plain Dosa: sold out/);
  assert.match(twoSoldOut.body.reply, /Filter Coffee: sold out/);
  assert.ok(twoSoldOut.body.cart.lines.some((l: { menu_item_id: string; quantity: number }) => l.menu_item_id === 'idli' && l.quantity === 2));

  // 2. Checkout: if an item in the cart becomes sold out before Place Order, skip it, report it, and place available items
  await call(app, 'PATCH', '/api/menu/tea/availability', { available: true });
  await call(app, 'PUT', `/api/sessions/${sid}/cart`, {
    lines: [
      { menu_item_id: 'tea', quantity: 1 },
      { menu_item_id: 'masala_dosa', quantity: 1 },
    ],
  });
  await call(app, 'PATCH', '/api/menu/tea/availability', { available: false });
  const partialOrder = await call(app, 'POST', `/api/sessions/${sid}/order`);
  assert.equal(partialOrder.status, 201);
  assert.deepEqual(partialOrder.body.unavailable_items, ['Tea']);
  assert.deepEqual(partialOrder.body.order.items.map((i: { menu_item_id: string }) => i.menu_item_id), ['masala_dosa']);

  // If every item in cart is sold out, checkout rejects with 409
  await call(app, 'PATCH', '/api/menu/idli/availability', { available: true });
  await call(app, 'POST', `/api/sessions/${sid}/cart/items`, { menu_item_id: 'idli', quantity: 1 });
  await call(app, 'PATCH', '/api/menu/idli/availability', { available: false });
  const allOut = await call(app, 'POST', `/api/sessions/${sid}/order`);
  assert.equal(allOut.status, 409);

  // 3. Gemini path: confirm_order=true preserves sold-out notice AND confirm_order=false catches stripped sold-out ops
  const realFetch = globalThis.fetch;
  let mode: 'confirm' | 'stripped' = 'confirm';
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes('generativelanguage')) {
      const payload =
        mode === 'confirm'
          ? {
              reply: 'Filter Coffee is unavailable. Added 2 Masala Dosa.',
              intent: 'place_order',
              recommendations: [],
              dish_info_id: null,
              mentioned: ['filter_coffee', 'masala_dosa'],
              operations: [{ op: 'add_item', menu_item_id: 'masala_dosa', quantity: 2, modifiers: [] }],
              preferences: {},
              confirm_order: true,
              staff_request: null,
              suggestions: ['Place order'],
            }
          : {
              reply: 'Added Filter Coffee and Rava Idli to your cart.',
              intent: 'add_to_cart',
              recommendations: [],
              dish_info_id: null,
              mentioned: ['filter_coffee', 'rava_idli'],
              operations: [
                { op: 'add_item', menu_item_id: 'filter_coffee', quantity: 1, modifiers: [] },
                { op: 'add_item', menu_item_id: 'rava_idli', quantity: 1, modifiers: [] },
              ],
              preferences: {},
              confirm_order: false,
              staff_request: null,
              suggestions: ['Place order'],
            };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }), { status: 200 });
    }
    return realFetch(url, init);
  }) as typeof fetch;

  try {
    const gemSrv = server(env({ demoMode: false, geminiApiKey: 'test-key' }));
    // Advance memorySupabase UUID counter past IDs used by earlier tests in the rate-limit map
    for (const t of [1, 3, 4, 5, 6, 7]) {
      await call(gemSrv.app, 'POST', '/api/sessions', { table_number: t, language: 'en' });
    }
    const sess = await call(gemSrv.app, 'POST', '/api/sessions', { table_number: 2, language: 'en' });
    const gsid = sess.body.session.id;

    mode = 'confirm';
    const rConfirm = await call(gemSrv.app, 'POST', `/api/sessions/${gsid}/assistant`, {
      message: 'Two masala dosa and one filter coffee, place the order',
    });
    assert.equal(rConfirm.status, 200);
    assert.equal(rConfirm.body.confirm_order, true);
    assert.match(rConfirm.body.reply, /Filter Coffee: sold out/);
    assert.match(rConfirm.body.reply, /2× Masala Dosa/);
    assert.equal(rConfirm.body.cart.item_count, 2);

    mode = 'stripped';
    const rStripped = await call(gemSrv.app, 'POST', `/api/sessions/${gsid}/assistant`, {
      message: 'One filter coffee and one rava idli',
    });
    assert.equal(rStripped.status, 200);
    assert.match(rStripped.body.reply, /Filter Coffee: sold out/);
    assert.match(rStripped.body.reply, /1× Rava Idli/);
    assert.ok(rStripped.body.recommendations.length > 0, 'safe alternatives surfaced');
    assert.ok(rStripped.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'rava_idli'));
    assert.ok(!rStripped.body.cart.lines.some((l: { menu_item_id: string }) => l.menu_item_id === 'filter_coffee'));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('DeepSeek assistant turn runs through diner session and reports provider=deepseek', async () => {
  const realFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedModel = '';
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes('api.deepseek.com')) {
      capturedUrl = String(url);
      capturedModel = (JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '';
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: 'Filter Coffee is sold out right now, but I added 2 Masala Dosa to your cart.',
                  intent: 'add_to_cart',
                  recommendations: [{ menu_item_id: 'tea', reason: 'Freshly brewed' }],
                  dish_info_id: null,
                  mentioned: ['filter_coffee', 'masala_dosa', 'tea'],
                  operations: [{ op: 'add_item', menu_item_id: 'masala_dosa', quantity: 2, modifiers: [] }],
                  preferences: {},
                  confirm_order: false,
                  staff_request: null,
                  suggestions: ['Place order'],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return realFetch(url, init);
  }) as typeof fetch;

  try {
    const dsSrv = server(
      env({
        demoMode: false,
        llmProvider: 'deepseek',
        llmModel: 'deepseek-chat',
        deepseekApiKey: 'sk-test-ds',
      })
    );
    for (const t of [1, 2, 3, 4, 5, 6, 7, 8]) {
      await call(dsSrv.app, 'POST', '/api/sessions', { table_number: t, language: 'en' });
    }
    const sess = await call(dsSrv.app, 'POST', '/api/sessions', { table_number: 9, language: 'en' });
    const r = await call(dsSrv.app, 'POST', `/api/sessions/${sess.body.session.id}/assistant`, {
      message: 'One filter coffee and two masala dosa',
    });
    assert.equal(r.status, 200);
    assert.equal(capturedUrl, 'https://api.deepseek.com/chat/completions');
    assert.equal(capturedModel, 'deepseek-chat');
    assert.equal(r.body.provider, 'deepseek');
    assert.equal(r.body.cart.item_count, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('"Set Dosa" is a dish, not the edit word "set": one is added without asking how many', async () => {
  const { app } = server();
  for (const [i, message] of ['add set dosa', 'set dosa please', 'add set dosa and masala dosa'].entries()) {
    const { body } = await call(app, 'POST', '/api/sessions', { table_number: 10 + i, language: 'en' });
    const r = await call(app, 'POST', `/api/sessions/${body.session.id}/assistant`, { message });
    assert.equal(r.status, 200);
    assert.equal(r.body.question, null, message);
    const line = r.body.cart.lines.find((l: { menu_item_id: string }) => l.menu_item_id === 'set_dosa');
    assert.equal(line?.quantity, 1, message);
  }
});
