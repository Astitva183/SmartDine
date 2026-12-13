import type {
  SpeechError,
  SpeechInputProvider,
  SpeechTranscriptResult,
  SttLanguageHint,
} from './types';

/**
 * Wispr Flow / Alternative External STT Provider Stub (SMARTDINE_SPEC.md §7)
 *
 * To enable Wispr Flow (or OpenAI Whisper / Deepgram) as an alternative STT provider:
 * 1. Set STT_PROVIDER=wispr and STT_API_KEY=<your-key> in the root .env (never in client code).
 * 2. Add a backend proxy branch in server/src/routes/stt.ts that forwards the audio upload
 *    to the Wispr Flow REST/streaming endpoint using process.env.STT_API_KEY.
 * 3. Implement startListening / stopListening below to record audio via MediaRecorder and
 *    POST it to /api/stt?provider=wispr (or use Wispr's client token exchanged via Express).
 */
export class WisprStubProvider implements SpeechInputProvider {
  readonly id = 'browser' as const;
  private errorListeners = new Set<(err: SpeechError) => void>();

  isSupported(): boolean {
    return false;
  }

  async startListening(_languageHint: SttLanguageHint): Promise<void> {
    this.errorListeners.forEach((cb) =>
      cb({
        code: 'WISPR_NOT_CONFIGURED',
        message: 'Wispr Flow stub is not configured yet. Using Sarvam Saaras v4 or Browser STT.',
        canFallbackToBrowser: true,
      })
    );
  }

  stopListening(): void {}

  cancelListening(): void {}

  onTranscript(_callback: (result: SpeechTranscriptResult) => void): () => void {
    return () => {};
  }

  onError(callback: (error: SpeechError) => void): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }
}
