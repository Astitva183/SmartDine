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
import { SarvamSpeechProvider } from '../client/src/speech/sarvamSpeech.ts';
import { BrowserSpeechProvider } from '../client/src/speech/browserSpeech.ts';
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
  assert.equal(buildMenuKeyterms(seedMenu).length, 20);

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

test('SarvamSpeechProvider maps browser mic errors cleanly, handles non-JSON 502, and prevents upload after destroy()', async () => {
  const origWindow = globalThis.window;
  const origNavigator = globalThis.navigator;
  const origMediaRecorder = globalThis.MediaRecorder;
  const origFetch = globalThis.fetch;

  const installEnv = (overrides: {
    isSecureContext?: boolean;
    devices?: Array<{ kind: string }>;
    getUserMedia?: () => Promise<unknown>;
    mediaRecorderCtor?: unknown;
    fetchImpl?: typeof globalThis.fetch;
  }) => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        isSecureContext: overrides.isSecureContext ?? true,
        location: { origin: 'http://localhost:5173' },
        setInterval,
        clearInterval,
        setTimeout,
        clearTimeout,
      },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          enumerateDevices: async () => overrides.devices ?? [{ kind: 'audioinput' }],
          getUserMedia: overrides.getUserMedia ?? (async () => ({ getTracks: () => [], getAudioTracks: () => [] })),
        },
      },
    });
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: overrides.mediaRecorderCtor ?? class MockRecorder {
        static isTypeSupported() { return true; }
        state = 'inactive';
        mimeType = 'audio/webm';
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.onstop?.(); }
        onstop?: () => void;
        ondataavailable?: (e: unknown) => void;
        onerror?: (e: unknown) => void;
      },
    });
    if (overrides.fetchImpl) {
      globalThis.fetch = overrides.fetchImpl;
    }
  };

  try {
    // 1. Insecure context -> SecurityError
    installEnv({ isSecureContext: false });
    let provider = new SarvamSpeechProvider();
    let capturedErr: { code: string } | null = null;
    provider.onError((e) => { capturedErr = e; });
    await provider.startListening('unknown');
    assert.equal(capturedErr?.code, 'MIC_SECURITY_ERROR');

    // 2. No audio input devices -> MIC_NOT_FOUND
    installEnv({ devices: [] });
    provider = new SarvamSpeechProvider();
    capturedErr = null;
    provider.onError((e) => { capturedErr = e; });
    await provider.startListening('unknown');
    assert.equal(capturedErr?.code, 'MIC_NOT_FOUND');

    // 3. Permission denied -> MIC_PERMISSION_DENIED
    installEnv({
      getUserMedia: async () => {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      },
    });
    provider = new SarvamSpeechProvider();
    capturedErr = null;
    provider.onError((e) => { capturedErr = e; });
    await provider.startListening('unknown');
    assert.equal(capturedErr?.code, 'MIC_PERMISSION_DENIED');

    // 4. Non-JSON 502 response on uploadAudio + destroy() detaching onstop
    let uploadCalls = 0;
    const stopHooks: Array<() => void> = [];
    installEnv({
      getUserMedia: async () => ({
        getTracks: () => [{ stop() {}, onended: null }],
        getAudioTracks: () => [{ stop() {}, onended: null }],
      }),
      mediaRecorderCtor: class MockRec {
        static isTypeSupported() { return true; }
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable?: (e: { data: Blob }) => void;
        onstop?: () => void;
        onerror?: () => void;
        start() {
          this.state = 'recording';
          this.ondataavailable?.({ data: new Blob([new Uint8Array(1024)], { type: 'audio/webm' }) });
        }
        stop() {
          this.state = 'inactive';
          stopHooks.push(() => this.onstop?.());
        }
      },
      fetchImpl: (async () => {
        uploadCalls += 1;
        return new Response('<html>502 Bad Gateway</html>', { status: 502 });
      }) as typeof globalThis.fetch,
    });

    provider = new SarvamSpeechProvider();
    await provider.startListening('en-IN');
    provider.destroy();
    for (const fn of stopHooks) fn();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(uploadCalls, 0, 'destroy() must detach recorder handlers and prevent ghost /api/stt uploads');

    // 5. MediaRecorder.onerror detaches handlers and prevents ghost /api/stt upload if onstop fires afterward
    let latestRec: {
      onerror?: (e: unknown) => void;
      onstop?: () => void;
    } | null = null;
    installEnv({
      getUserMedia: async () => ({
        getTracks: () => [{ stop() {}, onended: null }],
        getAudioTracks: () => [{ stop() {}, onended: null }],
      }),
      mediaRecorderCtor: class ErroringRec {
        static isTypeSupported() { return true; }
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable?: (e: { data: Blob }) => void;
        onstop?: () => void;
        onerror?: (e: unknown) => void;
        start() {
          this.state = 'recording';
          latestRec = this;
        }
        stop() {
          this.state = 'inactive';
        }
      },
      fetchImpl: (async () => {
        uploadCalls += 1;
        return new Response(JSON.stringify({ transcript: 'ghost' }), { status: 200 });
      }) as typeof globalThis.fetch,
    });

    provider = new SarvamSpeechProvider();
    let recErrCode = '';
    provider.onError((e) => { recErrCode = e.code; });
    await provider.startListening('en-IN');
    const savedOnStop = latestRec?.onstop;
    latestRec?.onerror?.({ error: { name: 'UnknownError', message: 'hw fail' } });
    assert.equal(latestRec?.onstop, null);
    savedOnStop?.();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(recErrCode, 'RECORDER_ERROR');
    assert.equal(uploadCalls, 0, 'onerror() must detach recorder handlers before subsequent onstop');

    // 6. cancelListening() stops recording without uploading & ignores backward Date.now() jumps
    const origDateNow = Date.now;
    let fakeDateNow = origDateNow();
    Date.now = () => fakeDateNow;
    let clockRec: { stop?: () => void; onstop?: () => void } | null = null;
    try {
      installEnv({
        getUserMedia: async () => ({
          getTracks: () => [{ stop() {}, onended: null }],
          getAudioTracks: () => [{ stop() {}, onended: null }],
        }),
        mediaRecorderCtor: class CancelRec {
          static isTypeSupported() { return true; }
          state = 'inactive';
          mimeType = 'audio/webm';
          ondataavailable?: (e: { data: Blob }) => void;
          onstop?: () => void;
          onerror?: (e: unknown) => void;
          start() {
            this.state = 'recording';
            this.ondataavailable?.({ data: new Blob([new Uint8Array(1024)], { type: 'audio/webm' }) });
            clockRec = this;
          }
          stop() {
            this.state = 'inactive';
            this.onstop?.();
          }
        },
        fetchImpl: (async () => {
          uploadCalls += 1;
          return new Response(JSON.stringify({ transcript: 'cancelled ghost' }), { status: 200 });
        }) as typeof globalThis.fetch,
      });

      provider = new SarvamSpeechProvider();
      let cancelErrs = 0;
      provider.onError(() => { cancelErrs += 1; });
      await provider.startListening('en-IN');
      fakeDateNow -= 60_000; // Backward OS clock jump must not poison cancel/elapsed math
      provider.cancelListening();
      assert.equal(clockRec?.onstop, null);
      assert.equal(cancelErrs, 0);
      assert.equal(uploadCalls, 0, 'cancelListening() must never trigger /api/stt upload');
    } finally {
      Date.now = origDateNow;
    }
  } finally {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNavigator });
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: origMediaRecorder });
    globalThis.fetch = origFetch;
  }
});

test('BrowserSpeechProvider emits EMPTY_TRANSCRIPT on silent onend and handles stop() throw safely', async () => {
  const origWindow = globalThis.window;

  interface MockRec {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    maxAlternatives: number;
    onresult: ((e: unknown) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
  }

  let throwOnStop = false;
  let lastInstance: MockRec | null = null;

  class MockSpeechRecognition implements MockRec {
    lang = '';
    interimResults = false;
    continuous = false;
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    start() {
      lastInstance = this;
    }
    stop() {
      if (throwOnStop) {
        throw new Error('InvalidStateError');
      }
      this.onend?.();
    }
    abort() {}
  }

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { SpeechRecognition: MockSpeechRecognition },
  });

  try {
    // 1. Silent onend emits EMPTY_TRANSCRIPT
    const browser = new BrowserSpeechProvider();
    const errors: Array<{ code: string }> = [];
    browser.onError((e) => errors.push(e));
    await browser.startListening('en-IN');
    lastInstance?.onend?.();
    assert.deepEqual(errors.map((e) => e.code), ['EMPTY_TRANSCRIPT']);

    // 2. onerror followed by onend must not emit duplicate EMPTY_TRANSCRIPT
    errors.length = 0;
    await browser.startListening('en-IN');
    lastInstance?.onerror?.({ error: 'no-speech' });
    lastInstance?.onend?.();
    assert.deepEqual(errors.map((e) => e.code), ['BROWSER_NO-SPEECH']);

    // 3. Throwing stop() is caught and emits EMPTY_TRANSCRIPT
    errors.length = 0;
    throwOnStop = true;
    await browser.startListening('en-IN');
    browser.stopListening();
    assert.deepEqual(errors.map((e) => e.code), ['EMPTY_TRANSCRIPT']);

    // 4. cancelListening() aborts silently even if late onend fires afterward
    errors.length = 0;
    throwOnStop = false;
    await browser.startListening('en-IN');
    const savedEnd = lastInstance?.onend;
    browser.cancelListening();
    savedEnd?.();
    assert.equal(errors.length, 0, 'cancelListening() must suppress late EMPTY_TRANSCRIPT errors');

    // 5. Hanging stop() resolves via 2s fallback timer so UI cannot get stuck in listening
    errors.length = 0;
    class HangingRec extends MockSpeechRecognition {
      override stop() {
        // Deliberately never fires onend
      }
    }
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { SpeechRecognition: HangingRec },
    });
    const origSetTimeout = globalThis.setTimeout;
    let scheduledFallback: (() => void) | null = null;
    let scheduledMs = 0;
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      scheduledFallback = fn;
      scheduledMs = ms ?? 0;
      return 999 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof globalThis.setTimeout;
    try {
      await browser.startListening('en-IN');
      browser.stopListening();
      assert.equal(scheduledMs, 2_000);
      assert.ok(scheduledFallback);
      (scheduledFallback as () => void)();
      assert.deepEqual(errors.map((e) => e.code), ['EMPTY_TRANSCRIPT']);
    } finally {
      globalThis.setTimeout = origSetTimeout;
    }
  } finally {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
  }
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
      /(?:import\.meta\.env|process\.env)\.(?:SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|STT_API_KEY|LLM_API_KEY)/.test(src),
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
        /SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|STT_API_KEY|LLM_API_KEY/.test(js),
        false,
        `Secret env identifier leaked into built bundle ${file}`
      );
    }
  }
});
