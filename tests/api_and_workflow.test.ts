import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import type { MenuItem } from '../shared/src/index.ts';
import { MenuRepository, TicketRepository } from '../server/src/db/repository.ts';
import { createMenuRouter } from '../server/src/routes/menu.ts';
import { createParseRouter } from '../server/src/routes/parse.ts';
import { createSttRouter } from '../server/src/routes/stt.ts';
import { createTicketsRouter } from '../server/src/routes/tickets.ts';
import type { ServerEnv } from '../server/src/env.ts';

const seedMenu = JSON.parse(
  fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')
) as MenuItem[];

function createInMemorySupabase() {
  let uuidCounter = 1;
  const nextUuid = () => `00000000-0000-4000-a000-${String(uuidCounter++).padStart(12, '0')}`;

  const tables: Record<string, Record<string, unknown>[]> = {
    menu_items: seedMenu.map((m) => ({ ...m })),
    tickets: [],
    ticket_items: [],
    ticket_events: [],
  };

  class QueryBuilder {
    private op: 'select' | 'insert' | 'update' = 'select';
    private filters: Array<(r: Record<string, unknown>) => boolean> = [];
    private payload: Record<string, unknown>[] | Record<string, unknown> | null = null;
    private orders: Array<{ col: string; asc: boolean }> = [];
    private limitVal: number | null = null;
    private singleMode: 'single' | 'maybe' | null = null;
    private returnSelect = false;

    constructor(private readonly tableName: string) {}

    select(_cols?: string) {
      if (this.op === 'insert' || this.op === 'update') {
        this.returnSelect = true;
      } else {
        this.op = 'select';
      }
      return this;
    }

    insert(rows: Record<string, unknown>[] | Record<string, unknown>) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }

    update(patch: Record<string, unknown>) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }

    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }

    in(col: string, vals: unknown[]) {
      this.filters.push((r) => vals.includes(r[col]));
      return this;
    }

    not(col: string, operator: string, val: string) {
      if (operator === 'in') {
        const list = val.replace(/[()]/g, '').split(',').map((s) => s.trim());
        this.filters.push((r) => !list.includes(String(r[col])));
      }
      return this;
    }

    order(col: string, opts: { ascending?: boolean } = {}) {
      this.orders.push({ col, asc: opts.ascending !== false });
      return this;
    }

    limit(n: number) {
      this.limitVal = n;
      return this;
    }

    single() {
      this.singleMode = 'single';
      return this.exec();
    }

    maybeSingle() {
      this.singleMode = 'maybe';
      return this.exec();
    }

    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return this.exec().then(onfulfilled, onrejected);
    }

    private async exec() {
      const table = tables[this.tableName];
      const matches = (r: Record<string, unknown>) => this.filters.every((fn) => fn(r));

      if (this.op === 'insert') {
        const now = new Date().toISOString();
        const rows = this.payload as Record<string, unknown>[];
        const inserted = rows.map((row) => {
          const item = { id: row.id ?? nextUuid(), created_at: now, updated_at: now, ...row };
          table.push(item);
          return structuredClone(item);
        });
        if (this.singleMode === 'single') return { data: inserted[0], error: null };
        return { data: inserted, error: null };
      }

      if (this.op === 'update') {
        const now = new Date().toISOString();
        const patch = this.payload as Record<string, unknown>;
        const updated: Record<string, unknown>[] = [];
        for (const row of table) {
          if (matches(row)) {
            Object.assign(row, patch, { updated_at: now });
            updated.push(structuredClone(row));
          }
        }
        if (this.singleMode === 'single') {
          if (updated.length === 0) return { data: null, error: { message: 'Not found' } };
          return { data: updated[0], error: null };
        }
        return { data: this.returnSelect ? updated : null, error: null };
      }

      let rows = table.filter(matches).map((r) => structuredClone(r));
      for (const { col, asc } of this.orders) {
        rows.sort((a, b) =>
          String(a[col]) < String(b[col]) ? (asc ? -1 : 1) : String(a[col]) > String(b[col]) ? (asc ? 1 : -1) : 0
        );
      }
      if (this.limitVal !== null) rows = rows.slice(0, this.limitVal);
      if (this.singleMode === 'single') {
        if (rows.length === 0) return { data: null, error: { message: 'Not found' } };
        return { data: rows[0], error: null };
      }
      if (this.singleMode === 'maybe') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }
  }

  return {
    tables,
    from(tableName: string) {
      return new QueryBuilder(tableName);
    },
  };
}

function createTestServer(demoMode = true) {
  const db = createInMemorySupabase();
  const menuRepo = new MenuRepository(db as never);
  const ticketRepo = new TicketRepository(db as never);
  const env: ServerEnv = {
    demoMode,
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
  };

  const app = express();
  app.use(express.json());
  app.use('/api/menu', createMenuRouter(() => menuRepo));
  app.use('/api/tickets', createTicketsRouter(() => ticketRepo));
  app.use('/api/parse', createParseRouter(env, () => menuRepo));
  app.use('/api/stt', createSttRouter(env, () => menuRepo));
  return { app, db };
}

async function reqJson(
  app: express.Express,
  method: string,
  url: string,
  body?: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('API validation rejects missing fields, unknown items, unavailable items, and invalid modifiers', async () => {
  const { app } = createTestServer();

  // Missing table / items
  const badPayload = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: '',
    items: [],
  });
  assert.equal(badPayload.status, 400);

  // Unknown item
  const unknownItem = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: 'One pizza',
    items: [{ menu_item_id: 'pizza', quantity: 1, modifiers: [] }],
  });
  assert.equal(unknownItem.status, 400);

  // Unavailable item (filter_coffee starts unavailable in seed_menu.json)
  const unavailItem = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: 'One filter coffee',
    items: [{ menu_item_id: 'filter_coffee', quantity: 1, modifiers: [] }],
  });
  assert.equal(unavailItem.status, 409);

  // Unsupported non-dietary modifier
  const badModifier = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: 'One masala dosa extra cheese',
    items: [{ menu_item_id: 'masala_dosa', quantity: 1, modifiers: ['extra cheese'] }],
  });
  assert.equal(badModifier.status, 400);

  // Special note prefix IS allowed
  const specialNoteAllowed = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: 'One masala dosa',
    items: [{ menu_item_id: 'masala_dosa', quantity: 1, modifiers: ['Special note: without chutney'] }],
  });
  assert.equal(specialNoteAllowed.status, 201);

  // Duplicate active ticket on same table rejected with 409
  const duplicateTable = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 1,
    waiter_name: 'Karthik',
    raw_transcript: 'One idli',
    items: [{ menu_item_id: 'idli', quantity: 1, modifiers: [] }],
  });
  assert.equal(duplicateTable.status, 409);
});

test('Full end-to-end restaurant workflow: send -> started guard -> edit -> Can\'t do -> mark unavailable -> close', async () => {
  const { app, db } = createTestServer();

  // 1. Parse order through /api/parse (Demo Mode)
  const parseRes = await reqJson(app, 'POST', '/api/parse', {
    transcript: 'Two masala dosa, one no onion and one idli',
    table_number: 5,
    current_draft_or_ticket: [],
  });
  assert.equal(parseRes.status, 200);
  const ops = parseRes.body.operations as Array<{
    op: string;
    menu_item_id?: string;
    quantity?: number;
    modifiers?: string[];
  }>;
  assert.equal(ops.filter((o) => o.op === 'add_item').length, 3);

  // 2. Submit ticket for Table 5
  const createRes = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 5,
    waiter_name: 'Karthik',
    raw_transcript: 'Two masala dosa, one no onion and one idli',
    items: ops.map((o) => ({
      menu_item_id: o.menu_item_id,
      quantity: o.quantity,
      modifiers: o.modifiers ?? [],
    })),
  });
  assert.equal(createRes.status, 201);
  const ticket = createRes.body.ticket as {
    id: string;
    revision: number;
    items: Array<{ id: string; menu_item_id: string; quantity: number; modifiers: string[]; item_status: string }>;
  };
  const noOnionDosa = ticket.items.find((i) => i.modifiers.includes('no onion'))!;
  const idliItem = ticket.items.find((i) => i.menu_item_id === 'idli')!;

  // 3. Chef acknowledges protected item, then marks Idli as 'preparing'
  const ackRes = await reqJson(
    app,
    'PATCH',
    `/api/tickets/${ticket.id}/items/${noOnionDosa.id}`,
    { item_status: 'acknowledged' }
  );
  assert.equal(ackRes.status, 200);

  const prepRes = await reqJson(
    app,
    'PATCH',
    `/api/tickets/${ticket.id}/items/${idliItem.id}`,
    { item_status: 'preparing' }
  );
  assert.equal(prepRes.status, 200);

  // 4. Waiter unconfirmed removal of preparing item -> 409 Conflict
  const unconfirmed = await reqJson(app, 'PATCH', `/api/tickets/${ticket.id}`, {
    items: ticket.items.map((item) =>
      item.id === idliItem.id
        ? { ...item, item_status: 'removed', is_changed: true, change_note: 'Removed by waiter' }
        : item
    ),
  });
  assert.equal(unconfirmed.status, 409);

  // 5. Confirmed update -> 200 OK, revision 2, already_started event logged
  const confirmed = await reqJson(app, 'PATCH', `/api/tickets/${ticket.id}`, {
    already_started_confirmed: true,
    items: ticket.items.map((item) =>
      item.id === idliItem.id
        ? { ...item, item_status: 'removed', is_changed: true, change_note: 'Removed by waiter' }
        : item
    ),
  });
  assert.equal(confirmed.status, 200);
  assert.equal((confirmed.body.ticket as { revision: number }).revision, 2);
  assert.ok(db.tables.ticket_events.some((e) => e.type === 'already_started'));

  // 6. Chef marks remaining item Can't do & unavailable for everyone
  const plainDosaLine = ticket.items.find(
    (i) => i.menu_item_id === 'masala_dosa' && i.modifiers.length === 0
  )!;
  await reqJson(app, 'PATCH', `/api/tickets/${ticket.id}/items/${noOnionDosa.id}`, {
    item_status: 'ready',
  });
  const cannotRes = await reqJson(
    app,
    'PATCH',
    `/api/tickets/${ticket.id}/items/${plainDosaLine.id}`,
    { item_status: 'cannot_make' }
  );
  assert.equal(cannotRes.status, 200);

  const availRes = await reqJson(app, 'PATCH', '/api/menu/masala_dosa/availability', {
    available: false,
  });
  assert.equal(availRes.status, 200);

  // 7. Close ticket
  const closeRes = await reqJson(app, 'POST', `/api/tickets/${ticket.id}/close`);
  assert.equal(closeRes.status, 200);
});

test('/api/stt rejects missing file with 400 and /api/parse rejects malformed JSON body', async () => {
  const { app } = createTestServer();

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  try {
    const emptyStt = await fetch(`http://127.0.0.1:${addr.port}/api/stt`, { method: 'POST' });
    assert.equal(emptyStt.status, 400);

    const badParse = await fetch(`http://127.0.0.1:${addr.port}/api/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: '' }),
    });
    assert.equal(badParse.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Repository & routes enforce UUID params, false-409 fix, status preservation, ready-all guards, and 404 close', async () => {
  const { app } = createTestServer();

  // Invalid UUID path params -> 400 Bad Request
  assert.equal((await reqJson(app, 'PATCH', '/api/tickets/not-a-uuid', { items: [] })).status, 400);
  assert.equal(
    (
      await reqJson(app, 'PATCH', '/api/tickets/not-a-uuid/items/bad-item-id', {
        item_status: 'preparing',
      })
    ).status,
    400
  );
  assert.equal((await reqJson(app, 'POST', '/api/tickets/not-a-uuid/ready-all')).status, 400);
  assert.equal((await reqJson(app, 'POST', '/api/tickets/not-a-uuid/close')).status, 400);

  // Closing non-existent ticket -> 404 Not Found
  assert.equal(
    (await reqJson(app, 'POST', '/api/tickets/00000000-0000-4000-8000-000000000099/close')).status,
    404
  );

  // Create ticket with two items; mark idli 'preparing' & masala_dosa 'acknowledged'
  const createRes = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 3,
    waiter_name: 'Karthik',
    raw_transcript: 'One masala dosa, one idli',
    items: [
      { menu_item_id: 'masala_dosa', quantity: 1, modifiers: [] },
      { menu_item_id: 'idli', quantity: 1, modifiers: [] },
    ],
  });
  assert.equal(createRes.status, 201);
  const ticket3 = createRes.body.ticket as {
    id: string;
    items: Array<{ id: string; menu_item_id: string; quantity: number; modifiers: string[]; item_status: string }>;
  };
  const dosaLine = ticket3.items.find((i) => i.menu_item_id === 'masala_dosa')!;
  const idliLine = ticket3.items.find((i) => i.menu_item_id === 'idli')!;

  assert.equal(
    (
      await reqJson(app, 'PATCH', `/api/tickets/${ticket3.id}/items/${dosaLine.id}`, {
        item_status: 'acknowledged',
      })
    ).status,
    200
  );
  assert.equal(
    (
      await reqJson(app, 'PATCH', `/api/tickets/${ticket3.id}/items/${idliLine.id}`, {
        item_status: 'preparing',
      })
    ).status,
    200
  );

  // Unchanged preparing item sent with stale is_changed=true & item_status='new' must NOT trigger false 409,
  // and acknowledged status on edited/unmodified lines must remain coherent
  const noFalseConflict = await reqJson(app, 'PATCH', `/api/tickets/${ticket3.id}`, {
    items: [
      {
        id: dosaLine.id,
        menu_item_id: 'masala_dosa',
        quantity: 2,
        modifiers: [],
        item_status: 'acknowledged',
        is_changed: true,
        change_note: 'Qty 2',
      },
      {
        id: idliLine.id,
        menu_item_id: 'idli',
        quantity: 1,
        modifiers: [],
        item_status: 'new',
        is_changed: true,
        change_note: 'New item',
      },
    ],
  });
  assert.equal(noFalseConflict.status, 200);
  const updated3 = noFalseConflict.body.ticket as typeof ticket3;
  assert.equal(updated3.items.find((i) => i.id === idliLine.id)?.item_status, 'preparing');

  // Table 4: dietary guard in ready-all, preserving chef acknowledged status, and recomputing ready when last unready item removed
  const create4 = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 4,
    waiter_name: 'Karthik',
    raw_transcript: 'One plain dosa no onion, one idli',
    items: [
      { menu_item_id: 'plain_dosa', quantity: 1, modifiers: ['no onion'] },
      { menu_item_id: 'idli', quantity: 1, modifiers: [] },
    ],
  });
  assert.equal(create4.status, 201);
  const ticket4 = create4.body.ticket as typeof ticket3;
  const plainDosa = ticket4.items.find((i) => i.menu_item_id === 'plain_dosa')!;
  const idli4 = ticket4.items.find((i) => i.menu_item_id === 'idli')!;

  // Dietary item still 'new' -> ready-all returns 409
  assert.equal((await reqJson(app, 'POST', `/api/tickets/${ticket4.id}/ready-all`)).status, 409);

  // Chef marks idli 'acknowledged'; waiter updates raw_transcript only with stale item_status='new'
  assert.equal(
    (
      await reqJson(app, 'PATCH', `/api/tickets/${ticket4.id}/items/${idli4.id}`, {
        item_status: 'acknowledged',
      })
    ).status,
    200
  );
  const transcriptOnlyUpdate = await reqJson(app, 'PATCH', `/api/tickets/${ticket4.id}`, {
    raw_transcript: 'One plain dosa no onion, one idli please',
    items: [
      { ...plainDosa, item_status: 'new', is_changed: false, change_note: null },
      { ...idli4, item_status: 'new', is_changed: false, change_note: null },
    ],
  });
  assert.equal(transcriptOnlyUpdate.status, 200);
  const preservedTicket4 = transcriptOnlyUpdate.body.ticket as typeof ticket3;
  assert.equal(preservedTicket4.items.find((i) => i.id === idli4.id)?.item_status, 'acknowledged');

  // Mark dietary plain_dosa 'ready', then remove remaining unready idli -> ticket recomputes to 'ready'
  assert.equal(
    (
      await reqJson(app, 'PATCH', `/api/tickets/${ticket4.id}/items/${plainDosa.id}`, {
        item_status: 'ready',
      })
    ).status,
    200
  );
  const afterRemoveLastUnready = await reqJson(app, 'PATCH', `/api/tickets/${ticket4.id}`, {
    items: [
      { ...plainDosa, item_status: 'ready', is_changed: false, change_note: null },
      {
        ...idli4,
        item_status: 'removed',
        is_changed: true,
        change_note: 'Removed by waiter',
      },
    ],
  });
  assert.equal(afterRemoveLastUnready.status, 200);
  assert.equal((afterRemoveLastUnready.body.ticket as { status: string }).status, 'ready');

  // Ticket with zero cookable items (only 'cannot_make') cannot ready-all -> 409
  const create5 = await reqJson(app, 'POST', '/api/tickets', {
    table_number: 5,
    waiter_name: 'Karthik',
    raw_transcript: 'One vada',
    items: [{ menu_item_id: 'medu_vada', quantity: 1, modifiers: [] }],
  });
  assert.equal(create5.status, 201);
  const ticket5 = create5.body.ticket as typeof ticket3;
  await reqJson(app, 'PATCH', `/api/tickets/${ticket5.id}/items/${ticket5.items[0].id}`, {
    item_status: 'cannot_make',
  });
  assert.equal((await reqJson(app, 'POST', `/api/tickets/${ticket5.id}/ready-all`)).status, 409);

  // Closing ticket5 succeeds, then further mutations return 409 TICKET_CLOSED (cannot reopen closed ticket)
  assert.equal((await reqJson(app, 'POST', `/api/tickets/${ticket5.id}/close`)).status, 200);
  const closedPatch = await reqJson(app, 'PATCH', `/api/tickets/${ticket5.id}`, {
    items: [{ ...ticket5.items[0], item_status: 'new', is_changed: true }],
  });
  assert.equal(closedPatch.status, 409);
  assert.equal(closedPatch.body.code, 'TICKET_CLOSED');

  const closedItemPatch = await reqJson(
    app,
    'PATCH',
    `/api/tickets/${ticket5.id}/items/${ticket5.items[0].id}`,
    { item_status: 'ready' }
  );
  assert.equal(closedItemPatch.status, 409);
  assert.equal(closedItemPatch.body.code, 'TICKET_CLOSED');

  const closedReadyAll = await reqJson(app, 'POST', `/api/tickets/${ticket5.id}/ready-all`);
  assert.equal(closedReadyAll.status, 409);
  assert.equal(closedReadyAll.body.code, 'TICKET_CLOSED');

  // Menu TTL cache invalidates immediately when availability is toggled
  await reqJson(app, 'PATCH', '/api/menu/masala_dosa/availability', { available: false });
  let menuAfterOff = await reqJson(app, 'GET', '/api/menu');
  assert.equal(
    (menuAfterOff.body.items as Array<{ id: string; available: boolean }>).find(
      (i) => i.id === 'masala_dosa'
    )?.available,
    false
  );
  await reqJson(app, 'PATCH', '/api/menu/masala_dosa/availability', { available: true });
  menuAfterOff = await reqJson(app, 'GET', '/api/menu');
  assert.equal(
    (menuAfterOff.body.items as Array<{ id: string; available: boolean }>).find(
      (i) => i.id === 'masala_dosa'
    )?.available,
    true
  );
});
