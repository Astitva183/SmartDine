import cors from 'cors';
import express from 'express';
import { SMARTDINE_CONFIG } from '@smartdine/shared';
import {
  hasGeminiConfig,
  hasSarvamSttConfig,
  hasSupabaseServerConfig,
  loadEnv,
  validateLlmEnv,
  validateSttEnv,
} from './env.js';
import { createSupabaseAdminClient } from './db/supabase.js';
import { seedMenuItems } from './db/seed.js';
import { MenuRepository, TicketRepository } from './db/repository.js';
import { createMenuRouter } from './routes/menu.js';
import { createTicketsRouter } from './routes/tickets.js';
import { createSttRouter } from './routes/stt.js';
import { createParseRouter } from './routes/parse.js';

const env = loadEnv();
const app = express();
app.use(cors());
app.use(express.json());

const supabaseConfigured = hasSupabaseServerConfig(env);
const supabase = supabaseConfigured ? createSupabaseAdminClient(env) : null;
const menuRepo = supabase ? new MenuRepository(supabase) : null;
const ticketRepo = supabase ? new TicketRepository(supabase) : null;

app.get('/api/health', async (_req, res) => {
  if (!menuRepo) {
    res.status(503).json({
      ok: false,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      supabaseConnected: false,
      menuCount: 0,
      error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env',
    });
    return;
  }

  try {
    const menuCount = await Promise.race([
      menuRepo.countMenuItems(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase health check timed out after 5s')), 5000)
      ),
    ]);
    res.json({
      ok: true,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      sarvamConfigured: hasSarvamSttConfig(env),
      geminiConfigured: hasGeminiConfig(env),
      supabaseConnected: true,
      menuCount,
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      restaurant: SMARTDINE_CONFIG.restaurantName,
      demoMode: env.demoMode,
      sttProvider: env.sttProvider,
      supabaseConnected: false,
      menuCount: 0,
      error: err instanceof Error ? err.message : 'Supabase connection error',
    });
  }
});

app.use('/api/menu', createMenuRouter(() => menuRepo));
app.use('/api/tickets', createTicketsRouter(() => ticketRepo));
app.use('/api/stt', createSttRouter(env, () => menuRepo));
app.use('/api/parse', createParseRouter(env, () => menuRepo));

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
    console.log(
      `[SmartDine Server] Listening on http://localhost:${env.port} ` +
        `(DEMO_MODE=${env.demoMode}, stt=${env.sttProvider})`
    );
  });

  if (supabase) {
    void seedMenuItems(supabase, { forceUpsert: false })
      .then((count) => {
        console.log(`[SmartDine Server] Supabase connected (menu_items=${count})`);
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
