import { useEffect, useRef } from 'react';
import { Ban, Check, ChefHat, Flame, Minus, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { SMARTDINE_CONFIG, type MenuItem, type TicketItemStatus } from '@smartdine/shared';
import { SD_COLORS, SD_MOTION } from '../../design-system/tokens';
import type { WaiterOrderLine } from '../../types/waiter';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Chip } from '../ui/Chip';
import { DishPhoto } from '../ui/DishPhoto';

interface OrderLineCardProps {
  line: WaiterOrderLine;
  menuItem: MenuItem;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemoveLine: () => void;
  onRemoveModifier: (modifier: string) => void;
  onOpenModifierPicker: () => void;
}

const KITCHEN_STATUS: Partial<
  Record<TicketItemStatus, { label: string; tone: BadgeTone; Icon: typeof Check }>
> = {
  acknowledged: { label: 'Got it', tone: 'leaf', Icon: Check },
  preparing: { label: 'Already started', tone: 'turmeric', Icon: Flame },
  ready: { label: 'Ready', tone: 'leaf', Icon: ChefHat },
  cannot_make: { label: "Can't do", tone: 'kumkum', Icon: Ban },
};

/** One row on the order pad. Rows share a single sheet; they are not separate cards. */
export function OrderLineCard({
  line,
  menuItem,
  onIncrement,
  onDecrement,
  onRemoveLine,
  onRemoveModifier,
  onOpenModifierPicker,
}: OrderLineCardProps) {
  const isRemoved = line.itemStatus === 'removed' || line.changeMarker === 'removed';
  const isCannotMake = line.itemStatus === 'cannot_make';
  const isDraftUnavailable =
    !isRemoved &&
    !isCannotMake &&
    !menuItem.available &&
    line.itemStatus === 'new' &&
    (line.changeMarker === 'none' || line.changeMarker === 'new');
  const kitchen = isRemoved ? undefined : KITCHEN_STATUS[line.itemStatus];
  const hasProblem = isCannotMake || isDraftUnavailable;

  // Flash the row when the quantity or modifiers change, so the waiter sees what the voice edit touched.
  const [scope, animate] = useAnimate();
  const signature = `${line.quantity}|${line.modifiers.join(',')}`;
  const prevSignature = useRef(signature);
  useEffect(() => {
    if (prevSignature.current !== signature && scope.current) {
      void animate(
        scope.current,
        { backgroundColor: [SD_COLORS.turmericTint, 'rgba(253,241,199,0)'] },
        { duration: 0.9, ease: 'easeOut' }
      ).then(() => {
        if (scope.current) {
          scope.current.style.backgroundColor = '';
        }
      });
    }
    prevSignature.current = signature;
  }, [signature, animate, scope]);

  return (
    <motion.li
      ref={scope}
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={SD_MOTION.card}
      className={`relative list-none overflow-hidden ${hasProblem ? 'bg-kumkum-tint/60' : ''}`}
    >
      {/* Left rail marks lines that changed after sending */}
      {(line.changeMarker === 'new' || line.changeMarker === 'changed') && (
        <span
          className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${
            line.changeMarker === 'new' ? 'bg-leaf' : 'bg-turmeric'
          }`}
          aria-hidden="true"
        />
      )}

      <div className="px-5 py-4">
        {(line.changeMarker !== 'none' || kitchen || isDraftUnavailable) && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {line.changeMarker === 'new' && (
              <Badge surface="light" tone="leaf">
                New
              </Badge>
            )}
            {line.changeMarker === 'changed' && (
              <Badge surface="light" tone="turmeric">
                Changed
                {line.changeNote && <span className="font-normal">({line.changeNote})</span>}
              </Badge>
            )}
            {isRemoved && (
              <Badge surface="light" tone="muted">
                Removed
              </Badge>
            )}
            {kitchen && (
              <Badge surface="light" tone={kitchen.tone}>
                <kitchen.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {kitchen.label}
              </Badge>
            )}
            {isDraftUnavailable && (
              <Badge surface="light" tone="kumkum">
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                Unavailable
              </Badge>
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          <DishPhoto
            menuItemId={menuItem.id}
            name={menuItem.name}
            size="sm"
            pop
            muted={isRemoved || isDraftUnavailable}
          />
          <div className="min-w-0 flex-1">
            <h3
              className={`text-[1.3rem] leading-tight font-semibold ${
                isRemoved ? 'text-ink-3 line-through decoration-2' : 'text-ink'
              }`}
            >
              {menuItem.name}
            </h3>
            <p className="mt-0.5 tnum text-ink-3">
              {SMARTDINE_CONFIG.currencySymbol}
              {menuItem.price * line.quantity}
            </p>
          </div>

          <div
            className="flex items-center rounded-full bg-steel p-1 ring-1 ring-inset ring-steel-3"
            role="group"
            aria-label={`Quantity for ${menuItem.name}`}
          >
            <motion.button
              type="button"
              whileTap={isRemoved ? undefined : { scale: 0.85 }}
              transition={SD_MOTION.micro}
              onClick={onDecrement}
              disabled={isRemoved}
              aria-label={`Decrease ${menuItem.name} quantity`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-paper disabled:opacity-35"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </motion.button>
            <span className="relative inline-flex h-11 w-8 items-center justify-center overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={line.quantity}
                  initial={{ y: 18, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -18, opacity: 0 }}
                  transition={SD_MOTION.spring}
                  className="font-wide text-xl font-bold tnum text-ink"
                >
                  {line.quantity}
                </motion.span>
              </AnimatePresence>
            </span>
            <motion.button
              type="button"
              whileTap={isRemoved ? undefined : { scale: 0.85 }}
              transition={SD_MOTION.micro}
              onClick={onIncrement}
              disabled={isRemoved}
              aria-label={`Increase ${menuItem.name} quantity`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-ink text-steel hover:bg-leaf-deep disabled:opacity-35"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </motion.button>
          </div>

          <motion.button
            type="button"
            whileTap={isRemoved ? undefined : { scale: 0.88, rotate: -8 }}
            transition={SD_MOTION.micro}
            onClick={onRemoveLine}
            disabled={isRemoved}
            aria-label={`Remove ${menuItem.name}`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-3 hover:bg-kumkum-tint hover:text-kumkum disabled:opacity-30"
          >
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </motion.button>
        </div>

        {hasProblem && (
          <div
            role="alert"
            className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-paper px-3.5 py-2.5 text-sm text-kumkum-deep ring-1 ring-kumkum/30"
          >
            <span>
              {isCannotMake
                ? "Kitchen can't make this dish. Remove it or offer something else."
                : 'Marked unavailable by kitchen. Remove it before sending.'}
            </span>
            <button
              type="button"
              onClick={onRemoveLine}
              className="min-h-9 shrink-0 rounded-lg bg-kumkum px-3 font-semibold text-white hover:bg-kumkum-deep"
            >
              Remove
            </button>
          </div>
        )}

        {!isRemoved && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <AnimatePresence initial={false}>
              {line.modifiers.map((mod) => (
                <Chip key={mod} label={mod} size="md" onRemove={() => onRemoveModifier(mod)} />
              ))}
            </AnimatePresence>
            <motion.button
              layout
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SD_MOTION.micro}
              onClick={onOpenModifierPicker}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[0.95rem] font-semibold text-leaf-deep hover:bg-leaf-tint"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Customise</span>
            </motion.button>
          </div>
        )}
      </div>
    </motion.li>
  );
}
