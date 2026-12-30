import fs from 'node:fs';
import path from 'node:path';
import type { MenuItem, OrderLineInput, ParseApiResponse } from '../shared/src/index.ts';
import { hasLlmConfig, loadEnv, resolveDeepSeekModel } from '../server/src/env.ts';
import { parseOrderTranscript } from '../server/src/llm/parseService.ts';

interface ExpectedItemSpec {
  menu_item_id: string;
  quantity?: number;
  modifiers?: string[];
}

interface ParseTestCase {
  id: string;
  category: string;
  transcript: string;
  current_order: OrderLineInput[];
  menu_overrides?: Record<string, boolean>;
  expect: {
    items?: ExpectedItemSpec[];
    ask_question?: boolean;
    ambiguity_type?: 'item' | 'quantity' | 'modifier' | 'general';
    no_add_item?: boolean;
    unavailable_includes?: string[];
    alternatives_requested?: boolean;
    unknown_min?: number;
    unsupported_or_question?: boolean;
    op_types?: string[];
  };
}

function evaluateCase(tc: ParseTestCase, actual: ParseApiResponse): { pass: boolean; reason: string } {
  const addOps = actual.operations.filter(
    (op): op is Extract<ParseApiResponse['operations'][number], { op: 'add_item' }> =>
      op.op === 'add_item'
  );
  const askOps = actual.operations.filter(
    (op): op is Extract<ParseApiResponse['operations'][number], { op: 'ask_question' }> =>
      op.op === 'ask_question'
  );

  if (tc.expect.no_add_item && addOps.length > 0) {
    return { pass: false, reason: `Expected 0 add_item ops, got ${addOps.length}` };
  }

  if (tc.expect.ask_question && askOps.length === 0) {
    return { pass: false, reason: 'Expected ask_question operation' };
  }

  if (tc.expect.ambiguity_type) {
    const typeMatched = askOps.some((q) => q.ambiguity_type === tc.expect.ambiguity_type);
    if (!typeMatched && askOps.length > 0) {
      // Tolerate missing optional ambiguity_type if question text matches intent cleanly
      const qLower = askOps[0].question.toLowerCase();
      if (tc.expect.ambiguity_type === 'quantity' && !/how many|quantity/.test(qLower)) {
        return { pass: false, reason: `Expected quantity question, got "${askOps[0].question}"` };
      }
      if (tc.expect.ambiguity_type === 'item' && !/which/.test(qLower)) {
        return { pass: false, reason: `Expected item choice question, got "${askOps[0].question}"` };
      }
    }
  }

  if (tc.expect.unavailable_includes) {
    for (const expectedName of tc.expect.unavailable_includes) {
      const hit = actual.unavailable.find(
        (u) => u.requested.toLowerCase() === expectedName.toLowerCase()
      );
      if (!hit) {
        return { pass: false, reason: `Missing unavailable item "${expectedName}"` };
      }
      if (
        tc.expect.alternatives_requested !== undefined &&
        Boolean(hit.alternatives_requested) !== tc.expect.alternatives_requested
      ) {
        return {
          pass: false,
          reason: `Expected alternatives_requested=${tc.expect.alternatives_requested}, got ${hit.alternatives_requested}`,
        };
      }
    }
  }

  if (tc.expect.unknown_min !== undefined && actual.unknown.length < tc.expect.unknown_min) {
    return { pass: false, reason: `Expected >= ${tc.expect.unknown_min} unknown items` };
  }

  if (tc.expect.unsupported_or_question) {
    const hasUnsupp = (actual.unsupported_modifiers?.length ?? 0) > 0;
    const hasModQuestion = askOps.length > 0;
    if (!hasUnsupp && !hasModQuestion) {
      return { pass: false, reason: 'Expected unsupported modifier report or clarification question' };
    }
  }

  if (tc.expect.op_types) {
    const actualTypes = new Set(actual.operations.map((o) => o.op));
    for (const reqType of tc.expect.op_types) {
      if (!actualTypes.has(reqType as ParseApiResponse['operations'][number]['op'])) {
        return { pass: false, reason: `Missing operation type "${reqType}"` };
      }
    }
  }

  if (tc.expect.items) {
    const unmatched = [...addOps];
    for (const exp of tc.expect.items) {
      const idx = unmatched.findIndex((cand) => {
        if (cand.menu_item_id !== exp.menu_item_id) return false;
        if (exp.quantity !== undefined && cand.quantity !== exp.quantity) return false;
        if (exp.modifiers !== undefined) {
          const candMods = cand.modifiers.map((m) => m.toLowerCase());
          const allFound = exp.modifiers.every((em) => candMods.includes(em.toLowerCase()));
          if (!allFound) return false;
          if (exp.modifiers.length === 0 && candMods.length > 0) return false;
        }
        return true;
      });
      if (idx === -1) {
        return {
          pass: false,
          reason: `Missing expected item ${exp.quantity ?? '?'}x ${exp.menu_item_id} [${(exp.modifiers ?? []).join(', ')}] in ${JSON.stringify(addOps)}`,
        };
      }
      unmatched.splice(idx, 1);
    }
  }

  return { pass: true, reason: 'OK' };
}

async function runWithRateLimitRetry(
  env: ReturnType<typeof loadEnv>,
  tc: ParseTestCase,
  menu: MenuItem[],
  useDemo: boolean
): Promise<ParseApiResponse> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await parseOrderTranscript(env, {
        transcript: tc.transcript,
        tableNumber: 4,
        currentOrder: tc.current_order,
        menu,
        useDemo,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|rate limit/i.test(msg) && attempt < 3) {
        console.log(`  [rate-limit backoff] sleeping 22s before retry (${tc.id})...`);
        await new Promise((r) => setTimeout(r, 22_000));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Exhausted retries');
}

async function main() {
  const env = loadEnv();
  const forceDemo = process.argv.includes('--demo') || env.demoMode || !hasLlmConfig(env);
  const baseMenu = JSON.parse(
    fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')
  ) as MenuItem[];
  const cases = JSON.parse(
    fs.readFileSync(path.resolve('tests/parse_test_cases.json'), 'utf-8')
  ) as ParseTestCase[];

  const activeModel = env.llmProvider === 'deepseek' ? resolveDeepSeekModel(env) : env.llmModel;
  console.log(
    `\nSmartDine Voice — Milestone 10 Parser Accuracy Benchmark (${cases.length} cases, provider=${
      forceDemo ? 'demo' : `${env.llmProvider}:${activeModel}`
    })\n`
  );

  let passed = 0;
  const failures: Array<{ id: string; category: string; reason: string }> = [];

  for (let i = 0; i < cases.length; i += 1) {
    const tc = cases[i];
    const effectiveMenu = baseMenu.map((item) =>
      tc.menu_overrides && item.id in tc.menu_overrides
        ? { ...item, available: tc.menu_overrides[item.id] }
        : item
    );

    const t0 = performance.now();
    let evalResult: { pass: boolean; reason: string };
    let latencyMs = 0;

    try {
      const res = await runWithRateLimitRetry(env, tc, effectiveMenu, forceDemo);
      latencyMs = Math.round(performance.now() - t0);
      evalResult = evaluateCase(tc, res);
    } catch (err) {
      latencyMs = Math.round(performance.now() - t0);
      evalResult = { pass: false, reason: err instanceof Error ? err.message : String(err) };
    }

    const badge = evalResult.pass ? 'PASS' : 'FAIL';
    if (evalResult.pass) passed += 1;
    else failures.push({ id: tc.id, category: tc.category, reason: evalResult.reason });

    console.log(
      `[${badge}] ${tc.id.padEnd(14)} (${tc.category.padEnd(20)}) ${String(latencyMs).padStart(5)}ms | ${
        evalResult.pass ? 'OK' : evalResult.reason
      }`
    );

    // Polite 4.2s pacing on Gemini free tier (15 RPM cap)
    if (!forceDemo && i < cases.length - 1) {
      await new Promise((r) => setTimeout(r, 4200));
    }
  }

  const accuracy = ((passed / cases.length) * 100).toFixed(1);
  console.log(`\nSummary: ${passed}/${cases.length} passed (${accuracy}% accuracy)\n`);

  if (failures.length > 0) {
    console.log('Failures:');
    for (const f of failures) {
      console.log(` - ${f.id} [${f.category}]: ${f.reason}`);
    }
    console.log('');
    process.exitCode = 1;
  }
}

void main();
