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
  /** Text-to-speech: Sarvam Bulbul speaks the assistant's replies (same Sarvam key as STT) */
  ttsProvider: string;
  sarvamTtsModel: string;
  /** Optional fixed voice; empty picks a voice per language */
  sarvamTtsSpeaker: string;
  sarvamTtsPace: number;
  /** Google Places API (New) for live Google Maps reviews; without both, sample reviews are shown and labelled */
  googlePlacesApiKey: string;
  googlePlaceId: string;
  llmProvider: string;
  llmModel: string;
  geminiApiKey: string;
  deepseekApiKey?: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  /** When set, staff routes (tables, service requests, insights, served) need it in x-staff-key */
  staffApiKey: string;
  /** When true, a diner must present the table's QR token to start a session */
  requireTableToken: boolean;
  /** Where the diner app is served, for the table QR links */
  publicAppUrl: string;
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
    ttsProvider: (process.env.TTS_PROVIDER || 'sarvam').trim().toLowerCase(),
    sarvamTtsModel: (process.env.SARVAM_TTS_MODEL || 'bulbul:v3').trim(),
    sarvamTtsSpeaker: (process.env.SARVAM_TTS_SPEAKER || '').trim().toLowerCase(),
    sarvamTtsPace: Math.min(2, Math.max(0.5, Number(process.env.SARVAM_TTS_PACE) || 1)),
    googlePlacesApiKey: (process.env.GOOGLE_PLACES_API_KEY || '').trim(),
    googlePlaceId: (process.env.GOOGLE_PLACE_ID || '').trim(),
    llmProvider: (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase(),
    llmModel:
      (process.env.LLM_MODEL || '').trim() ||
      ((process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase() === 'deepseek'
        ? 'deepseek-chat'
        : 'gemini-3.5-flash-lite'),
    geminiApiKey: (process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || '').trim(),
    deepseekApiKey: (process.env.DEEPSEEK_API_KEY || process.env.LLM_API_KEY || '').trim(),
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    staffApiKey: (process.env.STAFF_API_KEY || '').trim(),
    requireTableToken: (process.env.REQUIRE_TABLE_TOKEN ?? 'false').trim().toLowerCase() === 'true',
    publicAppUrl: (process.env.PUBLIC_APP_URL || 'http://localhost:5173').trim(),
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

export function hasDeepSeekConfig(env: ServerEnv): boolean {
  const key = (env.deepseekApiKey ?? env.geminiApiKey).trim();
  return env.llmProvider === 'deepseek' && Boolean(key);
}

export function hasLlmConfig(env: ServerEnv): boolean {
  return hasGeminiConfig(env) || hasDeepSeekConfig(env);
}

export function resolveDeepSeekModel(env: ServerEnv): string {
  const model = env.llmModel.trim();
  return model && model.startsWith('deepseek') ? model : 'deepseek-chat';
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
  if (!env.demoMode && env.llmProvider === 'deepseek' && !(env.deepseekApiKey ?? env.geminiApiKey).trim()) {
    return 'DEMO_MODE is false and LLM_PROVIDER is "deepseek", but DEEPSEEK_API_KEY / LLM_API_KEY is missing in .env.';
  }
  return null;
}
