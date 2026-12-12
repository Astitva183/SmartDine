import { Check, Languages, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { SttLanguageHint, SttProviderId } from '../../speech/types';

interface TranscriptStripProps {
  /** Committed transcript from the last parsed turn */
  lastParsedTranscript: string;
  /** Newly transcribed text awaiting waiter review/correction before parsing */
  pendingTranscript: string | null;
  pendingProvider: SttProviderId | null;
  onChangePendingTranscript: (value: string) => void;
  onConfirmParsePending: () => void;
  onDiscardPending: () => void;
  isListening: boolean;
  isTranscribing: boolean;
  sttProvider: SttProviderId;
  onToggleSttProvider: () => void;
  browserSttSupported: boolean;
  languageHint: SttLanguageHint;
  onCycleLanguageHint: () => void;
  /** How long the last order took to read, shown next to what was heard */
  processedSeconds?: number | null;
}

/** Language hints shown in their own script so a waiter recognises them at a glance. */
const LANGUAGE: Record<SttLanguageHint, { label: string; name: string; lang?: string }> = {
  unknown: { label: 'Mixed', name: 'Mixed languages (auto-detect)' },
  'en-IN': { label: 'English', name: 'English' },
  'hi-IN': { label: 'हिंदी', name: 'Hindi', lang: 'hi' },
  'kn-IN': { label: 'ಕನ್ನಡ', name: 'Kannada', lang: 'kn' },
};

export function TranscriptStrip({
  lastParsedTranscript,
  pendingTranscript,
  pendingProvider,
  onChangePendingTranscript,
  onConfirmParsePending,
  onDiscardPending,
  isListening,
  isTranscribing,
  sttProvider,
  onToggleSttProvider,
  browserSttSupported,
  languageHint,
  onCycleLanguageHint,
  processedSeconds = null,
}: TranscriptStripProps) {
  const hasPendingReview = pendingTranscript !== null;
  const lang = LANGUAGE[languageHint];

  const status = isListening
    ? 'Listening…'
    : isTranscribing
      ? 'Writing it down…'
      : hasPendingReview
        ? 'Check the words, then read the order'
        : lastParsedTranscript
          ? processedSeconds !== null
            ? `Read in ${processedSeconds.toFixed(1)}s`
            : 'Last heard'
          : 'Speak in Kannada, Hindi, English, or a mix';

  return (
    <section aria-label="Transcript" className="px-1">
      <div className="flex items-center justify-between gap-2">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={status}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SD_MOTION.micro}
            className="min-w-0 truncate text-ink-3"
          >
            {status}
          </motion.p>
        </AnimatePresence>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onCycleLanguageHint}
            aria-label={`Change speech language (currently ${lang.name})`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 font-medium text-ink hover:bg-steel-2"
          >
            <Languages className="h-4 w-4 text-ink-3" aria-hidden="true" />
            <span lang={lang.lang} className={lang.lang === 'kn' ? 'font-kannada' : undefined}>
              {lang.label}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleSttProvider}
            disabled={!browserSttSupported && sttProvider === 'sarvam'}
            title={
              browserSttSupported
                ? 'Switch between Sarvam speech recognition and the browser’s built-in speech'
                : 'Browser speech is not available here, using Sarvam'
            }
            className="inline-flex min-h-9 items-center rounded-lg px-2.5 font-medium text-ink-2 hover:bg-steel-2 disabled:opacity-60"
          >
            {sttProvider === 'sarvam' ? 'Sarvam' : 'Browser'}
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {hasPendingReview ? (
          <motion.div
            key="review"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SD_MOTION.dialog}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-[20px] bg-paper p-3 ring-2 ring-turmeric">
              <textarea
                rows={2}
                value={pendingTranscript}
                onChange={(e) => onChangePendingTranscript(e.target.value)}
                aria-label="Review and edit transcribed order"
                className="w-full resize-none bg-transparent px-1 text-[1.2rem] leading-snug text-ink focus:outline-none"
              />
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pendingTranscript.trim()}
                  onClick={onConfirmParsePending}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-[14px] bg-ink font-semibold text-steel hover:bg-leaf-deep disabled:opacity-40"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Read order
                </button>
                <button
                  type="button"
                  onClick={onDiscardPending}
                  aria-label="Discard transcript"
                  className="inline-flex min-h-12 items-center gap-2 rounded-[14px] px-4 font-medium text-ink-2 hover:bg-steel"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Discard
                </button>
              </div>
              {pendingProvider && (
                <p className="mt-2 px-1 text-sm text-ink-3">
                  Heard by {pendingProvider === 'sarvam' ? 'Sarvam' : 'browser speech'}
                </p>
              )}
            </div>
          </motion.div>
        ) : lastParsedTranscript ? (
          <motion.blockquote
            key={lastParsedTranscript}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SD_MOTION.card}
            className="mt-1 border-l-2 border-turmeric pl-3 text-[1.15rem] leading-snug text-ink"
          >
            {lastParsedTranscript}
          </motion.blockquote>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
