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
 * Modifier tag. Protected dietary instructions (no onion, jain, allergy…) are
 * solid kumkum with a shield so they can never be mistaken for a preference.
 * Everything else is an outlined tag in ink.
 */
export function Chip({ label, size = 'md', onRemove, disabled = false }: ChipProps) {
  const isProtected = isProtectedModifier(label);

  const sizeClass =
    size === 'lg'
      ? 'min-h-10 px-3 text-lg'
      : size === 'sm'
        ? `min-h-7 ${onRemove ? 'pl-2.5 pr-0.5' : 'px-2.5'} text-sm`
        : `min-h-9 ${onRemove ? 'pl-3 pr-1' : 'px-3'} text-[0.95rem]`;

  const tone = isProtected
    ? 'bg-kumkum text-white ring-kumkum-deep'
    : 'bg-transparent text-ink ring-ink/25';

  return (
    <motion.span
      layout
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={SD_MOTION.spring}
      className={`inline-flex items-center gap-1.5 rounded-lg font-semibold leading-none ring-1 ring-inset ${tone} ${sizeClass}`}
    >
      {isProtected && (
        <ShieldAlert
          className={size === 'lg' ? 'h-5 w-5 shrink-0' : 'h-4 w-4 shrink-0'}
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
          className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors disabled:opacity-50 ${
            isProtected ? 'hover:bg-kumkum-deep' : 'hover:bg-ink/10'
          }`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </motion.span>
  );
}
