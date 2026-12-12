import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Repo root is two levels above server/src
export const REPO_ROOT = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

export interface ServerEnv {
  demoMode: boolean;
  port: number;
  sttProvider: string;
  sttApiKey: string;
  sarvamSttModel: string;
  llmProvider: string;
  llmModel: string;
  geminiApiKey: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
}

export function loadEnv(): ServerEnv {
  const rawPort = Number((process.env.PORT || '3001').trim());
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3001;

  return {
    demoMode: (process.env.DEMO_MODE ?? 'true').trim().toLowerCase() !== 'false',
    port,
    sttProvider: (process.env.STT_PROVIDER || 'sarvam').trim().toLowerCase(),
    sttApiKey: process.env.STT_API_KEY || '',
    sarvamSttModel: (process.env.SARVAM_STT_MODEL || 'saaras:v4').trim(),
    llmProvider: (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase(),
    llmModel: (process.env.LLM_MODEL || 'gemini-3.5-flash-lite').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || '').trim(),
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}

export function hasSupabaseServerConfig(env: ServerEnv): boolean {
  return Boolean(env.supabaseUrl.trim() && env.supabaseServiceRoleKey.trim());
}

export function hasSarvamSttConfig(env: ServerEnv): boolean {
  return env.sttProvider === 'sarvam' && Boolean(env.sttApiKey.trim() && env.sarvamSttModel.trim());
}

export function hasGeminiConfig(env: ServerEnv): boolean {
  return env.llmProvider === 'gemini' && Boolean(env.geminiApiKey.trim() && env.llmModel.trim());
}

export function validateSttEnv(env: ServerEnv): string | null {
  if (env.sttProvider === 'sarvam') {
    if (!env.sttApiKey.trim()) {
      return 'STT_PROVIDER is set to "sarvam" but STT_API_KEY is missing in .env.';
    }
    if (!env.sarvamSttModel.trim()) {
      return 'STT_PROVIDER is set to "sarvam" but SARVAM_STT_MODEL is empty in .env.';
    }
  }
  return null;
}

export function validateLlmEnv(env: ServerEnv): string | null {
  if (!env.demoMode && env.llmProvider === 'gemini' && !env.geminiApiKey.trim()) {
    return 'DEMO_MODE is false and LLM_PROVIDER is "gemini", but GEMINI_API_KEY / LLM_API_KEY is missing in .env.';
  }
  return null;
}
