import { Check, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { isProtectedModifier, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { Sheet } from '../ui/Sheet';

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
  const dietary = menuItem.valid_modifiers.filter((m) => isProtectedModifier(m));
  const preferences = menuItem.valid_modifiers.filter((m) => !isProtectedModifier(m));

  const renderOption = (mod: string, idx: number) => {
    const isSelected = activeModifiers.includes(mod);
    const isDietary = isProtectedModifier(mod);
    return (
      <motion.button
        key={mod}
        type="button"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...SD_MOTION.card, delay: 0.08 + idx * 0.03 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => onToggleModifier(mod)}
        aria-pressed={isSelected}
        className={`inline-flex min-h-12 items-center gap-2 rounded-2xl px-4 text-[1.05rem] font-semibold transition-colors ${
          isSelected
            ? isDietary
              ? 'bg-kumkum text-white'
              : 'bg-ink text-steel'
            : 'bg-steel text-ink ring-1 ring-inset ring-steel-3 hover:ring-ink-3'
        }`}
      >
        {isDietary && (
          <ShieldAlert
            className={`h-4 w-4 shrink-0 ${isSelected ? 'text-white' : 'text-kumkum'}`}
            aria-hidden="true"
          />
        )}
        <span>{mod}</span>
        {isSelected && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={SD_MOTION.spring}>
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          </motion.span>
        )}
      </motion.button>
    );
  };

  return (
    <Sheet
      titleId="modifier-picker-title"
      title={menuItem.name}
      subtitle="Tap to add or remove. Dietary needs go to the chef as must-follow."
      onClose={onClose}
      closeLabel="Close modifier picker"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="min-h-14 w-full rounded-2xl bg-ink text-lg font-semibold text-steel hover:bg-leaf-deep"
        >
          Done
        </button>
      }
    >
      {dietary.length > 0 && (
        <>
          <h3 className="mb-2 font-semibold text-kumkum-deep">Dietary</h3>
          <div className="flex flex-wrap gap-2">{dietary.map(renderOption)}</div>
        </>
      )}
      {preferences.length > 0 && (
        <>
          <h3 className={`mb-2 font-semibold text-ink-2 ${dietary.length > 0 ? 'mt-5' : ''}`}>
            How they like it
          </h3>
          <div className="flex flex-wrap gap-2">
            {preferences.map((m, i) => renderOption(m, i + dietary.length))}
          </div>
        </>
      )}
    </Sheet>
  );
}
