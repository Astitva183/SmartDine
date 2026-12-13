export type SttLanguageHint = 'unknown' | 'en-IN' | 'hi-IN' | 'kn-IN';

export type SttProviderId = 'sarvam' | 'browser';

export interface SpeechError {
  message: string;
  code: string;
  canFallbackToBrowser: boolean;
  originalErrorName?: string;
  diagnostic?: string;
}

export interface SpeechTranscriptResult {
  transcript: string;
  provider: SttProviderId;
  model?: string;
  languageCode?: string | null;
}

/**
 * Small Speech Input abstraction matching SMARTDINE_SPEC.md §7.
 * Allows swapping Sarvam Saaras v4, Browser Web Speech API, or Wispr Flow without touching UI components.
 */
export interface SpeechInputProvider {
  readonly id: SttProviderId;
  isSupported(): boolean;
  startListening(languageHint: SttLanguageHint): Promise<void>;
  stopListening(): void;
  cancelListening?(): void;
  onTranscript(callback: (result: SpeechTranscriptResult) => void): () => void;
  onError(callback: (error: SpeechError) => void): () => void;
  onProcessingChange?(callback: (isProcessing: boolean) => void): () => void;
  onElapsedSeconds?(callback: (seconds: number) => void): () => void;
  onAudioLevels?(callback: (levels: number[]) => void): () => void;
  destroy?(): void;
}
