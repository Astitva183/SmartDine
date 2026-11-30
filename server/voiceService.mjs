import { LANGUAGE_MAP, SUPPORTED_LANGUAGE_CODES } from '../shared/menuData.mjs';
import { detectLanguage } from './fallbackNlu.mjs';
import { getApiKeys } from './requestKeys.mjs';

const VOICE_TIMEOUT_MS = 10000;
const GEMINI_STT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
];
const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';

function redactSecrets(text) {
  let out = String(text ?? '');
  const secrets = [getApiKeys().gemini, getApiKeys().sarvam].filter(
    (s) => s && s.trim().length >= 6
  );
  for (const secret of secrets) {
    out = out.split(secret.trim()).join('[REDACTED]');
  }
  return out;
}

function normalizeLanguageCodeSafe(input, fallback = 'en') {
  const safeFallback = SUPPORTED_LANGUAGE_CODES.includes(fallback) ? fallback : 'en';
  if (!input) return safeFallback;
  const lower = String(input).trim().toLowerCase();
  if (SUPPORTED_LANGUAGE_CODES.includes(lower)) return lower;
  const prefix = lower.split(/[-_]/)[0];
  if (SUPPORTED_LANGUAGE_CODES.includes(prefix)) return prefix;
  return safeFallback;
}

function parseBase64Audio(audioBase64, explicitMimeType) {
  const raw = String(audioBase64 ?? '').trim();
  if (!raw) {
    return { base64: '', mimeType: explicitMimeType || 'audio/webm' };
  }
  const dataUrlMatch = raw.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    return {
      mimeType: explicitMimeType || dataUrlMatch[1].trim() || 'audio/webm',
      base64: dataUrlMatch[2].replace(/\s+/g, ''),
    };
  }
  return {
    mimeType: (explicitMimeType || 'audio/webm').split(';')[0].trim(),
    base64: raw.replace(/\s+/g, ''),
  };
}

function extensionFromMime(mimeType) {
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('wav')) return 'wav';
  if (m.includes('mp3') || m.includes('mpeg')) return 'mp3';
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('flac')) return 'flac';
  return 'webm';
}

function addWavHeaderToPcm(pcmBuffer, sampleRate = 24000) {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

async function transcribeWithSarvam({ apiKey, audioBuffer, mimeType, languageHint }) {
  const formData = new FormData();
  const ext = extensionFromMime(mimeType);
  const blob = new Blob([audioBuffer], { type: mimeType || 'audio/webm' });
  formData.append('file', blob, `audio.${ext}`);

  const hintLang = normalizeLanguageCodeSafe(languageHint, '');
  if (hintLang && LANGUAGE_MAP[hintLang]?.sarvamCode) {
    formData.append('language_code', LANGUAGE_MAP[hintLang].sarvamCode);
  } else {
    formData.append('language_code', 'unknown');
  }
  formData.append('mode', 'transcribe');

  const response = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
    },
    body: formData,
    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Sarvam STT HTTP ${response.status}`);
  }

  const data = await response.json();
  const transcript = String(data?.transcript ?? '').trim();
  if (!transcript) {
    throw new Error('Sarvam STT returned empty transcript');
  }

  const rawLang = data?.language_code;
  const fallbackLang = normalizeLanguageCodeSafe(languageHint, 'en');
  const language = rawLang
    ? normalizeLanguageCodeSafe(rawLang, detectLanguage(transcript, fallbackLang))
    : detectLanguage(transcript, fallbackLang);

  return {
    ok: true,
    transcript,
    language,
    provider: 'sarvam',
    fallback: null,
  };
}

async function transcribeWithGeminiModel({ model, apiKey, base64, mimeType, languageHint }) {
  const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const prompt = [
    'Transcribe only words that are actually audible in this restaurant customer audio. Do not answer the customer, translate, complete a sentence, or invent speech from background noise.',
    'Supported customer languages: English (en), Hindi (hi), Kannada (kn), Tamil (ta), Telugu (te).',
    'Keep the original language, script and code-mixed words. Preserve dish names only if they were actually spoken; never insert an example dish.',
    'If speech is absent or unintelligible, return an empty transcript.',
    `Optional language hint: ${languageHint || 'auto'}.`,
    'Return ONLY strict JSON: {"transcript":"<spoken text>","language":"<en|hi|kn|ta|te>"}.',
  ].join(' ');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: cleanMime,
                data: base64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
  });

  if (!response.ok) {
    const err = new Error(`Gemini STT HTTP ${response.status} (${model})`);
    err.httpStatus = response.status;
    throw err;
  }

  const data = await response.json();
  const textPart = data?.candidates?.[0]?.content?.parts
    ?.filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();

  if (!textPart) {
    throw new Error(`Gemini STT returned empty response (${model})`);
  }

  const cleanedJson = textPart
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const parsed = JSON.parse(cleanedJson);
  const transcript = String(parsed?.transcript ?? '').trim();
  if (!transcript) {
    throw new Error(`Gemini STT returned empty transcript (${model})`);
  }

  const fallbackLang = normalizeLanguageCodeSafe(languageHint, 'en');
  const language = normalizeLanguageCodeSafe(
    parsed?.language,
    detectLanguage(transcript, fallbackLang)
  );

  return {
    ok: true,
    transcript,
    language,
    provider: 'gemini',
    fallback: null,
  };
}

async function transcribeWithGemini({ apiKey, base64, mimeType, languageHint }) {
  let lastErr = null;
  for (const model of GEMINI_STT_MODELS) {
    try {
      return await transcribeWithGeminiModel({
        model,
        apiKey,
        base64,
        mimeType,
        languageHint,
      });
    } catch (err) {
      lastErr = err;
      if (
        err?.httpStatus === 401 ||
        err?.httpStatus === 403 ||
        err?.name === 'TimeoutError' ||
        err?.name === 'AbortError'
      ) {
        throw err;
      }
    }
  }
  throw lastErr || new Error('Gemini STT failed across all models');
}

/**
 * Hybrid Speech-to-Text router: Sarvam -> Gemini -> clean { ok: false, fallback: 'web_speech' }.
 */
export async function transcribeAudio({ audioBase64, mimeType, languageHint } = {}) {
  const { base64, mimeType: parsedMime } = parseBase64Audio(audioBase64, mimeType);
  if (!base64) {
    return {
      ok: false,
      fallback: 'web_speech',
      reason: 'No audio data provided.',
    };
  }

  const sarvamKey = String(getApiKeys().sarvam).trim();
  const geminiKey = String(getApiKeys().gemini).trim();

  if (!sarvamKey && !geminiKey) {
    return {
      ok: false,
      fallback: 'web_speech',
      reason: 'No cloud STT API key configured.',
    };
  }

  let lastReason = 'Cloud STT unavailable.';

  if (sarvamKey) {
    try {
      const audioBuffer = Buffer.from(base64, 'base64');
      return await transcribeWithSarvam({
        apiKey: sarvamKey,
        audioBuffer,
        mimeType: parsedMime,
        languageHint,
      });
    } catch (err) {
      lastReason = redactSecrets(err?.message || 'Sarvam STT failed');
    }
  }

  if (geminiKey) {
    try {
      return await transcribeWithGemini({
        apiKey: geminiKey,
        base64,
        mimeType: parsedMime,
        languageHint,
      });
    } catch (err) {
      lastReason = redactSecrets(err?.message || 'Gemini STT failed');
    }
  }

  return {
    ok: false,
    fallback: 'web_speech',
    reason: lastReason,
  };
}

async function synthesizeWithSarvam({ apiKey, text, language }) {
  const langMeta = LANGUAGE_MAP[language] || LANGUAGE_MAP.en;
  const response = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-subscription-key': apiKey,
    },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      language_code: langMeta.sarvamCode,
      target_language_code: langMeta.sarvamCode,
      model: 'bulbul:v3',
      speaker: 'shubh',
      pace: 1.0,
      output_audio_codec: 'wav',
    }),
    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Sarvam TTS HTTP ${response.status}`);
  }

  const data = await response.json();
  const audioBase64 = data?.audios?.[0];
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    throw new Error('Sarvam TTS returned no audio');
  }

  return {
    ok: true,
    audioBase64,
    mimeType: 'audio/wav',
    language,
    provider: 'sarvam',
    fallback: null,
  };
}

async function synthesizeWithGemini({ apiKey, text, language }) {
  const languageName = { en: 'English', hi: 'Hindi', kn: 'Kannada', ta: 'Tamil', te: 'Telugu' }[language] || 'English';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: `Read the following ${languageName} text aloud exactly as written, using ${languageName} pronunciation. Do not answer, translate, summarize, or add any words.\n\n${text}` }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: 'Kore',
            },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Gemini TTS HTTP ${response.status}`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p) => p?.inlineData?.data);
  if (!audioPart) {
    throw new Error('Gemini TTS returned no inline audio data');
  }

  const rawMime = String(audioPart.inlineData.mimeType || 'audio/wav');
  const rawBase64 = String(audioPart.inlineData.data);

  if (/audio\/(?:l16|pcm)/i.test(rawMime)) {
    const rateMatch = rawMime.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const pcmBuffer = Buffer.from(rawBase64, 'base64');
    const wavBuffer = addWavHeaderToPcm(pcmBuffer, sampleRate);
    return {
      ok: true,
      audioBase64: wavBuffer.toString('base64'),
      mimeType: 'audio/wav',
      language,
      provider: 'gemini',
      fallback: null,
    };
  }

  return {
    ok: true,
    audioBase64: rawBase64,
    mimeType: rawMime.split(';')[0].trim() || 'audio/wav',
    language,
    provider: 'gemini',
    fallback: null,
  };
}

/**
 * Hybrid Text-to-Speech router: Sarvam -> Gemini -> clean { ok: false, fallback: 'web_speech' }.
 */
export async function synthesizeSpeech({ text, language = 'en' } = {}) {
  const cleanText = String(text ?? '').trim();
  if (!cleanText) {
    return {
      ok: false,
      fallback: 'web_speech',
      reason: 'No text provided for speech synthesis.',
    };
  }

  const lang = normalizeLanguageCodeSafe(language, 'en');
  const sarvamKey = String(getApiKeys().sarvam).trim();
  const geminiKey = String(getApiKeys().gemini).trim();

  if (!sarvamKey && !geminiKey) {
    return {
      ok: false,
      fallback: 'web_speech',
      reason: 'No cloud TTS API key configured.',
    };
  }

  let lastReason = 'Cloud TTS unavailable.';

  if (sarvamKey) {
    try {
      return await synthesizeWithSarvam({
        apiKey: sarvamKey,
        text: cleanText,
        language: lang,
      });
    } catch (err) {
      lastReason = redactSecrets(err?.message || 'Sarvam TTS failed');
    }
  }

  if (geminiKey) {
    try {
      return await synthesizeWithGemini({
        apiKey: geminiKey,
        text: cleanText,
        language: lang,
      });
    } catch (err) {
      lastReason = redactSecrets(err?.message || 'Gemini TTS failed');
    }
  }

  return {
    ok: false,
    fallback: 'web_speech',
    reason: lastReason,
  };
}
