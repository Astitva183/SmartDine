import type { ServerEnv } from '../env.js';

export class GeminiApiError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code:
      | 'MISSING_KEY'
      | 'UPSTREAM_AUTH'
      | 'UPSTREAM_RATE_LIMIT'
      | 'UPSTREAM_TIMEOUT'
      | 'UPSTREAM_ERROR'
      | 'INVALID_JSON',
    public readonly transient = false
  ) {
    super(message);
  }
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Calls Google Gemini generateContent REST API strictly from Express.
 * Never logs or exposes GEMINI_API_KEY / LLM_API_KEY.
 */
export async function callGeminiJson(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  options: { temperature?: number; timeoutMs?: number } = {}
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? 11_000;
  const apiKey = env.geminiApiKey.trim();
  if (!apiKey) {
    throw new GeminiApiError(
      503,
      'Gemini API key is not configured on the server (set GEMINI_API_KEY or LLM_API_KEY in .env).',
      'MISSING_KEY'
    );
  }

  const model = env.llmModel || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: options.temperature ?? 0.1,
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiApiError(
        504,
        `Gemini timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`,
        'UPSTREAM_TIMEOUT'
      );
    }
    throw new GeminiApiError(
      502,
      'Network error reaching Gemini API. Check connection or try again.',
      'UPSTREAM_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = await response.text();
  let parsedEnvelope: GeminiGenerateContentResponse | null = null;
  try {
    parsedEnvelope = rawText ? (JSON.parse(rawText) as GeminiGenerateContentResponse) : null;
  } catch {
    parsedEnvelope = null;
  }

  if (!response.ok) {
    const safeMsg = (parsedEnvelope?.error?.message || `HTTP ${response.status}`).replace(
      /(AIza[A-Za-z0-9_-]+|AQ\.[A-Za-z0-9._-]+)/g,
      '[redacted]'
    );

    if (response.status === 401 || response.status === 403) {
      throw new GeminiApiError(
        response.status,
        `Gemini authentication failed (HTTP ${response.status}): ${safeMsg}`,
        'UPSTREAM_AUTH'
      );
    }
    if (response.status === 429) {
      throw new GeminiApiError(
        429,
        `Gemini rate limit reached (HTTP 429): ${safeMsg}`,
        'UPSTREAM_RATE_LIMIT'
      );
    }
    throw new GeminiApiError(
      502,
      `Gemini API error (HTTP ${response.status}): ${safeMsg}`,
      'UPSTREAM_ERROR',
      response.status >= 500
    );
  }

  const candidateText = parsedEnvelope?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!candidateText) {
    throw new GeminiApiError(502, 'Gemini returned an empty response.', 'INVALID_JSON');
  }

  try {
    return JSON.parse(stripJsonCodeFence(candidateText));
  } catch {
    throw new GeminiApiError(502, 'Gemini returned malformed JSON.', 'INVALID_JSON');
  }
}
