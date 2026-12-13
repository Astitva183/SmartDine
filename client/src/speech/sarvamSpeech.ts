import type {
  SpeechError,
  SpeechInputProvider,
  SpeechTranscriptResult,
  SttLanguageHint,
} from './types';

export const SARVAM_CLIENT_MAX_SECONDS = 29; // Safely within Sarvam REST API's 30s limit

function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser quirks in isTypeSupported
    }
  }
  return '';
}

async function getAudioInputCount(): Promise<number | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return null;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput').length;
  } catch {
    return null;
  }
}

function mapGetUserMediaError(
  err: unknown,
  context: { isSecureContext: boolean; audioInputCount: number | null }
): SpeechError {
  const errName =
    err && typeof err === 'object' && 'name' in err && typeof err.name === 'string'
      ? err.name
      : err instanceof Error
      ? err.name
      : 'UnknownError';
  const errMsg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : String(err ?? '');

  const diagParts = [
    `error=${errName}`,
    errMsg ? `detail="${errMsg}"` : null,
    `secureContext=${context.isSecureContext}`,
    context.audioInputCount !== null ? `audioInputs=${context.audioInputCount}` : null,
  ].filter(Boolean);
  const diagnostic = diagParts.join(' · ');

  switch (errName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return {
        code: 'MIC_PERMISSION_DENIED',
        message:
          'Microphone access was blocked. Click the lock/mic icon in your browser address bar to allow microphone permission, or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: errName,
        diagnostic,
      };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        code: 'MIC_NOT_FOUND',
        message:
          'No microphone device was found. Connect a microphone (or check OS sound input settings) or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: errName,
        diagnostic,
      };
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        code: 'MIC_NOT_READABLE',
        message:
          'Microphone is busy or blocked by another app or OS privacy setting. Close other apps using the mic and try again.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic,
      };
    case 'SecurityError':
      return {
        code: 'MIC_SECURITY_ERROR',
        message:
          'Microphone access requires HTTPS or http://localhost. Open the app over localhost or HTTPS, or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: errName,
        diagnostic,
      };
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return {
        code: 'MIC_OVERCONSTRAINED',
        message:
          'Your microphone did not support the requested audio settings. Try again or use Type instead.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic,
      };
    case 'AbortError':
      return {
        code: 'MIC_ABORTED',
        message: 'Microphone initialization was interrupted. Please tap the mic to try again.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic,
      };
    default:
      return {
        code: 'MIC_ACCESS_ERROR',
        message:
          'Could not access microphone. Check browser mic permissions and OS input device, or use Type instead.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic,
      };
  }
}

export class SarvamSpeechProvider implements SpeechInputProvider {
  readonly id = 'sarvam' as const;

  private transcriptListeners = new Set<(res: SpeechTranscriptResult) => void>();
  private errorListeners = new Set<(err: SpeechError) => void>();
  private processingListeners = new Set<(processing: boolean) => void>();
  private elapsedListeners = new Set<(seconds: number) => void>();
  private levelListeners = new Set<(levels: number[]) => void>();

  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelTimerId: number | null = null;
  private chunks: BlobPart[] = [];
  private startedAtMs = 0;
  private currentLanguage: SttLanguageHint = 'unknown';
  private tickIntervalId: number | null = null;
  private autoStopTimerId: number | null = null;
  private isStopping = false;
  private isStarting = false;
  private startCancelled = false;
  private uploadController: AbortController | null = null;

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  onTranscript(callback: (result: SpeechTranscriptResult) => void): () => void {
    this.transcriptListeners.add(callback);
    return () => this.transcriptListeners.delete(callback);
  }

  onError(callback: (error: SpeechError) => void): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }

  onProcessingChange(callback: (isProcessing: boolean) => void): () => void {
    this.processingListeners.add(callback);
    return () => this.processingListeners.delete(callback);
  }

  onElapsedSeconds(callback: (seconds: number) => void): () => void {
    this.elapsedListeners.add(callback);
    return () => this.elapsedListeners.delete(callback);
  }

  onAudioLevels(callback: (levels: number[]) => void): () => void {
    this.levelListeners.add(callback);
    return () => this.levelListeners.delete(callback);
  }

  private emitAudioLevels(levels: number[]) {
    this.levelListeners.forEach((cb) => cb(levels));
  }

  private emitTranscript(res: SpeechTranscriptResult) {
    this.transcriptListeners.forEach((cb) => cb(res));
  }

  private emitError(err: SpeechError) {
    this.errorListeners.forEach((cb) => cb(err));
  }

  private emitProcessing(flag: boolean) {
    this.processingListeners.forEach((cb) => cb(flag));
  }

  private emitElapsed(seconds: number) {
    this.elapsedListeners.forEach((cb) => cb(seconds));
  }

  private cleanupStreamAndTimers() {
    this.isStopping = false;
    if (this.tickIntervalId !== null) {
      window.clearInterval(this.tickIntervalId);
      this.tickIntervalId = null;
    }
    if (this.autoStopTimerId !== null) {
      window.clearTimeout(this.autoStopTimerId);
      this.autoStopTimerId = null;
    }
    if (this.levelTimerId !== null) {
      window.clearInterval(this.levelTimerId);
      this.levelTimerId = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.emitAudioLevels([]);
    if (this.mediaRecorder) {
      this.mediaRecorder.ondataavailable = null;
      this.mediaRecorder.onerror = null;
      this.mediaRecorder.onstop = null;
      this.mediaRecorder = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.mediaStream = null;
    }
  }

  private startAudioLevelMeter(stream: MediaStream) {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.68;
      source.connect(analyser);

      this.audioContext = ctx;
      this.analyser = analyser;

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const bandCount = 9;
      this.levelTimerId = window.setInterval(() => {
        if (!this.analyser || ctx.state === 'suspended') return;
        this.analyser.getByteFrequencyData(bins);
        const levels: number[] = [];
        const usableBins = Math.min(bins.length, 27);
        const stride = Math.max(1, Math.floor(usableBins / bandCount));
        for (let b = 0; b < bandCount; b += 1) {
          let sum = 0;
          const start = b * stride;
          for (let k = 0; k < stride; k += 1) {
            sum += bins[start + k] ?? 0;
          }
          const avg = sum / stride / 255;
          levels.push(Math.max(0.18, Math.min(1, avg * 1.45)));
        }
        this.emitAudioLevels(levels);
      }, 45);
    } catch {
      // AudioContext analysis unavailable; recorder still captures audio cleanly
    }
  }

  async startListening(languageHint: SttLanguageHint): Promise<void> {
    const isSecureContext = typeof window !== 'undefined' ? window.isSecureContext : true;
    if (!isSecureContext) {
      this.emitError({
        code: 'MIC_SECURITY_ERROR',
        message:
          'Microphone access requires a secure context (HTTPS or http://localhost). Open via localhost/HTTPS or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: 'SecurityError',
        diagnostic: `secureContext=false · origin=${
          typeof window !== 'undefined' ? window.location.origin : 'unknown'
        }`,
      });
      return;
    }

    if (!this.isSupported()) {
      this.emitError({
        code: 'MIC_UNSUPPORTED',
        message:
          'Audio recording (MediaDevices / MediaRecorder) is not supported in this browser.',
        canFallbackToBrowser: true,
        originalErrorName: 'NotSupportedError',
        diagnostic: `mediaDevices=${Boolean(
          typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
        )} · MediaRecorder=${typeof MediaRecorder !== 'undefined'}`,
      });
      return;
    }

    if (this.isStarting || (this.mediaRecorder && this.mediaRecorder.state === 'recording')) {
      return;
    }

    this.currentLanguage = languageHint;
    this.chunks = [];
    this.isStopping = false;
    this.isStarting = true;
    this.startCancelled = false;

    const audioInputCount = await getAudioInputCount();
    if (this.startCancelled) {
      this.isStarting = false;
      return;
    }
    if (audioInputCount === 0) {
      this.isStarting = false;
      this.emitError({
        code: 'MIC_NOT_FOUND',
        message:
          'No microphone input device detected. Connect a microphone or check OS audio settings, or use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: 'NotFoundError',
        diagnostic: `error=NotFoundError · secureContext=${isSecureContext} · audioInputs=0`,
      });
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (firstErr) {
      const firstErrName =
        firstErr && typeof firstErr === 'object' && 'name' in firstErr
          ? String(firstErr.name)
          : '';
      // Fallback to unconstrained { audio: true } when specific audio processing constraints fail
      if (firstErrName === 'OverconstrainedError' || firstErrName === 'ConstraintNotSatisfiedError') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (fallbackErr) {
          this.isStarting = false;
          if (!this.startCancelled) {
            this.emitError(
              mapGetUserMediaError(fallbackErr, { isSecureContext, audioInputCount })
            );
          }
          return;
        }
      } else {
        this.isStarting = false;
        if (!this.startCancelled) {
          this.emitError(mapGetUserMediaError(firstErr, { isSecureContext, audioInputCount }));
        }
        return;
      }
    }

    if (this.startCancelled) {
      for (const track of stream.getTracks()) track.stop();
      this.isStarting = false;
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      for (const track of stream.getTracks()) track.stop();
      this.isStarting = false;
      this.emitError({
        code: 'MIC_NOT_FOUND',
        message: 'Audio stream contained no active microphone track. Use Type instead.',
        canFallbackToBrowser: false,
        originalErrorName: 'NotFoundError',
        diagnostic: `secureContext=${isSecureContext} · audioTracks=0`,
      });
      return;
    }

    this.mediaStream = stream;
    const mimeType = pickSupportedAudioMimeType();

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch (recErr) {
      this.isStarting = false;
      this.cleanupStreamAndTimers();
      const errName = recErr instanceof Error ? recErr.name : 'MediaRecorderError';
      const errMsg = recErr instanceof Error ? recErr.message : String(recErr);
      this.emitError({
        code: 'RECORDER_INIT_ERROR',
        message: 'Could not initialize audio recorder for this browser. Try Browser STT or Type instead.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic: `error=${errName} · mime="${mimeType || 'default'}" · detail="${errMsg}"`,
      });
      return;
    }

    // Handle external hardware disconnect / revoked permission mid-recording
    audioTracks[0].onended = () => {
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording' && !this.isStopping) {
        this.cleanupStreamAndTimers();
        this.emitError({
          code: 'MIC_TRACK_ENDED',
          message: 'Microphone disconnected while recording. Please try again.',
          canFallbackToBrowser: true,
          originalErrorName: 'AbortError',
          diagnostic: 'audioTrack.onended fired unexpectedly during recording',
        });
      }
    };

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.onerror = (event) => {
      const recErr = (event as unknown as { error?: DOMException }).error;
      this.cleanupStreamAndTimers();
      this.emitError({
        code: 'RECORDER_ERROR',
        message: 'Audio recording failed. Please try again or use Browser STT.',
        canFallbackToBrowser: true,
        originalErrorName: recErr?.name || 'RecordingError',
        diagnostic: recErr ? `${recErr.name}: ${recErr.message}` : 'MediaRecorder.onerror',
      });
    };

    recorder.onstop = () => {
      if (this.mediaRecorder !== recorder) return;
      const elapsedMs = Math.max(0, monotonicNow() - this.startedAtMs);
      const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type: recordedMime });
      this.cleanupStreamAndTimers();
      void this.uploadAudio(blob, recordedMime, elapsedMs);
    };

    this.mediaRecorder = recorder;
    this.startedAtMs = monotonicNow();
    this.isStarting = false;
    this.emitElapsed(0);

    try {
      recorder.start(250);
    } catch (startErr) {
      this.cleanupStreamAndTimers();
      const errName = startErr instanceof Error ? startErr.name : 'RecorderStartError';
      this.emitError({
        code: 'RECORDER_START_ERROR',
        message: 'Failed to start microphone recording. Please retry or use Browser STT.',
        canFallbackToBrowser: true,
        originalErrorName: errName,
        diagnostic: `error=${errName} · detail="${startErr instanceof Error ? startErr.message : String(startErr)}"`,
      });
      return;
    }

    this.tickIntervalId = window.setInterval(() => {
      const sec = Math.min(
        SARVAM_CLIENT_MAX_SECONDS,
        Math.floor(Math.max(0, monotonicNow() - this.startedAtMs) / 1000)
      );
      this.emitElapsed(sec);
    }, 250);

    this.startAudioLevelMeter(stream);

    this.autoStopTimerId = window.setTimeout(() => {
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
        this.stopListening();
      }
    }, SARVAM_CLIENT_MAX_SECONDS * 1000);
  }

  stopListening(): void {
    if (this.isStarting) {
      this.startCancelled = true;
      return;
    }
    if (!this.mediaRecorder || this.isStopping) return;
    if (this.mediaRecorder.state === 'recording') {
      this.isStopping = true;
      try {
        this.mediaRecorder.stop();
      } catch (err) {
        this.cleanupStreamAndTimers();
        this.emitError({
          code: 'RECORDER_STOP_ERROR',
          message: 'Could not stop audio recording cleanly. Please try again.',
          canFallbackToBrowser: true,
          originalErrorName: err instanceof Error ? err.name : 'InvalidStateError',
        });
      }
    } else {
      this.cleanupStreamAndTimers();
    }
  }

  private async uploadAudio(blob: Blob, mimeType: string, elapsedMs: number): Promise<void> {
    if (elapsedMs < 350 || blob.size < 200) {
      this.emitError({
        code: 'RECORDING_TOO_SHORT',
        message: 'Recording was too short. Tap mic, speak clearly, then tap again to stop.',
        canFallbackToBrowser: false,
      });
      return;
    }

    this.emitProcessing(true);
    let timedOut = false;

    try {
      const ext = mimeType.includes('mp4')
        ? 'm4a'
        : mimeType.includes('ogg')
        ? 'ogg'
        : mimeType.includes('wav')
        ? 'wav'
        : 'webm';
      const formData = new FormData();
      formData.append('audio', blob, `waiter-order.${ext}`);
      formData.append('language_code', this.currentLanguage);

      const controller = new AbortController();
      this.uploadController = controller;
      const timeout = globalThis.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 30_000);

      let rawText = '';
      let response: Response;
      try {
        response = await fetch('/api/stt', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
        rawText = await response.text();
      } finally {
        globalThis.clearTimeout(timeout);
        if (this.uploadController === controller) {
          this.uploadController = null;
        }
      }
      let payload: {
        transcript?: string;
        model?: string;
        languageCode?: string | null;
        error?: string;
        code?: string;
      } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        payload = {};
      }

      if (!response.ok) {
        this.emitError({
          code: payload.code || `HTTP_${response.status}`,
          message: payload.error || `Speech transcription failed (HTTP ${response.status}).`,
          canFallbackToBrowser: true,
          diagnostic: `HTTP ${response.status} (${payload.code || 'STT_ERROR'})`,
        });
        return;
      }

      const transcript = (payload.transcript || '').trim();
      if (!transcript) {
        this.emitError({
          code: 'EMPTY_TRANSCRIPT',
          message: 'No speech detected in recording. Please try again or type instead.',
          canFallbackToBrowser: false,
        });
        return;
      }

      this.emitTranscript({
        transcript,
        provider: 'sarvam',
        model: payload.model,
        languageCode: payload.languageCode,
      });
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort && !timedOut) {
        return;
      }
      const isTimeout = isAbort && timedOut;
      this.emitError({
        code: isTimeout ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR',
        message: isTimeout
          ? 'Transcription request timed out. Check connection or use Browser STT.'
          : 'Network error reaching /api/stt. Check server connection or use Browser STT.',
        canFallbackToBrowser: true,
        originalErrorName: err instanceof Error ? err.name : 'NetworkError',
        diagnostic: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.emitProcessing(false);
    }
  }

  cancelListening(): void {
    this.startCancelled = true;
    this.isStarting = false;
    this.isStopping = false;
    if (this.uploadController) {
      this.uploadController.abort();
      this.uploadController = null;
    }
    if (this.mediaRecorder) {
      this.mediaRecorder.ondataavailable = null;
      this.mediaRecorder.onerror = null;
      this.mediaRecorder.onstop = null;
      if (this.mediaRecorder.state === 'recording') {
        try {
          this.mediaRecorder.stop();
        } catch {
          // Ignore
        }
      }
    }
    this.cleanupStreamAndTimers();
  }

  destroy(): void {
    this.cancelListening();
    this.transcriptListeners.clear();
    this.errorListeners.clear();
    this.processingListeners.clear();
    this.elapsedListeners.clear();
    this.levelListeners.clear();
  }
}
