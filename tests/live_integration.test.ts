import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import {
  hasSarvamSttConfig,
  hasSupabaseServerConfig,
  loadEnv,
} from '../server/src/env.ts';
import { createSupabaseAdminClient } from '../server/src/db/supabase.ts';
import { MenuRepository, TicketRepository } from '../server/src/db/repository.ts';
import { createMenuRouter } from '../server/src/routes/menu.ts';
import { createSttRouter } from '../server/src/routes/stt.ts';
import { createTicketsRouter } from '../server/src/routes/tickets.ts';

function buildSilentWavBuffer(durationSec = 0.6, sampleRate = 16000): Buffer {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

const TEST_TABLE_NUMBER = 99;

function getClientAnonConfig() {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return { url, anonKey };
}

test('Live Supabase DB + RLS + Realtime Waiter-Chef synchronization integration', async (t) => {
  const env = loadEnv();
  const { url: anonUrl, anonKey } = getClientAnonConfig();

  if (!hasSupabaseServerConfig(env) || !anonUrl || !anonKey) {
    t.skip('Missing Supabase credentials in .env; skipping live Supabase integration test.');
    return;
  }

  const adminSupabase = createSupabaseAdminClient(env);
  const anonSupabase = createClient(anonUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify RLS: anon key MUST NOT be allowed to write to tickets or menu_items
  const { error: anonInsertErr } = await anonSupabase.from('tickets').insert({
    table_number: TEST_TABLE_NUMBER,
    status: 'sent',
    waiter_name: 'UnauthorizedTest',
    raw_transcript: 'test',
  });
  assert.ok(anonInsertErr, 'RLS must block anonymous client inserts into tickets');
  assert.doesNotMatch(
    anonInsertErr.message,
    /fetch failed/i,
    `Supabase unreachable from current environment: ${anonInsertErr.message}`
  );

  const { error: anonMenuErr } = await anonSupabase
    .from('menu_items')
    .update({ available: false })
    .eq('id', 'tea');
  assert.ok(anonMenuErr, 'RLS must block anonymous client updates on menu_items');

  const menuRepo = new MenuRepository(adminSupabase);
  const ticketRepo = new TicketRepository(adminSupabase);

  const app = express();
  app.use(express.json());
  app.use('/api/menu', createMenuRouter(() => menuRepo));
  app.use('/api/tickets', createTicketsRouter(() => ticketRepo));

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const receivedRealtimeEvents: Array<{ table: string; eventType: string; payload: Record<string, unknown> }> = [];
  const channel = anonSupabase.channel(`smartdine-qa-${Date.now()}`);

  let createdTicketId: string | null = null;
  let originalKesariAvailable = true;

  try {
    // Subscribe like WaiterPage/ChefPage does with anon key, waiting until Postgres WAL listener is ready
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Supabase Realtime subscribe timed out after 10s')),
        10_000
      );
      let subscribedChannel = false;
      channel
        .on('system', {}, (sysPayload: { extension?: string; status?: string }) => {
          if (sysPayload?.extension === 'postgres_changes' && sysPayload?.status === 'ok') {
            clearTimeout(timeout);
            resolve();
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, (p) => {
          receivedRealtimeEvents.push({ table: 'tickets', eventType: p.eventType, payload: p.new as Record<string, unknown> });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_items' }, (p) => {
          receivedRealtimeEvents.push({ table: 'ticket_items', eventType: p.eventType, payload: p.new as Record<string, unknown> });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_events' }, (p) => {
          receivedRealtimeEvents.push({ table: 'ticket_events', eventType: p.eventType, payload: p.new as Record<string, unknown> });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, (p) => {
          receivedRealtimeEvents.push({ table: 'menu_items', eventType: p.eventType, payload: p.new as Record<string, unknown> });
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && !subscribedChannel) {
            subscribedChannel = true;
            setTimeout(() => {
              clearTimeout(timeout);
              resolve();
            }, 1500);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            clearTimeout(timeout);
            reject(new Error(`Realtime channel failed with status ${status}`));
          }
        });
    });

    const waitForEvent = async (
      predicate: (ev: { table: string; eventType: string; payload: Record<string, unknown> }) => boolean,
      label: string
    ) => {
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const hit = receivedRealtimeEvents.find(predicate);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`Timed out waiting for Supabase Realtime event: ${label}`);
    };

    // Remember original availability of kesari_bath
    const menuItems = await menuRepo.listMenuItems();
    originalKesariAvailable = menuItems.find((m) => m.id === 'kesari_bath')?.available ?? true;
    if (!originalKesariAvailable) {
      await menuRepo.setMenuItemAvailability('kesari_bath', true);
    }

    // 1. Waiter creates ticket on unused Table 99
    const createRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table_number: TEST_TABLE_NUMBER,
        waiter_name: 'QA_Runner',
        raw_transcript: 'One plain dosa and one kesari bath',
        items: [
          { menu_item_id: 'plain_dosa', quantity: 1, modifiers: [] },
          { menu_item_id: 'kesari_bath', quantity: 1, modifiers: [] },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const { ticket } = (await createRes.json()) as {
      ticket: { id: string; revision: number; items: Array<{ id: string; menu_item_id: string }> };
    };
    createdTicketId = ticket.id;

    await waitForEvent(
      (ev) => ev.table === 'tickets' && ev.eventType === 'INSERT' && ev.payload.id === createdTicketId,
      'tickets INSERT'
    );

    const plainItem = ticket.items.find((i) => i.menu_item_id === 'plain_dosa')!;
    const kesariItem = ticket.items.find((i) => i.menu_item_id === 'kesari_bath')!;

    // 2. Chef marks Plain Dosa preparing
    const prepRes = await fetch(
      `${baseUrl}/api/tickets/${createdTicketId}/items/${plainItem.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_status: 'preparing' }),
      }
    );
    assert.equal(prepRes.status, 200);

    await waitForEvent(
      (ev) =>
        ev.table === 'ticket_items' &&
        ev.eventType === 'UPDATE' &&
        ev.payload.id === plainItem.id &&
        ev.payload.item_status === 'preparing',
      'ticket_items preparing UPDATE'
    );

    // 3. Confirmed post-send edit on preparing item triggers already_started event over Realtime
    const editRes = await fetch(`${baseUrl}/api/tickets/${createdTicketId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        already_started_confirmed: true,
        items: [
          {
            id: plainItem.id,
            menu_item_id: 'plain_dosa',
            quantity: 1,
            modifiers: ['extra crispy'],
            item_status: 'preparing',
            is_changed: true,
            change_note: '+ extra crispy',
          },
          {
            id: kesariItem.id,
            menu_item_id: 'kesari_bath',
            quantity: 1,
            modifiers: [],
            item_status: 'new',
          },
        ],
      }),
    });
    assert.equal(editRes.status, 200);

    await waitForEvent(
      (ev) =>
        ev.table === 'ticket_events' &&
        ev.eventType === 'INSERT' &&
        ev.payload.ticket_id === createdTicketId &&
        ev.payload.type === 'already_started',
      'ticket_events already_started INSERT'
    );

    // 4. Chef marks kesari_bath Can't do & unavailable for everyone -> Waiter receives menu_items Realtime update
    const availRes = await fetch(`${baseUrl}/api/menu/kesari_bath/availability`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ available: false }),
    });
    assert.equal(availRes.status, 200);

    await waitForEvent(
      (ev) =>
        ev.table === 'menu_items' &&
        ev.eventType === 'UPDATE' &&
        ev.payload.id === 'kesari_bath' &&
        ev.payload.available === false,
      'menu_items unavailable UPDATE'
    );
  } finally {
    await anonSupabase.removeChannel(channel);
    await anonSupabase.realtime.disconnect();
    await adminSupabase.realtime.disconnect();
    await new Promise((resolve) => server.close(resolve));
    await adminSupabase.from('menu_items').update({ available: originalKesariAvailable }).eq('id', 'kesari_bath');
    if (createdTicketId) {
      await adminSupabase.from('tickets').delete().eq('id', createdTicketId);
    }
  }
});

test('Live Sarvam Saaras v4 /api/stt handles valid WAV silence and corrupt audio safely without leaking credentials', async (t) => {
  const env = loadEnv();
  if (!hasSarvamSttConfig(env)) {
    t.skip('Missing Sarvam STT credentials in .env; skipping live Sarvam test.');
    return;
  }

  const app = express();
  app.use('/api/stt', createSttRouter(env, () => null));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Valid 0.6s silent WAV -> 200 empty or noise-free transcript using saaras:v4
    const wav = buildSilentWavBuffer(0.6);
    const fd1 = new FormData();
    fd1.append('audio', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'silence.wav');
    fd1.append('language_code', 'unknown');

    const res1 = await fetch(`${baseUrl}/api/stt`, { method: 'POST', body: fd1 });
    assert.equal(res1.status, 200, 'Expected Sarvam API 200 for valid silent WAV');
    const json1 = (await res1.json()) as { model: string; mode: string; transcript: string };
    assert.equal(json1.model, env.sarvamSttModel || 'saaras:v4');
    assert.equal(json1.mode, 'codemix');
    assert.equal(typeof json1.transcript, 'string');

    // 2. Corrupt binary blob -> 400 safe error with no API key exposure
    const fd2 = new FormData();
    fd2.append('audio', new Blob([new Uint8Array(512).fill(0xff)], { type: 'audio/webm' }), 'bad.webm');
    const res2 = await fetch(`${baseUrl}/api/stt`, { method: 'POST', body: fd2 });
    assert.ok(res2.status >= 400 && res2.status < 500, `Expected 4xx for corrupt audio, got ${res2.status}`);
    const body2 = await res2.text();
    assert.equal(body2.includes(env.sttApiKey), false, 'API key must never appear in error response');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
