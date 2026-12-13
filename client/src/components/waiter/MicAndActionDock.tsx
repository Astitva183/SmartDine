import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Keyboard,
  MessageCircleQuestion,
  Mic,
  ReceiptText,
  Send,
  Square,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { TicketStatus } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { SARVAM_CLIENT_MAX_SECONDS } from '../../speech/sarvamSpeech';
import type { SttProviderId } from '../../speech/types';
import type { MicState } from '../../types/waiter';
import { VoiceWaveform } from '../ui/VoiceWaveform';

interface MicAndActionDockProps {
  micState: MicState;
  sttProvider: SttProviderId;
  recordingSeconds: number;
  audioLevels?: number[];
  subscribeAudioLevels?: (listener: (levels: number[]) => void) => () => void;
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
  /** Increments after every successful send; drives the slip-flies-off animation. */
  sendPulse?: number;
}

const MIC_SIZE = 80;
const ARC_R = 47;
const ARC_C = 2 * Math.PI * ARC_R;

function formatTimer(sec: number) {
  return `0:${String(Math.max(0, sec)).padStart(2, '0')}`;
}

export function MicAndActionDock({
  micState,
  sttProvider,
  recordingSeconds,
  audioLevels,
  subscribeAudioLevels,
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
  sendPulse = 0,
}: MicAndActionDockProps) {
  const [showTypeInput, setShowTypeInput] = useState(false);
  const [typedText, setTypedText] = useState('');

  const handleTypeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = typedText.trim();
    if (!trimmed) return;
    onSubmitTypedText(trimmed);
    setTypedText('');
    setShowTypeInput(false);
  };

  const isSent = ticketStatus === 'sent' || ticketStatus === 'in_progress' || ticketStatus === 'ready';
  const isSentSynced = isSent && !hasUnsentEdits && !hasQuestionPending;
  const sendDisabled = !canSend || (isSent && !hasUnsentEdits);
  const isListening = micState === 'listening';
  const isThinking = micState === 'thinking';

  const [streamedLevels, setStreamedLevels] = useState<number[]>([]);
  useEffect(() => {
    if (!subscribeAudioLevels || !isListening) {
      setStreamedLevels([]);
      return;
    }
    return subscribeAudioLevels((nextLevels) => setStreamedLevels(nextLevels));
  }, [subscribeAudioLevels, isListening]);

  const effectiveAudioLevels = audioLevels ?? streamedLevels;

  // Average live level drives the breathing rings around the mic.
  const level =
    isListening && effectiveAudioLevels.length > 0
      ? effectiveAudioLevels.reduce((a, b) => a + b, 0) / effectiveAudioLevels.length
      : isListening
        ? 0.45
        : 0;

  const progress =
    isListening && sttProvider === 'sarvam'
      ? Math.min(1, recordingSeconds / SARVAM_CLIENT_MAX_SECONDS)
      : 0;

  // A paper slip flies off the send button each time a send succeeds.
  const [flightKey, setFlightKey] = useState<number | null>(null);
  const lastSendPulse = useRef(sendPulse);
  useEffect(() => {
    if (sendPulse !== lastSendPulse.current) {
      lastSendPulse.current = sendPulse;
      setFlightKey(Date.now());
    }
  }, [sendPulse]);

  const caption = (() => {
    switch (micState) {
      case 'listening':
        return sttProvider === 'sarvam'
          ? `Listening ${formatTimer(recordingSeconds)} of ${formatTimer(SARVAM_CLIENT_MAX_SECONDS)}. Tap to stop.`
          : 'Listening. Tap to stop.';
      case 'thinking':
        return sttProvider === 'sarvam' ? 'Writing down what you said…' : 'Reading the order…';
      case 'asking':
        return 'Say your answer, or tap one above.';
      case 'error':
        return "Didn't catch that. Tap to try again.";
      default:
        return 'Tap and speak the order';
    }
  })();

  const micLabel = {
    idle: 'Start speaking order',
    listening: 'Stop recording',
    thinking: 'Processing speech',
    asking: 'Speak your answer',
    error: 'Retry microphone',
  }[micState];

  const sendLabel = (() => {
    if (hasQuestionPending) return 'Resolve the items above first';
    if (isSent && hasUnsentEdits) return `Send update to kitchen (rev ${revision + 1})`;
    if (isSent) return `Sent to kitchen (rev ${revision})`;
    return 'Send to kitchen';
  })();

  return (
    <footer className="glass-ink sticky bottom-0 z-20 rounded-t-[28px] px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] text-steel shadow-dock">
      <AnimatePresence initial={false}>
        {showTypeInput && (
          <motion.form
            key="type-form"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SD_MOTION.dialog}
            onSubmit={handleTypeSubmit}
            className="overflow-hidden"
          >
            <div className="flex gap-2 pb-4">
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder="Two masala dosa, one without onion"
                aria-label="Type order instead of speaking"
                autoFocus
                className="min-h-12 flex-1 rounded-2xl bg-white/8 px-4 text-[1.05rem] text-steel ring-1 ring-inset ring-white/15 placeholder:text-steel-3/70 focus:bg-white/12 focus:ring-turmeric focus:outline-none"
              />
              <button
                type="submit"
                disabled={!typedText.trim() || isThinking}
                className="min-h-12 rounded-2xl bg-turmeric px-4 font-semibold text-ink disabled:bg-white/10 disabled:text-steel-3"
              >
                Read order
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.93 }}
            transition={SD_MOTION.micro}
            onClick={() => setShowTypeInput((v) => !v)}
            aria-expanded={showTypeInput}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 font-medium transition-colors ${
              showTypeInput ? 'bg-white/12 text-steel' : 'text-steel-3 hover:bg-white/8 hover:text-steel'
            }`}
          >
            <Keyboard className="h-5 w-5" aria-hidden="true" />
            <span>Type</span>
          </motion.button>
        </div>

        {/* The mic: turmeric disc on a steel rim, rings breathe with the real audio level */}
        <div data-mic-origin className="relative flex items-center justify-center" style={{ width: 108, height: 108 }}>
          <AnimatePresence>
            {isListening &&
              [0.55, 0.95].map((gain, i) => (
                <motion.span
                  key={i}
                  aria-hidden="true"
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1 + level * gain, opacity: 0.32 - i * 0.12 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 18 }}
                  className="absolute rounded-full bg-turmeric"
                  style={{ width: MIC_SIZE, height: MIC_SIZE }}
                />
              ))}
          </AnimatePresence>

          <svg
            className="pointer-events-none absolute inset-0 -rotate-90"
            viewBox="0 0 108 108"
            aria-hidden="true"
          >
            <circle cx="54" cy="54" r={ARC_R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
            {isListening && sttProvider === 'sarvam' && (
              <motion.circle
                cx="54"
                cy="54"
                r={ARC_R}
                fill="none"
                stroke="#F4B400"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ARC_C}
                animate={{ strokeDashoffset: ARC_C * (1 - progress) }}
                transition={{ duration: 0.4, ease: 'linear' }}
              />
            )}
            {isThinking && (
              <motion.circle
                cx="54"
                cy="54"
                r={ARC_R}
                fill="none"
                stroke="#F4B400"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${ARC_C * 0.22} ${ARC_C}`}
                style={{ originX: '50%', originY: '50%' }}
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              />
            )}
          </svg>

          <motion.button
            type="button"
            onClick={onMicTap}
            disabled={isThinking}
            aria-label={micLabel}
            whileTap={isThinking ? undefined : { scale: 0.9 }}
            whileHover={isThinking ? undefined : { scale: 1.03 }}
            transition={SD_MOTION.spring}
            className="steel-brushed relative z-10 rounded-full p-[5px] shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] disabled:cursor-progress"
            style={{ width: MIC_SIZE, height: MIC_SIZE }}
          >
            <span
              className={`flex h-full w-full items-center justify-center rounded-full transition-colors duration-200 ${
                micState === 'error'
                  ? 'bg-kumkum text-white'
                  : isThinking
                    ? 'bg-ink text-turmeric'
                    : 'bg-turmeric text-ink'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={micState}
                  initial={{ scale: 0.4, opacity: 0, rotate: -30 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{ scale: 0.4, opacity: 0, rotate: 30 }}
                  transition={SD_MOTION.spring}
                  className="inline-flex"
                >
                  {isListening ? (
                    <Square className="h-7 w-7 fill-current" aria-hidden="true" />
                  ) : isThinking ? (
                    <Mic className="h-8 w-8 opacity-60" aria-hidden="true" />
                  ) : micState === 'asking' ? (
                    <MessageCircleQuestion className="h-8 w-8" aria-hidden="true" />
                  ) : micState === 'error' ? (
                    <AlertTriangle className="h-8 w-8" aria-hidden="true" />
                  ) : (
                    <Mic className="h-8 w-8" aria-hidden="true" />
                  )}
                </motion.span>
              </AnimatePresence>
            </span>
          </motion.button>
        </div>

        <div className="text-right">
          <p className="text-steel-3">
            {activeLineCount} {activeLineCount === 1 ? 'item' : 'items'}
          </p>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={orderTotal}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
              transition={SD_MOTION.spring}
              className="font-wide text-2xl leading-tight font-bold tnum"
            >
              {currencySymbol}
              {orderTotal}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>

      <div className="flex min-h-8 flex-col items-center justify-center gap-1" aria-live="polite">
        <VoiceWaveform active={isListening} levels={effectiveAudioLevels} />
        <span className="text-center text-steel-3">{caption}</span>
      </div>

      <div className="relative mt-2">
        <AnimatePresence>
          {flightKey !== null && (
            <motion.span
              key={flightKey}
              aria-hidden="true"
              initial={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              animate={{ y: -220, opacity: 0, rotate: -14, scale: 0.8 }}
              transition={{ duration: 0.9, ease: [0.3, 0.7, 0.4, 1] }}
              onAnimationComplete={() => setFlightKey(null)}
              className="pointer-events-none absolute left-1/2 top-0 z-10 -ml-5 inline-flex h-12 w-10 items-center justify-center rounded-md bg-paper text-ink shadow-lift"
            >
              <ReceiptText className="h-5 w-5" />
            </motion.span>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          onClick={onSendToKitchen}
          disabled={sendDisabled}
          whileTap={sendDisabled ? undefined : { scale: 0.97 }}
          transition={SD_MOTION.micro}
          className={`relative flex min-h-14 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl text-lg font-semibold transition-colors duration-300 ${
            isSentSynced
              ? 'bg-leaf text-white'
              : sendDisabled
                ? 'bg-white/8 text-steel-3'
                : 'bg-turmeric text-ink shadow-[inset_0_-3px_0_rgba(15,42,29,0.2)] hover:bg-[#FFC21A]'
          }`}
        >
          {isSentSynced ? (
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Send className="h-5 w-5" aria-hidden="true" />
          )}
          <span>{sendLabel}</span>
        </motion.button>
      </div>
    </footer>
  );
}
