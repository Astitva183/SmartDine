import { resolveDeepSeekModel, type ServerEnv } from '../env.js';

export const DEEPSEEK_CHAT_ENDPOINT = 'https://api.deepseek.com/chat/completions';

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

interface DeepSeekChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    type?: string;
    code?: string;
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

function redactSecrets(message: string): string {
  return message.replace(/(AIza[A-Za-z0-9_-]+|AQ\.[A-Za-z0-9._-]+|sk-[A-Za-z0-9_-]+)/g, '[redacted]');
}

function throwUpstreamHttpError(provider: string, status: number, rawMessage?: string): never {
  const safeMsg = redactSecrets(rawMessage || `HTTP ${status}`);

  if (status === 401 || status === 403) {
    throw new GeminiApiError(
      status,
      `${provider} authentication failed (HTTP ${status}): ${safeMsg}`,
      'UPSTREAM_AUTH'
    );
  }
  if (status === 429) {
    throw new GeminiApiError(
      429,
      `${provider} rate limit reached (HTTP 429): ${safeMsg}`,
      'UPSTREAM_RATE_LIMIT'
    );
  }
  throw new GeminiApiError(
    502,
    `${provider} API error (HTTP ${status}): ${safeMsg}`,
    'UPSTREAM_ERROR',
    status >= 500
  );
}

async function postJsonWithTimeout(
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; rawText: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiApiError(
        504,
        `${provider} timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`,
        'UPSTREAM_TIMEOUT'
      );
    }
    throw new GeminiApiError(
      502,
      `Network error reaching ${provider} API. Check connection or try again.`,
      'UPSTREAM_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }

  return {
    status: response.status,
    ok: response.ok,
    rawText: await response.text(),
  };
}

function parseModelJsonPayload(provider: string, candidateText: string | undefined): unknown {
  const trimmed = candidateText?.trim();
  if (!trimmed) {
    throw new GeminiApiError(502, `${provider} returned an empty response.`, 'INVALID_JSON');
  }
  try {
    return JSON.parse(stripJsonCodeFence(trimmed));
  } catch {
    throw new GeminiApiError(502, `${provider} returned malformed JSON.`, 'INVALID_JSON');
  }
}

/**
 * Calls DeepSeek Chat Completions API in JSON mode strictly from Express.
 * Never logs or exposes DEEPSEEK_API_KEY / LLM_API_KEY.
 */
async function callDeepSeekJson(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  options: { temperature?: number; timeoutMs?: number } = {}
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? 11_000;
  const apiKey = (env.deepseekApiKey ?? env.geminiApiKey).trim();
  if (!apiKey) {
    throw new GeminiApiError(
      503,
      'DeepSeek API key is not configured on the server (set DEEPSEEK_API_KEY or LLM_API_KEY in .env).',
      'MISSING_KEY'
    );
  }

  const model = resolveDeepSeekModel(env);
  const res = await postJsonWithTimeout(
    'DeepSeek',
    DEEPSEEK_CHAT_ENDPOINT,
    { Authorization: `Bearer ${apiKey}` },
    {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: options.temperature ?? 0.1,
      max_tokens: 1500,
    },
    timeoutMs
  );

  let parsedEnvelope: DeepSeekChatCompletionResponse | null = null;
  try {
    parsedEnvelope = res.rawText ? (JSON.parse(res.rawText) as DeepSeekChatCompletionResponse) : null;
  } catch {
    parsedEnvelope = null;
  }

  if (!res.ok) {
    throwUpstreamHttpError('DeepSeek', res.status, parsedEnvelope?.error?.message);
  }

  return parseModelJsonPayload('DeepSeek', parsedEnvelope?.choices?.[0]?.message?.content ?? undefined);
}

/**
 * Calls the configured LLM provider (Gemini or DeepSeek) in JSON mode strictly from Express.
 * Never logs or exposes API credentials.
 */
export async function callGeminiJson(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  options: { temperature?: number; timeoutMs?: number } = {}
): Promise<unknown> {
  if (env.llmProvider === 'deepseek') {
    return callDeepSeekJson(env, systemPrompt, userPrompt, options);
  }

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

  const res = await postJsonWithTimeout(
    'Gemini',
    url,
    { 'x-goog-api-key': apiKey },
    {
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
    },
    timeoutMs
  );

  let parsedEnvelope: GeminiGenerateContentResponse | null = null;
  try {
    parsedEnvelope = res.rawText ? (JSON.parse(res.rawText) as GeminiGenerateContentResponse) : null;
  } catch {
    parsedEnvelope = null;
  }

  if (!res.ok) {
    throwUpstreamHttpError('Gemini', res.status, parsedEnvelope?.error?.message);
  }

  const candidateText = parsedEnvelope?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('');

  return parseModelJsonPayload('Gemini', candidateText);
}
