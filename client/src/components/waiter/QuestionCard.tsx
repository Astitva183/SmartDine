import { Edit3, MessageCircleQuestion, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { QuestionState } from '../../types/waiter';

interface QuestionCardProps {
  questionState: QuestionState;
  onSelectOption: (option: string) => void;
  onEditTranscript: () => void;
  onDismiss: () => void;
}

const HINT: Record<NonNullable<QuestionState['ambiguityType']>, string> = {
  item: 'Tap the dish, or say it.',
  quantity: 'Tap a number, or say it.',
  modifier: 'Tap the dish this applies to.',
  general: 'Tap an answer, or say it.',
};

export function QuestionCard({
  questionState,
  onSelectOption,
  onEditTranscript,
  onDismiss,
}: QuestionCardProps) {
  const hint = HINT[questionState.ambiguityType ?? 'general'];
  const isNumeric = questionState.options.every((o) => /^\d+$/.test(o));

  return (
    <motion.section
      role="dialog"
      aria-label="Clarification question"
      layout
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.97 }}
      transition={SD_MOTION.sheet}
      className="relative overflow-hidden rounded-[24px] bg-ink p-5 text-steel shadow-lift"
    >
      <div className="flex items-start gap-3">
        <motion.span
          initial={{ rotate: -20, scale: 0.6 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={SD_MOTION.spring}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-turmeric text-ink"
        >
          <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[1.35rem] leading-snug font-semibold">{questionState.question}</h2>
          <p className="mt-0.5 text-steel-3">{hint}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss question"
          className="-mt-1 -mr-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-steel-3 hover:bg-white/10 hover:text-steel"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className={`mt-4 grid gap-2 ${isNumeric ? 'grid-cols-4' : 'grid-cols-2'}`}>
        {questionState.options.map((option, idx) => (
          <motion.button
            key={option}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SD_MOTION.card, delay: 0.06 + idx * 0.05 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => onSelectOption(option)}
            className={`min-h-14 rounded-2xl bg-white/8 px-3 font-semibold text-steel ring-1 ring-inset ring-white/15 transition-colors hover:bg-turmeric hover:text-ink hover:ring-turmeric ${
              isNumeric ? 'font-wide text-2xl tnum' : 'text-lg'
            }`}
          >
            {option}
          </motion.button>
        ))}
      </div>

      <button
        type="button"
        onClick={onEditTranscript}
        className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-steel-3 hover:bg-white/10 hover:text-steel"
      >
        <Edit3 className="h-4 w-4" aria-hidden="true" />
        <span>Edit transcript instead</span>
      </button>
    </motion.section>
  );
}
