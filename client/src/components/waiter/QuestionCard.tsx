import { Edit3, HelpCircle, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { QuestionState } from '../../types/waiter';

interface QuestionCardProps {
  questionState: QuestionState;
  onSelectOption: (option: string) => void;
  onEditTranscript: () => void;
  onDismiss: () => void;
}

const AMBIGUITY_LABELS: Record<NonNullable<QuestionState['ambiguityType']>, string> = {
  item: 'Select Dish · Clarification Needed',
  quantity: 'Confirm Quantity · Clarification Needed',
  modifier: 'Clarify Modifier · Clarification Needed',
  general: 'Quick Question · Tap or Speak',
};

export function QuestionCard({
  questionState,
  onSelectOption,
  onEditTranscript,
  onDismiss,
}: QuestionCardProps) {
  const subtitle = AMBIGUITY_LABELS[questionState.ambiguityType ?? 'general'];

  return (
    <motion.section
      role="dialog"
      aria-label="Clarification question"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={SD_MOTION.card}
      className="rounded-2xl border-2 border-[#D97745] bg-[#33312B] p-4 text-[#F5F0E7] shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97745]" aria-hidden="true" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B08C]">
              {subtitle}
            </p>
            <h2 className="sd-heading mt-0.5 text-base font-extrabold text-[#F5F0E7]">
              {questionState.question}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss question"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#C8C1B4] hover:bg-[#3D3A33] hover:text-[#F5F0E7]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {questionState.options.map((option) => (
          <motion.button
            key={option}
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SD_MOTION.micro}
            onClick={() => onSelectOption(option)}
            className="min-h-12 rounded-xl border border-[#5B564C] bg-[#F5F0E7] px-3 py-2 text-sm font-bold text-[#24231F] transition-colors hover:bg-[#D97745] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
          >
            {option}
          </motion.button>
        ))}
      </div>

      <div className="mt-2.5 flex justify-end">
        <button
          type="button"
          onClick={onEditTranscript}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#C8C1B4] hover:bg-[#3D3A33] hover:text-[#F5F0E7]"
        >
          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Edit transcript instead</span>
        </button>
      </div>
    </motion.section>
  );
}
