import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Keyboard,
  Loader2,
  Mic,
  Send,
  Square,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { TicketStatus } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { SARVAM_CLIENT_MAX_SECONDS } from '../../speech/sarvamSpeech';
import type { SttProviderId } from '../../speech/types';
import type { MicState } from '../../types/waiter';
import { Button } from '../ui/Button';
import { VoiceWaveform } from '../ui/VoiceWaveform';

interface MicAndActionDockProps {
  micState: MicState;
  sttProvider: SttProviderId;
  recordingSeconds: number;
  audioLevels?: number[];
  onMicTap: () => void;
  onSubmitTypedText: (text: string) => void;
  canSend: boolean;
  hasQuestionPending: boolean;
  ticketStatus: TicketStatus;
  revision: number;
  hasUnsentEdits: boolean;
  activeLineCount: number;
  orderTotal: number;
  currencySymbol: string;
  onSendToKitchen: () => void;
}

export function MicAndActionDock({
  micState,
  sttProvider,
  recordingSeconds,
  audioLevels,
  onMicTap,
  onSubmitTypedText,
  canSend,
  hasQuestionPending,
  ticketStatus,
  revision,
  hasUnsentEdits,
  activeLineCount,
  orderTotal,
  currencySymbol,
  onSendToKitchen,
}: MicAndActionDockProps) {
  const [showTypeInput, setShowTypeInput] = useState(false);
  const [typedText, setTypedText] = useState('');

  const handleTypeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = typedText.trim();
    if (!trimmed) return;
    onSubmitTypedText(trimmed);
    setTypedText('');
  };

  const isSent =
    ticketStatus === 'sent' || ticketStatus === 'in_progress' || ticketStatus === 'ready';

  const formatTimer = (sec: number) => `0:${String(sec).padStart(2, '0')}`;

  const micMeta = (() => {
    switch (micState) {
      case 'listening':
        return {
          buttonClass: 'bg-[#D97745] text-[#24231F] ring-8 ring-[#D97745]/30',
          label:
            sttProvider === 'sarvam'
              ? `Recording ${formatTimer(recordingSeconds)} / 0:${SARVAM_CLIENT_MAX_SECONDS} · Tap to stop`
              : 'Listening… Tap to stop',
          ariaLabel: 'Stop recording',
        };
      case 'thinking':
        return {
          buttonClass: 'bg-[#33312B] text-[#F5F0E7]',
          label: sttProvider === 'sarvam' ? 'Transcribing audio…' : 'Understanding order…',
          ariaLabel: 'Processing speech',
        };
      case 'asking':
        return {
          buttonClass: 'bg-[#33312B] text-[#D97745] ring-4 ring-[#D97745]/40',
          label: 'Speak or tap option above',
          ariaLabel: 'Speak your answer',
        };
      case 'error':
        return {
          buttonClass: 'bg-[#B94A48] text-[#FDFBF7] ring-4 ring-[#B94A48]/25',
          label: 'Couldn’t hear — Tap to retry',
          ariaLabel: 'Retry microphone',
        };
      default:
        return {
          buttonClass:
            'bg-[#D97745] text-[#24231F] hover:bg-[#C46433] shadow-lg shadow-[#24231F]/15',
          label: 'Tap to speak order',
          ariaLabel: 'Start speaking order',
        };
    }
  })();

  const sendButtonLabel = (() => {
    if (hasQuestionPending) return 'Resolve Clarifications Above First';
    if (isSent && hasUnsentEdits) return `Send Update to Kitchen (Rev ${revision + 1})`;
    if (isSent && !hasUnsentEdits) return `Sent to Kitchen · Rev ${revision}`;
    return 'Send to Kitchen';
  })();

  const isSentSynced = isSent && !hasUnsentEdits && !hasQuestionPending;
  const sendDisabled = !canSend || (isSent && !hasUnsentEdits);

  return (
    <footer className="sticky bottom-0 z-20 border-t border-[#E2DACD] bg-[#FDFBF7] px-4 pt-3 pb-4 shadow-[0_-6px_18px_rgba(36,35,31,0.06)]">
      {/* Live Sarvam recording duration progress strip */}
      {micState === 'listening' && sttProvider === 'sarvam' && (
        <div
          className="mb-2.5 h-1 w-full overflow-hidden rounded-full bg-[#EDE5D8]"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-[#D97745] transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.round((recordingSeconds / SARVAM_CLIENT_MAX_SECONDS) * 100))}%`,
            }}
          />
        </div>
      )}

      {/* "Type instead" collapsible input */}
      {showTypeInput && (
        <motion.form
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SD_MOTION.micro}
          onSubmit={handleTypeSubmit}
          className="mb-3 flex gap-2"
        >
          <input
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder="e.g. Two masala dosa, one no onion..."
            aria-label="Type order instead of speaking"
            className="min-h-12 flex-1 rounded-xl border border-[#D8CFC0] bg-[#F5F0E7] px-3.5 text-sm font-medium text-[#24231F] placeholder:text-[#5E5A50] focus:border-[#D97745] focus:bg-[#FDFBF7] focus:outline-none"
          />
          <Button
            type="submit"
            surface="light"
            variant="primary"
            disabled={!typedText.trim() || micState === 'thinking'}
          >
            Parse
          </Button>
        </motion.form>
      )}

      {/* Symmetrical 3-column Mic Row */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="flex justify-start">
          <Button
            surface="light"
            variant={showTypeInput ? 'primary' : 'secondary'}
            size="md"
            onClick={() => setShowTypeInput((v) => !v)}
            aria-expanded={showTypeInput}
            className="px-3 text-xs"
          >
            <Keyboard className="h-4 w-4" aria-hidden="true" />
            <span>Type instead</span>
          </Button>
        </div>

        {/* Centered Hero Mic Button */}
        <div className="flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            {micState === 'listening' && (
              <span
                className="pointer-events-none absolute inset-0 rounded-full bg-[#D97745]/35 animate-ping"
                aria-hidden="true"
              />
            )}
            <motion.button
              type="button"
              whileTap={micState === 'thinking' ? undefined : { scale: 0.94 }}
              transition={SD_MOTION.micro}
              onClick={onMicTap}
              disabled={micState === 'thinking'}
              aria-label={micMeta.ariaLabel}
              className={`relative z-10 inline-flex h-20 w-20 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D97745] disabled:opacity-80 ${micMeta.buttonClass}`}
            >
              {micState === 'listening' ? (
                <Square className="h-7 w-7 fill-current" aria-hidden="true" />
              ) : micState === 'thinking' ? (
                <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
              ) : micState === 'asking' ? (
                <HelpCircle className="h-8 w-8" aria-hidden="true" />
              ) : micState === 'error' ? (
                <AlertTriangle className="h-8 w-8" aria-hidden="true" />
              ) : (
                <Mic className="h-8 w-8" aria-hidden="true" />
              )}
            </motion.button>
          </div>
        </div>

        {/* Order summary count + total */}
        <div className="text-right">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#5E5A50]">
            {activeLineCount} {activeLineCount === 1 ? 'line' : 'lines'}
          </p>
          <p className="sd-heading text-lg font-extrabold tabular-nums text-[#24231F]">
            {currencySymbol}
            {orderTotal}
          </p>
        </div>
      </div>

      {/* Real Audio-Reactive Waveform + Mic State Caption */}
      <div className="mt-2 flex min-h-7 flex-col items-center justify-center gap-1">
        <VoiceWaveform active={micState === 'listening'} levels={audioLevels} />
        <span className="text-xs font-bold text-[#24231F]">{micMeta.label}</span>
      </div>

      {/* Primary Action: Send to Kitchen */}
      <Button
        surface="light"
        variant={isSentSynced ? 'success' : 'primary'}
        size="lg"
        onClick={onSendToKitchen}
        disabled={sendDisabled}
        className={`mt-2.5 w-full ${isSentSynced ? 'disabled:opacity-100' : ''}`}
      >
        {isSentSynced ? (
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Send className="h-5 w-5" aria-hidden="true" />
        )}
        <span>{sendButtonLabel}</span>
      </Button>
    </footer>
  );
}
