import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SMARTDINE_CONFIG } from '@smartdine/shared';
import {
  hasDeepSeekConfig,
  hasGeminiConfig,
  hasLlmConfig,
  hasSarvamSttConfig,
  hasSupabaseServerConfig,
  loadEnv,
  resolveDeepSeekModel,
  validateLlmEnv,
  validateSttEnv,
} from './env.js';
import { createSupabaseAdminClient } from './db/supabase.js';
import { seedDiningTables, seedMenuItems, syncMenuDetails } from './db/seed.js';
import { MenuRepository, TicketRepository } from './db/repository.js';
import { DinerRepository } from './db/dinerRepository.js';
import { createMenuRouter } from './routes/menu.js';
import { createTicketsRouter } from './routes/tickets.js';
import { createSttRouter } from './routes/stt.js';
import { createParseRouter } from './routes/parse.js';
import { createSessionsRouter } from './routes/sessions.js';
import { createOrdersRouter } from './routes/orders.js';
import { createStaffRouter } from './routes/staff.js';
import { createReviewsRouter } from './routes/reviews.js';
import type { DinerDeps } from './routes/dinerShared.js';
import { withTimeout } from './utils.js';
import { hasSarvamTtsConfig } from './tts/sarvamTts.js';

const env = loadEnv();
const app = express();
app.use(cors({ exposedHeaders: ['X-Server-Time'] }));
app.use(express.json());
app.use((_req, res, next) => {
  res.setHeader('X-Server-Time', String(Date.now()));
  next();
});

const supabaseConfigured = hasSupabaseServerConfig(env);
const supabase = supabaseConfigured ? createSupabaseAdminClient(env) : null;
const menuRepo = supabase ? new MenuRepository(supabase) : null;
const ticketRepo = supabase ? new TicketRepository(supabase) : null;
const dinerRepo = supabase && ticketRepo ? new DinerRepository(supabase, ticketRepo) : null;
let dinerTablesReady: boolean | null = null;

function llmHealthFields() {
  return {
    geminiConfigured: hasGeminiConfig(env),
    deepseekConfigured: hasDeepSeekConfig(env),
    llmConfigured: hasLlmConfig(env),
    llmProvider: env.llmProvider,
    llmModel: env.llmProvider === 'deepseek' ? resolveDeepSeekModel(env) : env.llmModel,
  };
}

app.get('/api/health', async (_req, res) => {
  if (!menuRepo) {
    res.status(503).json({
      ok: false,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      sarvamConfigured: hasSarvamSttConfig(env),
      ...llmHealthFields(),
      supabaseConnected: false,
      menuCount: 0,
      error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env',
    });
    return;
  }

  try {
    const menuCount = await withTimeout(
      menuRepo.countMenuItems(),
      5000,
      'Supabase health check timed out after 5s'
    );
    res.json({
      ok: true,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      sarvamConfigured: hasSarvamSttConfig(env),
      ...llmHealthFields(),
      supabaseConnected: true,
      menuCount,
      // Voice: Sarvam hears (STT) and speaks (TTS); Gemini or DeepSeek understands
      ttsProvider: env.ttsProvider,
      sarvamTtsConfigured: hasSarvamTtsConfig(env),
      sarvamTtsModel: env.sarvamTtsModel,
      // false until supabase/migrations/002_diner_ai_ordering.sql has been run
      dinerOrderingReady: dinerTablesReady,
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      sarvamConfigured: hasSarvamSttConfig(env),
      ...llmHealthFields(),
      supabaseConnected: false,
      menuCount: 0,
      error: err instanceof Error ? err.message : 'Supabase connection error',
    });
  }
});

const dinerDeps: DinerDeps = {
  env,
  restaurant: SMARTDINE_CONFIG.restaurantName,
  getMenuRepo: () => menuRepo,
  getDinerRepo: () => dinerRepo,
};

app.use('/api/menu', createMenuRouter(() => menuRepo));
app.use('/api/tickets', createTicketsRouter(() => ticketRepo, { onClosed: (id) => dinerRepo?.onTicketClosed(id) ?? Promise.resolve() }));
app.use('/api/stt', createSttRouter(env, () => menuRepo));

// Diner-facing AI ordering: the AI assistant takes the order instead of a waiter
app.use('/api/sessions', createSessionsRouter(dinerDeps));
app.use('/api/orders', createOrdersRouter(dinerDeps));
app.use('/api/staff', createStaffRouter(dinerDeps));
app.use('/api/reviews', createReviewsRouter(dinerDeps));

// Deprecated: the waiter's voice order parser. Kept only until the diner front end
// replaces the waiter screen; remove with client/src/pages/WaiterPage.tsx.
app.use('/api/parse', createParseRouter(env, () => menuRepo));

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Malformed JSON request body', code: 'INVALID_JSON' });
    return;
  }
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Unexpected server error',
    code: 'INTERNAL_ERROR',
  });
});

function start() {
  const sttWarning = validateSttEnv(env);
  if (sttWarning) {
    console.warn(`[SmartDine Server] STT config warning: ${sttWarning}`);
  }
  const llmWarning = validateLlmEnv(env);
  if (llmWarning) {
    console.warn(`[SmartDine Server] LLM config warning: ${llmWarning}`);
  }

  app.listen(env.port, () => {
    const activeModel = env.llmProvider === 'deepseek' ? resolveDeepSeekModel(env) : env.llmModel;
    console.log(
      `[SmartDine Server] Listening on http://localhost:${env.port} ` +
        `(DEMO_MODE=${env.demoMode}, stt=${env.sttProvider}, llm=${env.llmProvider}:${activeModel})`
    );
  });

  if (supabase) {
    void seedMenuItems(supabase, { forceUpsert: false })
      .then(async (count) => {
        console.log(`[SmartDine Server] Supabase connected (menu_items=${count})`);
        dinerTablesReady = await syncMenuDetails(supabase);
        if (dinerTablesReady) {
          const { error } = await supabase.from('table_sessions').select('id').limit(1);
          dinerTablesReady = !error;
        }
        if (dinerTablesReady) {
          await seedDiningTables(supabase);
        }
        if (!dinerTablesReady) {
          console.warn(
            '[SmartDine Server] Diner ordering tables are missing: run supabase/migrations/002_diner_ai_ordering.sql in the Supabase SQL editor.'
          );
        }
      })
      .catch((err) => {
        console.warn(
          `[SmartDine Server] Supabase startup check warning: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      });
  }
}

start();
