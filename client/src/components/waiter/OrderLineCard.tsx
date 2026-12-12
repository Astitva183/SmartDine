import {
  AlertCircle,
  Ban,
  Check,
  ChefHat,
  Flame,
  Minus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG, type MenuItem, type TicketItemStatus } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { WaiterOrderLine } from '../../types/waiter';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';

interface OrderLineCardProps {
  line: WaiterOrderLine;
  menuItem: MenuItem;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemoveLine: () => void;
  onRemoveModifier: (modifier: string) => void;
  onOpenModifierPicker: () => void;
}

function getKitchenBadge(status: TicketItemStatus) {
  switch (status) {
    case 'acknowledged':
      return {
        label: 'Got it',
        tone: 'sage' as const,
        Icon: Check,
      };
    case 'preparing':
      return {
        label: 'Already started',
        tone: 'terracotta' as const,
        Icon: Flame,
      };
    case 'ready':
      return {
        label: 'Ready',
        tone: 'sage' as const,
        Icon: ChefHat,
      };
    case 'cannot_make':
      return {
        label: "Can't do",
        tone: 'brick' as const,
        Icon: Ban,
      };
    default:
      return null;
  }
}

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
    !isRemoved && !isCannotMake && !menuItem.available && line.itemStatus === 'new' && line.changeMarker === 'none';
  const kitchenBadge = getKitchenBadge(line.itemStatus);

  const borderOverride = isRemoved
    ? 'border-[#D8CFC0] bg-[#EFE9DD] opacity-75'
    : isCannotMake || isDraftUnavailable
    ? 'border-[#B94A48] bg-[#F9E8E8]/55'
    : line.changeMarker === 'changed'
    ? 'border-[#D97745]'
    : line.changeMarker === 'new'
    ? 'border-[#43866B]'
    : '';

  return (
    <Card surface="light" animateIn className={`p-4 ${borderOverride}`}>
      {/* Post-send change markers, kitchen response, or unavailability badges */}
      {(line.changeMarker !== 'none' || kitchenBadge || isDraftUnavailable) && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {line.changeMarker === 'new' && (
            <Badge surface="light" tone="sage">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>New</span>
            </Badge>
          )}
          {line.changeMarker === 'changed' && (
            <Badge surface="light" tone="terracotta">
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              <span>Changed{line.changeNote ? ` · ${line.changeNote}` : ''}</span>
            </Badge>
          )}
          {isRemoved && (
            <Badge surface="light" tone="muted">
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Removed</span>
            </Badge>
          )}
          {kitchenBadge && !isRemoved && (
            <Badge surface="light" tone={kitchenBadge.tone}>
              <kitchenBadge.Icon className="h-3 w-3" aria-hidden="true" />
              <span>{kitchenBadge.label}</span>
            </Badge>
          )}
          {isDraftUnavailable && (
            <Badge surface="light" tone="brick">
              <Ban className="h-3 w-3" aria-hidden="true" />
              <span>Unavailable</span>
            </Badge>
          )}
        </div>
      )}

      {/* Symmetrical POS Grid: Item | Quantity | Remove */}
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 sm:gap-3">
        <div className="min-w-0">
          <h3
            className={`sd-heading text-lg font-extrabold leading-snug ${
              isRemoved ? 'text-[#5E5A50] line-through' : 'text-[#24231F]'
            }`}
          >
            {menuItem.name}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-[#5E5A50] tabular-nums">
            {SMARTDINE_CONFIG.currencySymbol}
            {menuItem.price * line.quantity} · {menuItem.category}
          </p>
        </div>

        {/* Quantity Controls (48px+ targets) */}
        <div
          className="flex items-center gap-1.5 rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-1"
          role="group"
          aria-label={`Quantity for ${menuItem.name}`}
        >
          <motion.button
            type="button"
            whileTap={isRemoved ? undefined : { scale: 0.92 }}
            transition={SD_MOTION.micro}
            onClick={onDecrement}
            disabled={isRemoved}
            aria-label={`Decrease ${menuItem.name} quantity`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#FDFBF7] text-[#24231F] shadow-2xs hover:bg-[#EDE5D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </motion.button>

          <span className="sd-heading min-w-8 text-center text-lg font-extrabold tabular-nums text-[#24231F]">
            {line.quantity}
          </span>

          <motion.button
            type="button"
            whileTap={isRemoved ? undefined : { scale: 0.92 }}
            transition={SD_MOTION.micro}
            onClick={onIncrement}
            disabled={isRemoved}
            aria-label={`Increase ${menuItem.name} quantity`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#FDFBF7] text-[#24231F] shadow-2xs hover:bg-[#EDE5D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </motion.button>
        </div>

        {/* Remove (trash) button */}
        <motion.button
          type="button"
          whileTap={isRemoved ? undefined : { scale: 0.94 }}
          transition={SD_MOTION.micro}
          onClick={onRemoveLine}
          disabled={isRemoved}
          aria-label={`Remove ${menuItem.name}`}
          className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2DACD] bg-[#F5F0E7] text-[#5E5A50] hover:border-[#B94A48] hover:bg-[#F9E8E8] hover:text-[#B94A48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] disabled:opacity-35"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        </motion.button>
      </div>

      {/* Clear callout when kitchen marked Can't do or item unavailable */}
      {(isCannotMake || isDraftUnavailable) && (
        <div
          role="alert"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#B94A48]/40 bg-[#F9E8E8] px-3 py-2 text-xs font-semibold text-[#6B2321]"
        >
          <span>
            {isCannotMake
              ? "Kitchen can't make this dish — remove it or pick an alternative."
              : 'Marked unavailable by kitchen — remove before sending.'}
          </span>
          <button
            type="button"
            onClick={onRemoveLine}
            className="shrink-0 rounded-lg bg-[#B94A48] px-2.5 py-1 text-xs font-bold text-[#F5F0E7] hover:bg-[#9D3B39]"
          >
            Remove
          </button>
        </div>
      )}

      {/* Modifiers row: always-visible Brick Red chips + "+ modifier" control */}
      {!isRemoved && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E2DACD] pt-3">
          {line.modifiers.map((mod) => (
            <Chip
              key={mod}
              label={mod}
              size="md"
              onRemove={() => onRemoveModifier(mod)}
            />
          ))}

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SD_MOTION.micro}
            onClick={onOpenModifierPicker}
            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-dashed border-[#C8BFA8] bg-[#F5F0E7] px-3 text-xs font-bold text-[#24231F] hover:border-[#D97745] hover:bg-[#F7E8DF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
          >
            <Plus className="h-3.5 w-3.5 text-[#D97745]" aria-hidden="true" />
            <span>modifier</span>
          </motion.button>
        </div>
      )}
    </Card>
  );
}
