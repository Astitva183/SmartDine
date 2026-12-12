import { ShieldAlert, X } from 'lucide-react';
import { isProtectedModifier } from '@smartdine/shared';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';

interface ChipProps {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  onRemove?: () => void;
  disabled?: boolean;
}

/**
 * Unified Brick Red (#B94A48) modifier chip used across Waiter and Chef views.
 * Protected dietary modifiers (no onion, no garlic, jain, allergy, etc.) display a warning icon.
 */
export function Chip({ label, size = 'md', onRemove, disabled = false }: ChipProps) {
  const isProtected = isProtectedModifier(label);

  const sizeClass =
    size === 'lg'
      ? 'min-h-10 px-3.5 py-1.5 text-sm sm:text-base rounded-xl'
      : size === 'sm'
      ? `min-h-8 ${onRemove ? 'pl-2.5 pr-1' : 'px-2.5'} py-1 text-xs rounded-xl`
      : `min-h-9 ${onRemove ? 'pl-3 pr-1.5' : 'px-3'} py-1 text-xs rounded-xl`;

  return (
    <motion.span
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SD_MOTION.micro}
      className={`inline-flex items-center gap-1.5 border border-[#9B3937] bg-[#B94A48] font-bold text-[#FDFBF7] shadow-xs ${sizeClass}`}
    >
      {isProtected && (
        <ShieldAlert
          className={size === 'lg' ? 'h-4 w-4 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
          aria-label="Protected dietary instruction"
        />
      )}
      <span>{label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          aria-label={`Remove ${label}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#9B3937] text-[#FDFBF7] transition-colors hover:bg-[#7D2B29] focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </motion.span>
  );
}
