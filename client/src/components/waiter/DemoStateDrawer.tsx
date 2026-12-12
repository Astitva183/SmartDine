import { Mic } from 'lucide-react';
import { motion } from 'motion/react';
import { DEMO_UTTERANCE_PRESETS } from '../../data/mockWaiterData';
import { SD_MOTION } from '../../design-system/tokens';
import { Sheet } from '../ui/Sheet';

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
  { id: 'empty', label: 'Clear the draft' },
  { id: 'listening', label: 'Mic listening' },
  { id: 'thinking', label: 'Mic working' },
  { id: 'question', label: 'A question' },
  { id: 'unavailable', label: 'Dish is off' },
  { id: 'unknown', label: 'Unknown dish' },
  { id: 'error', label: 'Mic error' },
];

export function DemoStateDrawer({ onClose, onRunPresetUtterance, onTriggerState }: DemoStateDrawerProps) {
  return (
    <Sheet
      titleId="demo-lab-title"
      title="Sample orders"
      subtitle="Each one is read as if you spoke it, and real orders reach the kitchen."
      onClose={onClose}
      closeLabel="Close sample orders"
      zIndex="z-50"
    >
      <ul className="space-y-2">
        {DEMO_UTTERANCE_PRESETS.map((preset, idx) => (
          <motion.li
            key={preset.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SD_MOTION.card, delay: 0.06 + idx * 0.04 }}
          >
            <button
              type="button"
              onClick={() => {
                onRunPresetUtterance(preset.transcript);
                onClose();
              }}
              className="group flex w-full items-start gap-3 rounded-2xl bg-steel p-4 text-left ring-1 ring-inset ring-transparent transition-colors hover:ring-ink-3"
            >
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paper text-ink-2 transition-colors group-hover:bg-turmeric group-hover:text-ink">
                <Mic className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[1.1rem] leading-snug text-ink">
                  &ldquo;{preset.transcript}&rdquo;
                </span>
                <span className="mt-1 block text-sm text-ink-3">{preset.label}</span>
              </span>
            </button>
          </motion.li>
        ))}
      </ul>

      <h3 className="mt-6 mb-2 font-semibold text-ink-2">Preview a screen state</h3>
      <div className="flex flex-wrap gap-2 pb-2">
        {STATE_BUTTONS.map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => {
              onTriggerState(btn.id);
              onClose();
            }}
            className="min-h-10 rounded-full bg-paper px-4 font-medium text-ink ring-1 ring-inset ring-steel-3 hover:ring-ink-3"
          >
            {btn.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
