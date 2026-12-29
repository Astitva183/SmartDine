import { createHash } from 'node:crypto';
import { DINER_LANGUAGE_INFO, type DinerLanguage } from '@smartdine/shared';
import type { ServerEnv } from '../env.js';

/**
 * Sarvam Bulbul text-to-speech: the assistant's replies, spoken in the diner's language.
 * Sarvam does the voice both ways (Saaras hears, Bulbul speaks); Gemini does the thinking.
 * Docs: https://docs.sarvam.ai/api-reference/text-to-speech/convert
 */
export const SARVAM_TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';
export const SARVAM_TTS_MAX_CHARS = 2500;

/**
 * bulbul:v3 voices per language, from Sarvam's per-language recommendations:
 * a clear female voice for each, like a friendly server.
 */
export const BULBUL_V3_VOICES: Record<DinerLanguage, string> = {
  en: 'ishita',
  hi: 'priya',
  kn: 'neha',
  ta: 'ishita',
  te: 'priya',
  ml: 'priya',
};

export class TtsServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code: 'MISSING_KEY' | 'BAD_TEXT' | 'UPSTREAM_AUTH' | 'UPSTREAM_RATE_LIMIT' | 'UPSTREAM_TIMEOUT' | 'UPSTREAM_ERROR'
  ) {
    super(message);
  }
}

export interface SpeechResult {
  audio: Buffer;
  mime: 'audio/mpeg';
  voice: string;
  model: string;
  cached: boolean;
}

/** Recent clips: greetings and confirmations repeat a lot, so they are spoken once. */
const CACHE_MAX = 120;
const cache = new Map<string, SpeechResult>();

/** Turns text written for reading into text that sounds right when spoken. */
export function textForSpeech(text: string): string {
  return text
    .replace(/₹\s?(\d[\d,]*(?:\.\d+)?)/g, '$1 rupees')
    .replace(/(\d+)\s?[×x]\s/g, '$1 ')
    .replace(/[*_#`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SARVAM_TTS_MAX_CHARS);
}

export function hasSarvamTtsConfig(env: ServerEnv): boolean {
  return env.ttsProvider === 'sarvam' && Boolean(env.sttApiKey.trim());
}

export async function synthesizeWithSarvam(env: ServerEnv, input: { text: string; language: DinerLanguage }): Promise<SpeechResult> {
  const apiKey = env.sttApiKey.trim();
  if (!apiKey || env.ttsProvider !== 'sarvam') {
    throw new TtsServiceError(503, 'Sarvam text-to-speech is not configured (STT_API_KEY holds the Sarvam key).', 'MISSING_KEY');
  }
  const text = textForSpeech(input.text);
  if (!text) throw new TtsServiceError(400, 'Nothing to say.', 'BAD_TEXT');

  const model = env.sarvamTtsModel;
  // A voice set in .env only fits bulbul:v3 unless it is a v4 persona; the per-language default is for v3
  const voice = env.sarvamTtsSpeaker || (model === 'bulbul:v3' ? BULBUL_V3_VOICES[input.language] : '');
  const key = createHash('sha1').update(`${model}|${voice}|${input.language}|${text}`).digest('hex');
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return { ...hit, cached: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  let res: Response;
  try {
    res = await fetch(SARVAM_TTS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-subscription-key': apiKey },
      body: JSON.stringify({
        text,
        language_code: DINER_LANGUAGE_INFO[input.language].sttCode,
        model,
        ...(voice ? { speaker: voice } : {}),
        pace: env.sarvamTtsPace,
        speech_sample_rate: 24000,
        output_audio_codec: 'mp3',
        // Reads numbers, dates and English words naturally ("2 dosa", "₹90")
        enable_preprocessing: true,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new TtsServiceError(504, 'Sarvam text-to-speech timed out.', 'UPSTREAM_TIMEOUT');
    throw new TtsServiceError(502, 'Could not reach Sarvam text-to-speech.', 'UPSTREAM_ERROR');
  } finally {
    clearTimeout(timer);
  }

  const raw = await res.text();
  let body: { audios?: string[]; error?: { message?: string } } | null = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = body?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) throw new TtsServiceError(res.status, `Sarvam rejected the API key: ${msg}`, 'UPSTREAM_AUTH');
    if (res.status === 429) throw new TtsServiceError(429, `Sarvam text-to-speech quota reached: ${msg}`, 'UPSTREAM_RATE_LIMIT');
    throw new TtsServiceError(502, `Sarvam text-to-speech failed: ${msg}`, 'UPSTREAM_ERROR');
  }
  const b64 = body?.audios?.join('') ?? '';
  if (!b64) throw new TtsServiceError(502, 'Sarvam returned no audio.', 'UPSTREAM_ERROR');

  const result: SpeechResult = { audio: Buffer.from(b64, 'base64'), mime: 'audio/mpeg', voice: voice || 'default', model, cached: false };
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return result;
}
