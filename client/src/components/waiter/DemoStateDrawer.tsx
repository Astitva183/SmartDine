import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { motion } from 'motion/react';
import { DEMO_UTTERANCE_PRESETS } from '../../data/mockWaiterData';
import { SD_MOTION } from '../../design-system/tokens';
import { Button } from '../ui/Button';

export type DemoStateTrigger =
  | 'empty'
  | 'listening'
  | 'thinking'
  | 'question'
  | 'unavailable'
  | 'unknown'
  | 'error';

interface DemoStateDrawerProps {
  onClose: () => void;
  onRunPresetUtterance: (transcript: string) => void;
  onTriggerState: (state: DemoStateTrigger) => void;
}

const STATE_BUTTONS: Array<{ id: DemoStateTrigger; label: string }> = [
  { id: 'empty', label: 'Clear Draft' },
  { id: 'listening', label: 'Mic: Listening' },
  { id: 'thinking', label: 'Mic: Thinking' },
  { id: 'question', label: 'Question Card' },
  { id: 'unavailable', label: 'Unavailable Banner' },
  { id: 'unknown', label: 'Unknown Dish Banner' },
  { id: 'error', label: 'Mic Error' },
];

export function DemoStateDrawer({
  onClose,
  onRunPresetUtterance,
  onTriggerState,
}: DemoStateDrawerProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.micro}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#24231F]/55 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-lab-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={SD_MOTION.card}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#E2DACD] bg-[#FDFBF7] p-5 text-[#24231F] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2DACD] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#D97745]" aria-hidden="true" />
            <div>
              <h2 id="demo-lab-title" className="sd-heading text-base font-extrabold text-[#24231F]">
                Sample Utterances (Demo Parser)
              </h2>
              <p className="text-xs text-[#5E5A50]">
                Orders send to live Supabase &amp; Chef View
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Demo Lab"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2DACD] bg-[#F5F0E7] text-[#24231F] hover:bg-[#EDE5D8]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5A50]">
              Sample Waiter Utterances
            </h3>
            <div className="mt-2 space-y-2">
              {DEMO_UTTERANCE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onRunPresetUtterance(preset.transcript);
                    onClose();
                  }}
                  className="w-full rounded-2xl border border-[#E2DACD] bg-[#F5F0E7] p-3 text-left transition-colors hover:border-[#D97745] hover:bg-[#F7E8DF]"
                >
                  <p className="text-xs font-bold text-[#9C471E]">{preset.label}</p>
                  <p className="mt-0.5 text-sm font-medium text-[#24231F]">
                    &ldquo;{preset.transcript}&rdquo;
                  </p>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5A50]">
              Preview Local Input States
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {STATE_BUTTONS.map((btn) => (
                <Button
                  key={btn.id}
                  surface="light"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onTriggerState(btn.id);
                    onClose();
                  }}
                  className="justify-center text-xs"
                >
                  {btn.label}
                </Button>
              ))}
            </div>
          </section>
        </div>
      </motion.div>
    </motion.div>
  );
}
