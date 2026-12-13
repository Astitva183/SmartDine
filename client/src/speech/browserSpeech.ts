import type {
  SpeechError,
  SpeechInputProvider,
  SpeechTranscriptResult,
  SttLanguageHint,
} from './types';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

/**
 * Fallback SpeechInputProvider using the browser's Web Speech API.
 * Language hint defaults to en-IN when "unknown" (auto code-mix) is selected.
 */
export class BrowserSpeechProvider implements SpeechInputProvider {
  readonly id = 'browser' as const;

  private transcriptListeners = new Set<(res: SpeechTranscriptResult) => void>();
  private errorListeners = new Set<(err: SpeechError) => void>();
  private recognition: BrowserSpeechRecognitionInstance | null = null;
  private capturedText = '';
  private hasErrored = false;
  private cancelled = false;
  private stopFallbackTimerId: ReturnType<typeof setTimeout> | null = null;

  private clearStopFallbackTimer() {
    if (this.stopFallbackTimerId !== null) {
      globalThis.clearTimeout(this.stopFallbackTimerId);
      this.stopFallbackTimerId = null;
    }
  }

  isSupported(): boolean {
    return getSpeechRecognitionCtor() !== null;
  }

  onTranscript(callback: (result: SpeechTranscriptResult) => void): () => void {
    this.transcriptListeners.add(callback);
    return () => this.transcriptListeners.delete(callback);
  }

  onError(callback: (error: SpeechError) => void): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }

  private emitTranscript(res: SpeechTranscriptResult) {
    this.transcriptListeners.forEach((cb) => cb(res));
  }

  private emitError(err: SpeechError) {
    this.errorListeners.forEach((cb) => cb(err));
  }

  async startListening(languageHint: SttLanguageHint): Promise<void> {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.emitError({
        code: 'BROWSER_STT_UNSUPPORTED',
        message: 'Browser speech recognition is unavailable here. Use Type instead.',
        canFallbackToBrowser: false,
      });
      return;
    }

    this.cancelListening();
    this.capturedText = '';
    this.hasErrored = false;
    this.cancelled = false;

    const recognition = new Ctor();
    recognition.lang = languageHint === 'unknown' ? 'en-IN' : languageHint;
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (this.cancelled) return;
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result?.[0]?.transcript) {
          parts.push(result[0].transcript);
        }
      }
      this.capturedText = parts.join(' ').trim();
    };

    recognition.onerror = (event) => {
      if (this.cancelled) return;
      this.clearStopFallbackTimer();
      this.hasErrored = true;
      const errCode = event.error || 'unknown';
      const message =
        errCode === 'not-allowed' || errCode === 'service-not-allowed'
          ? 'Microphone permission denied in browser. Allow mic access in address bar or use Type instead.'
          : errCode === 'audio-capture'
          ? 'No microphone audio detected. Check your OS input device or use Type instead.'
          : errCode === 'no-speech'
          ? 'No speech heard. Try again or use Type instead.'
          : errCode === 'network'
          ? 'Browser speech recognition network error.'
          : `Browser speech error (${errCode}).`;
      this.emitError({
        code: `BROWSER_${errCode.toUpperCase()}`,
        message,
        canFallbackToBrowser: false,
        originalErrorName: errCode,
        diagnostic: `SpeechRecognition.onerror=${errCode} · lang=${recognition.lang}`,
      });
    };

    recognition.onend = () => {
      this.clearStopFallbackTimer();
      if (this.cancelled || this.recognition !== recognition) return;
      const finalText = this.capturedText.trim();
      this.recognition = null;
      if (finalText) {
        this.emitTranscript({
          transcript: finalText,
          provider: 'browser',
          languageCode: recognition.lang,
        });
      } else if (!this.hasErrored) {
        this.emitError({
          code: 'EMPTY_TRANSCRIPT',
          message: 'No speech detected. Try again or use Type instead.',
          canFallbackToBrowser: false,
        });
      }
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch (err) {
      this.recognition = null;
      const errName = err instanceof Error ? err.name : 'SpeechStartError';
      this.emitError({
        code: 'BROWSER_START_ERROR',
        message: 'Could not start browser speech recognition. Please retry or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: errName,
        diagnostic: `error=${errName} · detail="${err instanceof Error ? err.message : String(err)}"`,
      });
    }
  }

  stopListening(): void {
    const active = this.recognition;
    if (!active) return;
    this.cancelled = false;
    this.clearStopFallbackTimer();
    this.stopFallbackTimerId = globalThis.setTimeout(() => {
      this.stopFallbackTimerId = null;
      if (this.cancelled || this.recognition !== active) return;
      this.recognition = null;
      const finalText = this.capturedText.trim();
      if (finalText) {
        this.emitTranscript({
          transcript: finalText,
          provider: 'browser',
          languageCode: active.lang,
        });
      } else if (!this.hasErrored) {
        this.emitError({
          code: 'EMPTY_TRANSCRIPT',
          message: 'No speech detected. Try again or use Type instead.',
          canFallbackToBrowser: false,
        });
      }
    }, 2_000);
    try {
      active.stop();
    } catch {
      this.clearStopFallbackTimer();
      this.recognition = null;
      if (!this.hasErrored) {
        this.emitError({
          code: 'EMPTY_TRANSCRIPT',
          message: 'No speech detected. Try again or use Type instead.',
          canFallbackToBrowser: false,
        });
      }
    }
  }

  cancelListening(): void {
    this.cancelled = true;
    this.clearStopFallbackTimer();
    const active = this.recognition;
    if (active) {
      this.recognition = null;
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      try {
        active.abort();
      } catch {
        // Ignore
      }
    }
  }

  destroy(): void {
    this.cancelListening();
    this.transcriptListeners.clear();
    this.errorListeners.clear();
  }
}
