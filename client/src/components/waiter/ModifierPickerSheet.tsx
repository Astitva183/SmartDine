import { useEffect } from 'react';
import { Check, ShieldAlert, X } from 'lucide-react';
import { motion } from 'motion/react';
import { isProtectedModifier, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { Button } from '../ui/Button';

interface ModifierPickerSheetProps {
  menuItem: MenuItem;
  activeModifiers: string[];
  onToggleModifier: (modifier: string) => void;
  onClose: () => void;
}

export function ModifierPickerSheet({
  menuItem,
  activeModifiers,
  onToggleModifier,
  onClose,
}: ModifierPickerSheetProps) {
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
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#24231F]/55 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modifier-picker-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={SD_MOTION.card}
        className="w-full max-w-md rounded-t-3xl border border-[#E2DACD] bg-[#FDFBF7] p-5 text-[#24231F] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E2DACD] pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5E5A50]">
              Valid Modifiers
            </p>
            <h2 id="modifier-picker-title" className="sd-heading text-lg font-extrabold text-[#24231F]">
              {menuItem.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modifier picker"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2DACD] bg-[#F5F0E7] text-[#24231F] hover:bg-[#EDE5D8]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {menuItem.valid_modifiers.map((mod) => {
            const isSelected = activeModifiers.includes(mod);
            const protectedMod = isProtectedModifier(mod);

            return (
              <motion.button
                key={mod}
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={SD_MOTION.micro}
                onClick={() => onToggleModifier(mod)}
                aria-pressed={isSelected}
                className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                  isSelected
                    ? 'border-[#9B3937] bg-[#B94A48] text-[#FDFBF7] shadow-xs'
                    : 'border-[#E2DACD] bg-[#F5F0E7] text-[#24231F] hover:bg-[#EDE5D8]'
                }`}
              >
                {protectedMod && (
                  <ShieldAlert
                    className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#FDFBF7]' : 'text-[#B94A48]'}`}
                    aria-hidden="true"
                  />
                )}
                <span>{mod}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </motion.button>
            );
          })}
        </div>

        <Button
          surface="light"
          variant="primary"
          size="lg"
          className="mt-5 w-full"
          onClick={onClose}
        >
          Done
        </Button>
      </motion.div>
    </motion.div>
  );
}
