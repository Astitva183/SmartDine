import type { MenuItem } from '@smartdine/shared';
import type { ServerEnv } from '../env.js';

export const SARVAM_STT_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
export const SARVAM_STT_MODEL = 'saaras:v4';
export const SARVAM_MAX_DURATION_SECONDS = 30;
export const SARVAM_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SarvamLanguageCode = 'unknown' | 'en-IN' | 'hi-IN' | 'kn-IN' | 'ta-IN' | 'te-IN' | 'ml-IN';
export type SarvamSttMode = 'codemix' | 'transcribe' | 'translate' | 'verbatim' | 'translit';

export interface TranscribeAudioInput {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  languageCode?: string;
  mode?: SarvamSttMode;
  keyterms?: string[];
}

export interface TranscribeAudioResult {
  requestId: string | null;
  transcript: string;
  languageCode: string | null;
  model: string;
  mode: SarvamSttMode;
}

export class SttServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code:
      | 'MISSING_KEY'
      | 'INVALID_AUDIO'
      | 'FILE_TOO_LARGE'
      | 'UPSTREAM_AUTH'
      | 'UPSTREAM_RATE_LIMIT'
      | 'UPSTREAM_BAD_REQUEST'
      | 'UPSTREAM_TIMEOUT'
      | 'UPSTREAM_ERROR'
  ) {
    super(message);
  }
}

const SUPPORTED_LANGUAGE_CODES = new Set<string>(['unknown', 'en-IN', 'hi-IN', 'kn-IN', 'ta-IN', 'te-IN', 'ml-IN']);

export function normalizeLanguageCode(raw?: string): SarvamLanguageCode {
  if (!raw) return 'unknown';
  const trimmed = raw.trim();
  if (SUPPORTED_LANGUAGE_CODES.has(trimmed)) {
    return trimmed as SarvamLanguageCode;
  }
  return 'unknown';
}

/** Spoken quantities in Kannada and Hindi that Saaras otherwise mishears ("ek" -> "he had"). */
const NUMBER_KEYTERMS = ['ondu', 'eradu', 'mooru', 'naalku', 'ek', 'do', 'teen', 'chaar'];

/**
 * Builds up to 50 keyterms (max 64 chars each) to bias Saaras v4 toward this menu:
 * every dish name first, then spoken number words, then the dishes' common aliases.
 */
export function buildMenuKeyterms(menu: MenuItem[]): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  const add = (raw: string) => {
    const term = raw.trim();
    const key = term.toLowerCase();
    if (!term || term.length > 64 || seen.has(key) || terms.length >= 50) return;
    seen.add(key);
    terms.push(term);
  };

  for (const item of menu) add(item.name);
  for (const word of NUMBER_KEYTERMS) add(word);
  // Aliases round-robin, so every dish gets its most common other name in before the cap
  const maxAliases = Math.max(0, ...menu.map((m) => m.aliases.length));
  for (let i = 0; i < maxAliases && terms.length < 50; i += 1) {
    for (const item of menu) {
      const alias = item.aliases[i];
      if (alias) add(alias);
    }
  }
  return terms;
}

/**
 * Calls Sarvam AI Saaras v4 REST API strictly from the Express backend.
 * Uses STT_API_KEY from server .env and never logs or exposes credentials.
 */
export async function transcribeWithSarvam(
  env: ServerEnv,
  input: TranscribeAudioInput
): Promise<TranscribeAudioResult> {
  if (env.sttProvider !== 'sarvam') {
    throw new SttServiceError(
      400,
      `Server STT_PROVIDER is "${env.sttProvider}", not "sarvam".`,
      'UPSTREAM_BAD_REQUEST'
    );
  }

  const apiKey = env.sttApiKey.trim();
  if (!apiKey) {
    throw new SttServiceError(
      503,
      'Sarvam AI is not configured on the server (STT_API_KEY missing in .env).',
      'MISSING_KEY'
    );
  }

  if (!input.buffer || input.buffer.length < 100) {
    throw new SttServiceError(
      400,
      'Audio recording is empty or too short. Hold or tap to record at least 1 second.',
      'INVALID_AUDIO'
    );
  }

  if (input.buffer.length > SARVAM_MAX_FILE_BYTES) {
    throw new SttServiceError(
      413,
      'Audio file exceeds the 10 MB limit for instant transcription.',
      'FILE_TOO_LARGE'
    );
  }

  const languageCode = normalizeLanguageCode(input.languageCode);
  const mode: SarvamSttMode = input.mode ?? 'codemix';
  const model = env.sarvamSttModel || SARVAM_STT_MODEL;

  // Strip codec suffix (e.g. "audio/webm;codecs=opus" -> "audio/webm") for clean multipart upload
  const cleanMime = (input.mimetype || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const safeFilename = input.originalname || (cleanMime.includes('wav') ? 'order.wav' : 'order.webm');

  const formData = new FormData();
  const audioBytes = new Uint8Array(input.buffer);
  const audioBlob = new Blob([audioBytes], { type: cleanMime });
  formData.append('file', audioBlob, safeFilename);
  formData.append('model', model);
  formData.append('mode', mode);
  formData.append('language_code', languageCode);

  if (input.keyterms && input.keyterms.length > 0) {
    formData.append('keyterms', JSON.stringify(input.keyterms.slice(0, 50)));
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  let response: Response;
  try {
    response = await fetch(SARVAM_STT_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
      },
      body: formData,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new SttServiceError(
        504,
        'Sarvam STT timed out after 25s. Check connection or try a shorter recording.',
        'UPSTREAM_TIMEOUT'
      );
    }
    throw new SttServiceError(
      502,
      'Network error reaching Sarvam STT service. Using browser fallback or retry.',
      'UPSTREAM_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let bodyJson: Record<string, unknown> | null = null;
  let rawText = '';
  try {
    rawText = await response.text();
    bodyJson = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
  } catch {
    bodyJson = null;
  }

  if (!response.ok) {
    const upstreamDetail =
      (typeof bodyJson?.message === 'string' && bodyJson.message) ||
      (typeof bodyJson?.error === 'string' && bodyJson.error) ||
      (bodyJson?.error &&
      typeof bodyJson.error === 'object' &&
      'message' in bodyJson.error &&
      typeof (bodyJson.error as { message?: unknown }).message === 'string'
        ? (bodyJson.error as { message: string }).message
        : null) ||
      (rawText ? rawText.slice(0, 200) : `HTTP ${response.status}`);

    // Sanitize: never echo any key-like strings in error details
    const safeDetail = upstreamDetail.replace(/sk_[A-Za-z0-9_-]+/g, '[redacted]');

    if (response.status === 401 || response.status === 403) {
      throw new SttServiceError(
        response.status,
        `Sarvam authentication failed (HTTP ${response.status}): ${safeDetail}. Verify STT_API_KEY in server .env.`,
        'UPSTREAM_AUTH'
      );
    }
    if (response.status === 429) {
      throw new SttServiceError(
        429,
        `Sarvam STT rate limit reached (HTTP 429): ${safeDetail}`,
        'UPSTREAM_RATE_LIMIT'
      );
    }
    if (response.status === 400 || response.status === 422) {
      throw new SttServiceError(
        400,
        `Audio could not be transcribed (HTTP ${response.status}): ${safeDetail}`,
        'UPSTREAM_BAD_REQUEST'
      );
    }

    throw new SttServiceError(502, `Sarvam STT HTTP ${response.status}: ${safeDetail}`, 'UPSTREAM_ERROR');
  }

  const transcript = typeof bodyJson?.transcript === 'string' ? bodyJson.transcript.trim() : '';
  return {
    requestId: typeof bodyJson?.request_id === 'string' ? bodyJson.request_id : null,
    transcript,
    languageCode:
      typeof bodyJson?.language_code === 'string' ? bodyJson.language_code : languageCode,
    model,
    mode,
  };
}
