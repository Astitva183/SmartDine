import { Check, Languages, MessageSquareQuote, RotateCcw } from 'lucide-react';
import type { SttLanguageHint, SttProviderId } from '../../speech/types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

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
}

const LANGUAGE_LABEL: Record<SttLanguageHint, string> = {
  unknown: 'Code-Mix (Auto)',
  'en-IN': 'English (IN)',
  'hi-IN': 'Hindi (IN)',
  'kn-IN': 'Kannada (IN)',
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
}: TranscriptStripProps) {
  const hasPendingReview = pendingTranscript !== null;

  return (
    <Card
      surface="light"
      className={`px-4 py-3.5 ${hasPendingReview ? 'border-2 border-[#D97745]' : ''}`}
    >
      {/* Header row: Title + Language Hint + Provider Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5E5A50]">
          <MessageSquareQuote className="h-3.5 w-3.5 text-[#D97745]" aria-hidden="true" />
          <span>
            {isListening
              ? 'Recording audio…'
              : isTranscribing
              ? 'Transcribing with Saaras v4…'
              : hasPendingReview
              ? 'Review & Edit Transcript'
              : 'Waiter Transcript'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCycleLanguageHint}
            aria-label={`Change speech language hint (currently ${LANGUAGE_LABEL[languageHint]})`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#E2DACD] bg-[#F5F0E7] px-2 text-[11px] font-bold text-[#24231F] hover:bg-[#EDE5D8]"
          >
            <Languages className="h-3 w-3 text-[#D97745]" aria-hidden="true" />
            <span>{LANGUAGE_LABEL[languageHint]}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSttProvider}
            disabled={!browserSttSupported && sttProvider === 'sarvam'}
            title={
              browserSttSupported
                ? 'Switch between Sarvam Saaras v4 and Browser STT fallback'
                : 'Browser STT unavailable here; using Sarvam Saaras v4'
            }
            className="inline-flex min-h-8 items-center rounded-lg border border-[#E2DACD] bg-[#FDFBF7] px-2 text-[11px] font-bold text-[#5E5A50] hover:bg-[#F5F0E7] disabled:opacity-60"
          >
            {sttProvider === 'sarvam' ? 'Sarvam v4' : 'Browser STT'}
          </button>
        </div>
      </div>

      {/* Review & Correct Mode before Parsing */}
      {hasPendingReview ? (
        <div className="mt-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <Badge surface="light" tone={pendingProvider === 'sarvam' ? 'terracotta' : 'muted'}>
              {pendingProvider === 'sarvam' ? 'Sarvam Saaras v4' : 'Browser Fallback'}
            </Badge>
            <span className="text-[11px] font-medium text-[#5E5A50]">
              Fix any words, then tap Parse Order
            </span>
          </div>

          <textarea
            rows={2}
            value={pendingTranscript}
            onChange={(e) => onChangePendingTranscript(e.target.value)}
            aria-label="Review and edit transcribed order"
            className="w-full rounded-xl border border-[#D8CFC0] bg-[#F5F0E7] p-3 text-sm font-semibold leading-relaxed text-[#24231F] focus:border-[#D97745] focus:bg-[#FDFBF7] focus:outline-none"
          />

          <div className="flex gap-2">
            <Button
              surface="light"
              variant="primary"
              size="md"
              className="flex-1"
              disabled={!pendingTranscript.trim()}
              onClick={onConfirmParsePending}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Parse Order</span>
            </Button>
            <Button
              surface="light"
              variant="secondary"
              size="md"
              onClick={onDiscardPending}
              aria-label="Discard transcript"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Discard</span>
            </Button>
          </div>
        </div>
      ) : lastParsedTranscript ? (
        <p className="mt-2 text-sm font-medium leading-relaxed text-[#24231F]">
          &ldquo;{lastParsedTranscript}&rdquo;
        </p>
      ) : (
        <p className="mt-2 text-xs text-[#5E5A50]">
          Tap the mic and speak in Kannada, Hindi, or English. You can review and edit the
          transcript here before parsing.
        </p>
      )}
    </Card>
  );
}
