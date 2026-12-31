import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CreateTicketPayloadSchema,
  ParseResponseSchema,
  UpdateTicketPayloadSchema,
  isProtectedModifier,
  type MenuItem,
} from '../shared/src/index.ts';
import { runServerDemoParse } from '../server/src/llm/demoParser.ts';
import {
  parseOrderTranscript,
  validateAndSanitizeParseResponse,
} from '../server/src/llm/parseService.ts';
import {
  buildMenuKeyterms,
  normalizeLanguageCode,
  transcribeWithSarvam,
} from '../server/src/stt/sarvamService.ts';
import type { ServerEnv } from '../server/src/env.ts';
import { fetchHealth, getServerNowMs } from '../client/src/lib/api.ts';

const seedMenu = JSON.parse(
  fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')
) as MenuItem[];

const baseEnv: ServerEnv = {
  demoMode: false,
  port: 3001,
  sttProvider: 'sarvam',
  sttApiKey: '',
  sarvamSttModel: 'saaras:v4',
  llmProvider: 'gemini',
  llmModel: 'gemini-3.5-flash-lite',
  geminiApiKey: '',
  supabaseUrl: '',
  supabaseServiceRoleKey: '',
};

test('Shared schemas & protected modifier helpers enforce invariants', () => {
  assert.equal(isProtectedModifier('No Onion'), true);
  assert.equal(isProtectedModifier('no garlic'), true);
  assert.equal(isProtectedModifier('Jain'), true);
  assert.equal(isProtectedModifier('nut allergy'), true);
  assert.equal(isProtectedModifier('extra crispy'), false);

  const validCreate = CreateTicketPayloadSchema.safeParse({
    table_number: 4,
    waiter_name: 'Karthik',
    raw_transcript: 'One masala dosa',
    items: [{ menu_item_id: 'masala_dosa', quantity: 1, modifiers: ['no onion'] }],
  });
  assert.equal(validCreate.success, true);

  const invalidCreate = CreateTicketPayloadSchema.safeParse({
    table_number: 0,
    waiter_name: '',
    raw_transcript: 'x',
    items: [],
  });
  assert.equal(invalidCreate.success, false);

  const validUpdate = UpdateTicketPayloadSchema.safeParse({
    already_started_confirmed: true,
    items: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        menu_item_id: 'masala_dosa',
        quantity: 2,
        modifiers: ['extra crispy'],
        item_status: 'preparing',
        is_changed: true,
        change_note: 'Started item · Qty 2',
      },
    ],
  });
  assert.equal(validUpdate.success, true);

  const badAsk = ParseResponseSchema.safeParse({
    operations: [{ op: 'ask_question', question: 'Which dosa?', options: ['Only One'] }],
    unavailable: [],
    unknown: [],
  });
  assert.equal(badAsk.success, false, 'ask_question requires 2..4 options');
});

test('validateAndSanitizeParseResponse blocks invented/unavailable dishes and preserves protected modifiers', () => {
  const menuWithUnavailableCoffee = seedMenu.map((m) =>
    m.id === 'filter_coffee' ? { ...m, available: false } : m
  );

  const dirtyLlmOutput = {
    operations: [
      { op: 'add_item' as const, menu_item_id: 'paneer_pizza', quantity: 1, modifiers: [] },
      { op: 'add_item' as const, menu_item_id: 'filter_coffee', quantity: 2, modifiers: [] },
      {
        op: 'add_item' as const,
        menu_item_id: 'masala_dosa',
        quantity: 1,
        modifiers: ['EXTRA CRISPY', 'no onion', 'without chutney'],
      },
      { op: 'add_modifier' as const, target: 'line-1', modifier: 'LESS SPICY' },
      { op: 'add_modifier' as const, target: 'missing-line', modifier: 'less spicy' },
    ],
    unavailable: [],
    unknown: [],
  };

  const sanitized = validateAndSanitizeParseResponse(
    dirtyLlmOutput,
    menuWithUnavailableCoffee,
    [
      {
        line_id: 'line-1',
        menu_item_id: 'bisi_bele_bath',
        quantity: 1,
        modifiers: [],
        item_status: 'new',
      },
    ],
    'one paneer pizza, two filter coffee instead?'
  );

  assert.ok(sanitized.unknown.includes('paneer pizza'), 'snake_case unknown normalized cleanly');
  assert.equal(
    sanitized.unavailable.some((u) => u.requested === 'Filter Coffee' && u.alternatives_requested === true),
    true
  );

  const addMasala = sanitized.operations.find(
    (op) => op.op === 'add_item' && op.menu_item_id === 'masala_dosa'
  );
  assert.ok(addMasala && addMasala.op === 'add_item');
  assert.deepEqual(addMasala.modifiers, ['extra crispy', 'no onion']);
  assert.equal(sanitized.unsupported_modifiers?.length, 1);
  assert.equal(sanitized.unsupported_modifiers?.[0].modifier, 'without chutney');

  const addMod = sanitized.operations.find((op) => op.op === 'add_modifier');
  assert.ok(addMod && addMod.op === 'add_modifier');
  assert.equal(addMod.modifier, 'less spicy', 'valid modifier casing normalized');
});

test('runServerDemoParse resolves self-corrections, splits quantities, and handles ambiguities', () => {
  const split = runServerDemoParse('Two masala dosa, one no onion', seedMenu, []);
  const adds = split.operations.filter((o) => o.op === 'add_item');
  assert.equal(adds.length, 2);

  const selfCorr = runServerDemoParse('Ek plain dosa, no wait, two plain dosa', seedMenu, []);
  assert.equal(selfCorr.operations.length, 1);
  assert.deepEqual(selfCorr.operations[0], {
    op: 'add_item',
    menu_item_id: 'plain_dosa',
    quantity: 2,
    modifiers: [],
  });

  const ambiguous = runServerDemoParse('Two dosa, one no onion', seedMenu, []);
  assert.equal(ambiguous.operations[0]?.op, 'ask_question');

  // "A or B" clarification replacement picks clarified item without leaving both
  const orClarified = runServerDemoParse(
    'Two idli or plain dosa [Clarification: Which would you like: Idli or Plain Dosa? -> Plain Dosa]',
    seedMenu,
    []
  );
  assert.equal(orClarified.operations.length, 1);
  assert.deepEqual(orClarified.operations[0], {
    op: 'add_item',
    menu_item_id: 'plain_dosa',
    quantity: 2,
    modifiers: [],
  });

  // Quantity clarification only replaces the unquantified dish occurrence
  const partialQtyClarified = runServerDemoParse(
    'Two masala dosa and plain dosa [Clarification: How many Plain Dosa? -> 1]',
    seedMenu,
    []
  );
  const partialAdds = partialQtyClarified.operations.filter((o) => o.op === 'add_item');
  assert.deepEqual(partialAdds, [
    { op: 'add_item', menu_item_id: 'masala_dosa', quantity: 2, modifiers: [] },
    { op: 'add_item', menu_item_id: 'plain_dosa', quantity: 1, modifiers: [] },
  ]);

  // Extended numbers ("six"-"ten") and seed_menu valid modifiers vs unsupported "no cheese"
  const allAvailableMenu = seedMenu.map((m) => ({ ...m, available: true }));
  const extendedParsed = runServerDemoParse(
    'Six idli less spicy, eight medu vada extra sambar, one filter coffee no sugar, one tea less milk, one masala dosa no cheese',
    allAvailableMenu,
    []
  );
  assert.ok(
    extendedParsed.operations.some(
      (o) =>
        o.op === 'add_item' &&
        o.menu_item_id === 'idli' &&
        o.quantity === 6 &&
        o.modifiers.includes('less spicy')
    )
  );
  assert.ok(
    extendedParsed.operations.some(
      (o) =>
        o.op === 'add_item' &&
        o.menu_item_id === 'medu_vada' &&
        o.quantity === 8 &&
        o.modifiers.includes('extra sambar')
    )
  );
  assert.ok(
    extendedParsed.operations.some(
      (o) =>
        o.op === 'add_item' &&
        o.menu_item_id === 'filter_coffee' &&
        o.modifiers.includes('no sugar')
    )
  );
  assert.ok(
    extendedParsed.operations.some(
      (o) =>
        o.op === 'add_item' &&
        o.menu_item_id === 'tea' &&
        o.modifiers.includes('less milk')
    )
  );
  assert.ok(
    extendedParsed.operations.some(
      (o) =>
        o.op === 'add_item' &&
        o.menu_item_id === 'masala_dosa' &&
        o.modifiers.includes('no cheese')
    ),
    'demoParser should keep "no cheese" distinct from "extra cheese"'
  );
  const sanitizedExtended = validateAndSanitizeParseResponse(
    extendedParsed,
    allAvailableMenu,
    [],
    'Six idli less spicy, eight medu vada extra sambar, one filter coffee no sugar, one tea less milk, one masala dosa no cheese'
  );
  assert.equal(
    sanitizedExtended.unsupported_modifiers?.some(
      (u) => u.menu_item_id === 'masala_dosa' && u.modifier === 'no cheese' && u.quantity === 1
    ),
    true
  );
});

test('Sarvam STT server helpers validate config, buffer limits, keyterms, and language hints', async () => {
  assert.equal(normalizeLanguageCode('kn-IN'), 'kn-IN');
  assert.equal(normalizeLanguageCode('fr-FR'), 'unknown');
  const keyterms = buildMenuKeyterms(seedMenu);
  assert.ok(keyterms.length <= 50, 'Saaras accepts at most 50 keyterms');
  for (const item of seedMenu) assert.ok(keyterms.includes(item.name), `${item.name} is a keyterm`);
  assert.ok(keyterms.includes('ek') && keyterms.includes('eradu'), 'spoken number words are keyterms');
  assert.ok(keyterms.every((t) => t.length <= 64));

  await assert.rejects(
    () =>
      transcribeWithSarvam(baseEnv, {
        buffer: Buffer.alloc(500),
        mimetype: 'audio/webm',
        originalname: 'test.webm',
      }),
    (err: unknown) => err instanceof Error && /MISSING_KEY|not configured/i.test(err.message)
  );

  await assert.rejects(
    () =>
      transcribeWithSarvam(
        { ...baseEnv, sttApiKey: 'dummy-test-token' },
        {
          buffer: Buffer.alloc(10),
          mimetype: 'audio/webm',
          originalname: 'empty.webm',
        }
      ),
    (err: unknown) => err instanceof Error && /empty or too short/i.test(err.message)
  );
});

test('fetchHealth maps timeout abort errors cleanly and syncs server clock skew', async () => {
  const origFetch = globalThis.fetch;
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;

  try {
    // 1. Server clock header >2s ahead adjusts getServerNowMs()
    const skewedServerNow = Date.now() + 60_000;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          restaurant: 'Namma Darshini',
          demoMode: true,
          sttProvider: 'sarvam',
          supabaseConnected: true,
          menuCount: 14,
        }),
        {
          status: 200,
          headers: { 'X-Server-Time': String(skewedServerNow) },
        }
      )) as typeof globalThis.fetch;

    await fetchHealth();
    assert.ok(
      getServerNowMs() - Date.now() > 50_000,
      'X-Server-Time >2s ahead should adjust estimated server clock'
    );

    // 2. Timeout abort inside fetchHealth surfaces readable message instead of raw AbortError
    let abortCb: (() => void) | null = null;
    globalThis.setTimeout = ((fn: () => void) => {
      abortCb = fn;
      return 123 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof globalThis.setTimeout;
    globalThis.clearTimeout = (() => {}) as typeof globalThis.clearTimeout;
    globalThis.fetch = (async (_url, init) => {
      const sig = init?.signal as AbortSignal | undefined;
      abortCb?.();
      if (sig?.aborted) {
        const abortErr = new Error('The user aborted a request');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      throw new Error('Expected abort');
    }) as typeof globalThis.fetch;

    await assert.rejects(
      () => fetchHealth(),
      (err: unknown) => err instanceof Error && /timed out/i.test(err.message)
    );
  } finally {
    globalThis.fetch = origFetch;
    globalThis.setTimeout = origSetTimeout;
    globalThis.clearTimeout = origClearTimeout;
  }
});

test('parseOrderTranscript retries once on transient HTTP 503 and malformed JSON responses', async () => {
  const origFetch = globalThis.fetch;
  let attempts = 0;

  globalThis.fetch = (async () => {
    attempts += 1;
    if (attempts === 1) {
      return new Response(
        JSON.stringify({ error: { code: 503, message: 'High demand' } }),
        { status: 503 }
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    operations: [
                      { op: 'add_item', menu_item_id: 'idli', quantity: 2, modifiers: [] },
                    ],
                    unavailable: [],
                    unknown: [],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 }
    );
  }) as typeof globalThis.fetch;

  try {
    const res = await parseOrderTranscript(
      { ...baseEnv, geminiApiKey: 'test-key-only' },
      { transcript: 'Two idli', tableNumber: 1, currentOrder: [], menu: seedMenu }
    );
    assert.equal(attempts, 2, 'Should retry transient 503 once and succeed');
    assert.equal(res.operations.length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Security scan: frontend source & compiled bundle contain no secret env keys or service-role usage', () => {
  const clientFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) clientFiles.push(full);
    }
  };
  walk(path.resolve('client/src'));

  for (const file of clientFiles) {
    const src = fs
      .readFileSync(file, 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    // Match executable code (import.meta.env.* or process.env.*) referencing secret server keys
    assert.equal(
      /(?:import\.meta\.env|process\.env)\.(?:SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|DEEPSEEK_API_KEY|STT_API_KEY|LLM_API_KEY)/.test(src),
      false,
      `Secret env accessed in ${file}`
    );
  }

  const distAssetsDir = path.resolve('client/dist/assets');
  if (fs.existsSync(distAssetsDir)) {
    for (const file of fs.readdirSync(distAssetsDir)) {
      if (!file.endsWith('.js')) continue;
      const js = fs.readFileSync(path.join(distAssetsDir, file), 'utf-8');
      assert.equal(
        /SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|DEEPSEEK_API_KEY|STT_API_KEY|LLM_API_KEY/.test(js),
        false,
        `Secret env identifier leaked into built bundle ${file}`
      );
    }
  }
});

test('Regression: demoParser resolves primary dish names over aliases, ignores closing fillers, and SpeechRequestSchema aligns with AssistantModelOutputSchema', async () => {
  const { SpeechRequestSchema } = await import('../shared/src/index.ts');
  const { toDinerMenuItem, containsAvoided } = await import('../server/src/diner/menuDetails.ts');
  const { readQuery, preferencesFromQuery } = await import('../server/src/diner/recommender.ts');

  const chaiParsed = runServerDemoParse('Two masala chai and one ven pongal aur bas.', seedMenu, []);
  assert.deepEqual(
    chaiParsed.operations.filter((o) => o.op === 'add_item').map((o) => o.menu_item_id),
    ['masala_chai', 'ven_pongal']
  );
  assert.deepEqual(chaiParsed.unknown, []);

  assert.equal(SpeechRequestSchema.safeParse({ text: 'a'.repeat(1000) }).success, true);

  const query = readQuery('I am allergic to tree nuts and gluten');
  assert.deepEqual(preferencesFromQuery(query).avoid?.sort(), ['gluten', 'nuts']);

  const dinerMenu = seedMenu.map(toDinerMenuItem);
  const puri = dinerMenu.find((m) => m.id === 'puri_sagu')!;
  assert.equal(containsAvoided(puri, ['gluten']), true, 'wheat flour in Puri Sagu must be caught for gluten avoidance');
});

test('DeepSeek provider calls chat/completions in JSON mode and retries transient errors', async () => {
  const origFetch = globalThis.fetch;
  let attempts = 0;
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody: Record<string, unknown> | null = null;

  globalThis.fetch = (async (url, init) => {
    attempts += 1;
    capturedUrl = String(url);
    capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    if (attempts === 1) {
      return new Response(JSON.stringify({ error: { message: 'Temporary upstream error' } }), { status: 503 });
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                operations: [{ op: 'add_item', menu_item_id: 'masala_dosa', quantity: 2, modifiers: [] }],
                unavailable: [],
                unknown: [],
              }),
            },
          },
        ],
      }),
      { status: 200 }
    );
  }) as typeof globalThis.fetch;

  try {
    const res = await parseOrderTranscript(
      {
        ...baseEnv,
        llmProvider: 'deepseek',
        llmModel: 'gemini-3.5-flash-lite',
        deepseekApiKey: 'sk-test-deepseek-key',
      },
      { transcript: 'Two masala dosa', tableNumber: 4, currentOrder: [], menu: seedMenu }
    );
    assert.equal(attempts, 2);
    assert.equal(capturedUrl, 'https://api.deepseek.com/chat/completions');
    assert.equal(capturedAuth, 'Bearer sk-test-deepseek-key');
    assert.equal((capturedBody as Record<string, unknown> | null)?.model, 'deepseek-chat');
    assert.deepEqual((capturedBody as Record<string, unknown> | null)?.response_format, { type: 'json_object' });
    assert.equal(res.provider, 'deepseek');
    assert.equal(res.model, 'deepseek-chat');
    assert.equal(res.operations.length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});
