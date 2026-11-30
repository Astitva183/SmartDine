import { synthesizeVoiceSpeech } from './api.js';
import { getBcp47ForLang } from './localize.js';

let activeAudio = null;
let speechToken = 0;
let userHasInteracted = false;

export function markUserInteraction() {
  userHasInteracted = true;
}

export function hasUserInteracted() {
  if (userHasInteracted) return true;
  if (typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive) {
    return true;
  }
  return false;
}

export function isCloudSttEnabled(capabilities) {
  if (!capabilities) return false;
  if (capabilities.cloudStt === false || capabilities.stt === false || capabilities.stt === 'web_speech') {
    return false;
  }
  const provider = String(capabilities.voiceProvider || '').toLowerCase();
  return Boolean(
    capabilities.cloudStt ||
      capabilities.cloudVoice ||
      capabilities.stt === true ||
      capabilities.stt === 'cloud' ||
      capabilities.stt === 'sarvam' ||
      capabilities.stt === 'gemini' ||
      capabilities.sarvam ||
      capabilities.gemini ||
      provider === 'sarvam' ||
      provider === 'gemini' ||
      provider === 'cloud' ||
      capabilities.keysConfigured?.sarvam ||
      capabilities.keysConfigured?.gemini
  );
}

export function isCloudTtsEnabled(capabilities) {
  if (!capabilities) return false;
  if (capabilities.cloudTts === false || capabilities.tts === false || capabilities.tts === 'web_speech') {
    return false;
  }
  const provider = String(capabilities.voiceProvider || '').toLowerCase();
  return Boolean(
    capabilities.cloudTts ||
      capabilities.cloudVoice ||
      capabilities.tts === true ||
      capabilities.tts === 'cloud' ||
      capabilities.tts === 'sarvam' ||
      capabilities.tts === 'gemini' ||
      capabilities.sarvam ||
      capabilities.gemini ||
      provider === 'sarvam' ||
      provider === 'gemini' ||
      provider === 'cloud' ||
      capabilities.keysConfigured?.sarvam ||
      capabilities.keysConfigured?.gemini
  );
}

export function supportsMediaRecorder() {
  return Boolean(
    typeof window !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof window.MediaRecorder !== 'undefined'
  );
}

export function supportsWebSpeechRecognition() {
  return Boolean(
    typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

export function supportsWebSpeechSynthesis() {
  return Boolean(typeof window !== 'undefined' && window.speechSynthesis);
}

function pickSupportedAudioMimeType() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (typeof window.MediaRecorder.isTypeSupported === 'function') {
      if (window.MediaRecorder.isTypeSupported(type)) return type;
    }
  }
  return '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export async function startAudioCaptureSession() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickSupportedAudioMimeType();
  const recorder = mimeType
    ? new window.MediaRecorder(stream, { mimeType })
    : new window.MediaRecorder(stream);

  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  let stopped = false;
  const releaseTracks = () => {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore track stop error
      }
    }
  };

  recorder.start(250);

  return {
    stop() {
      return new Promise((resolve, reject) => {
        if (stopped) {
          resolve({ audioBase64: '', mimeType: recorder.mimeType || 'audio/webm' });
          return;
        }
        stopped = true;
        recorder.onstop = async () => {
          try {
            const actualMime = recorder.mimeType || mimeType || 'audio/webm';
            const blob = new Blob(chunks, { type: actualMime });
            const audioBase64 = await blobToBase64(blob);
            releaseTracks();
            resolve({ audioBase64, mimeType: actualMime });
          } catch (err) {
            releaseTracks();
            reject(err);
          }
        };
        recorder.onerror = (event) => {
          releaseTracks();
          reject(event.error || new Error('Audio recording failed.'));
        };
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            releaseTracks();
            resolve({ audioBase64: '', mimeType: mimeType || 'audio/webm' });
          }
        } catch (err) {
          releaseTracks();
          reject(err);
        }
      });
    },
    cancel() {
      stopped = true;
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      releaseTracks();
    },
  };
}

export function startWebSpeechRecognition({ language = 'en', onInterim }) {
  const RecognitionCtor =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);

  if (!RecognitionCtor) {
    return {
      stop: () => {},
      abort: () => {},
      promise: Promise.reject(new Error('Browser speech recognition is unavailable.')),
    };
  }

  const recognition = new RecognitionCtor();
  recognition.lang = getBcp47ForLang(language);
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';
  let latestTranscript = '';
  let settled = false;

  const promise = new Promise((resolve, reject) => {
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalTranscript += `${piece} `;
        } else {
          interim += piece;
        }
      }
      latestTranscript = (finalTranscript || interim).trim();
      if (latestTranscript) {
        onInterim?.(latestTranscript);
      }
    };

    recognition.onerror = (event) => {
      if (settled) return;
      settled = true;
      reject(new Error(event.error || 'Speech recognition error'));
    };

    recognition.onend = () => {
      if (settled) return;
      settled = true;
      resolve({ transcript: (finalTranscript || latestTranscript).trim() });
    };
  });

  recognition.start();

  return {
    stop() {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
    abort() {
      settled = true;
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    },
    promise,
  };
}

export function stopSpeaking() {
  speechToken += 1;
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (supportsWebSpeechSynthesis()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function pauseSpeaking() {
  if (activeAudio && !activeAudio.paused) {
    activeAudio.pause();
    return true;
  }
  if (supportsWebSpeechSynthesis() && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
    window.speechSynthesis.pause();
    return true;
  }
  return false;
}

export async function resumeSpeaking() {
  if (activeAudio && activeAudio.paused) {
    try { await activeAudio.play(); return true; } catch { return false; }
  }
  if (supportsWebSpeechSynthesis() && window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    return true;
  }
  return false;
}

function selectVoiceForLanguage(bcp47) {
  if (!supportsWebSpeechSynthesis()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const targetLower = bcp47.toLowerCase();
  const prefix = targetLower.split('-')[0];

  return (
    voices.find((v) => v.lang.toLowerCase() === targetLower) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-`)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
}

function speakWithWebSpeech({ text, language, token, isAutoWelcome, onStart, onEnd }) {
  return new Promise((resolve) => {
    if (!supportsWebSpeechSynthesis() || !text) {
      onEnd?.();
      resolve({ ok: false, mode: 'none' });
      return;
    }

    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }

    const bcp47 = getBcp47ForLang(language);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = bcp47;
    utterance.rate = 0.98;
    utterance.pitch = 1;

    const matchedVoice = selectVoiceForLanguage(bcp47);
    const availableVoices = window.speechSynthesis.getVoices() || [];
    if (!matchedVoice && availableVoices.length > 0 && language !== 'en') {
      onEnd?.();
      resolve({ ok: false, mode: 'web_speech', missingVoice: true });
      return;
    }
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    let started = false;
    let finished = false;
    let blockTimer = null;

    const cleanup = () => {
      if (blockTimer) {
        clearTimeout(blockTimer);
        blockTimer = null;
      }
    };

    utterance.onstart = () => {
      if (token !== speechToken || finished) return;
      started = true;
      cleanup();
      onStart?.('web_speech');
    };

    utterance.onend = () => {
      if (finished) return;
      finished = true;
      cleanup();
      onEnd?.();
      resolve({ ok: true, mode: 'web_speech' });
    };

    utterance.onerror = (event) => {
      if (finished) return;
      finished = true;
      cleanup();
      onEnd?.();
      const errName = String(event?.error || '').toLowerCase();
      const blocked = errName === 'not-allowed' || (isAutoWelcome && !started && !hasUserInteracted());
      resolve({ ok: false, blocked, mode: 'web_speech' });
    };

    if (isAutoWelcome && !hasUserInteracted()) {
      blockTimer = setTimeout(() => {
        if (!started && !finished && !window.speechSynthesis.speaking) {
          finished = true;
          try {
            window.speechSynthesis.cancel();
          } catch {
            // ignore
          }
          onEnd?.();
          resolve({ ok: false, blocked: true, mode: 'web_speech' });
        }
      }, 650);
    }

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      finished = true;
      cleanup();
      onEnd?.();
      resolve({ ok: false, blocked: isAutoWelcome, mode: 'web_speech' });
    }
  });
}

export async function speakAssistantText({
  text,
  language = 'en',
  capabilities = null,
  isAutoWelcome = false,
  onStart,
  onEnd,
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return { ok: false, mode: 'none' };
  }

  stopSpeaking();
  const token = speechToken;

  if (isCloudTtsEnabled(capabilities)) {
    try {
      const tts = await synthesizeVoiceSpeech({ text: cleanText, language });
      if (token !== speechToken) {
        return { ok: false, cancelled: true };
      }

      const audioBase64 = tts?.audioBase64 || tts?.audioContent || tts?.audio;
      if (tts?.ok && audioBase64) {
        const mime = tts.mimeType || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${audioBase64}`);
        activeAudio = audio;

        const playResult = await new Promise((resolve) => {
          audio.onended = () => {
            if (activeAudio === audio) activeAudio = null;
            onEnd?.();
            resolve({ ok: true, mode: tts.provider || 'cloud' });
          };
          audio.onerror = () => {
            if (activeAudio === audio) activeAudio = null;
            resolve({ ok: false, fallbackNeeded: true });
          };

          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => {
                if (token === speechToken) {
                  onStart?.(tts.provider || 'cloud');
                }
              })
              .catch((err) => {
                if (activeAudio === audio) activeAudio = null;
                const blocked = err?.name === 'NotAllowedError' || isAutoWelcome;
                resolve({ ok: false, blocked, fallbackNeeded: !blocked });
              });
          } else {
            onStart?.(tts.provider || 'cloud');
          }
        });

        if (playResult.ok || playResult.blocked) {
          if (playResult.blocked) onEnd?.();
          return playResult;
        }
      }
    } catch {
      // Fall back smoothly to Web Speech API
    }
  }

  if (token !== speechToken) {
    return { ok: false, cancelled: true };
  }

  return speakWithWebSpeech({
    text: cleanText,
    language,
    token,
    isAutoWelcome,
    onStart,
    onEnd,
  });
}
