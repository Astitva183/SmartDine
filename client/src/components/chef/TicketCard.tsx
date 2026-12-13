import { useMemo } from 'react';
import { AlertTriangle, Ban, Check, CheckCheck, Flame, Printer, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SMARTDINE_CONFIG, isProtectedModifier, type MenuItem, type TicketItemStatus } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { ChefTicket, ChefTicketItem } from '../../types/chef';
import { Badge } from '../ui/Badge';
import { Chip } from '../ui/Chip';
import { DishPhoto } from '../ui/DishPhoto';

interface TicketCardProps {
  ticket: ChefTicket;
  nowMs: number;
  menuById: Map<string, MenuItem>;
  busyItemIds?: Set<string>;
  isTicketBusy?: boolean;
  onUpdateItemStatus: (ticketId: string, itemId: string, status: TicketItemStatus) => void;
  onAcknowledgeRemoval: (ticketId: string, itemId: string) => void;
  onMarkItemUnavailableForAll: (menuItemId: string) => void;
  onReadyAll: (ticketId: string) => void;
  onCloseTicket: (ticketId: string) => void;
  onPrintTicket: (ticket: ChefTicket) => void;
}

function formatElapsed(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  return `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
}

type Urgency = 'ok' | 'long' | 'late';

function getUrgency(elapsedMs: number): Urgency {
  const mins = elapsedMs / 60000;
  const { amberAfterMinutes, redAfterMinutes } = SMARTDINE_CONFIG.ticketTimerThresholds;
  if (mins >= redAfterMinutes) return 'late';
  if (mins >= amberAfterMinutes) return 'long';
  return 'ok';
}

const URGENCY_BAND: Record<Urgency, { band: string; label: string }> = {
  ok: { band: 'bg-steel-2 text-ink', label: 'On time' },
  long: { band: 'bg-turmeric text-ink', label: 'Getting long' },
  late: { band: 'bg-kumkum text-white', label: 'Late' },
};

const itemHasProtectedModifier = (item: ChefTicketItem) =>
  item.modifiers.some((mod) => isProtectedModifier(mod));

/** Status action on the paper slip. Filled when it is the item's current state. */
function SlipAction({
  label,
  Icon,
  onClick,
  disabled,
  active,
  tone,
}: {
  label: string;
  Icon: typeof Check;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  tone: 'leaf' | 'turmeric' | 'kumkum' | 'ink';
}) {
  const activeTone = {
    leaf: 'bg-leaf text-white ring-leaf',
    turmeric: 'bg-turmeric text-ink ring-turmeric-deep',
    kumkum: 'bg-kumkum text-white ring-kumkum',
    ink: 'bg-ink text-steel ring-ink',
  }[tone];
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={SD_MOTION.micro}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-[1.02rem] font-semibold ring-1 ring-inset transition-colors ${
        active
          ? `${activeTone} disabled:opacity-100`
          : 'bg-paper text-ink ring-steel-3 hover:ring-ink-3 disabled:opacity-35'
      } disabled:cursor-not-allowed`}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      <span>{label}</span>
    </motion.button>
  );
}

export function TicketCard({
  ticket,
  nowMs,
  menuById,
  busyItemIds,
  isTicketBusy = false,
  onUpdateItemStatus,
  onAcknowledgeRemoval,
  onMarkItemUnavailableForAll,
  onReadyAll,
  onCloseTicket,
  onPrintTicket,
}: TicketCardProps) {
  const visibleItems = ticket.items.filter((item) => !item.removalAcknowledged);

  const hasUnacknowledgedProtected = visibleItems.some(
    (item) => item.itemStatus === 'new' && item.changeMarker !== 'removed' && itemHasProtectedModifier(item)
  );
  const cookable = visibleItems.filter(
    (item) => item.itemStatus !== 'removed' && item.itemStatus !== 'cannot_make'
  );
  const allActiveItemsDone = cookable.length > 0 && cookable.every((item) => item.itemStatus === 'ready');
  const noActiveItemsLeft = ticket.items.length > 0 && cookable.length === 0;
  const isFinished = allActiveItemsDone || noActiveItemsLeft;
  // Freeze prep elapsed timer and stop escalating to amber/red once all cookable items are complete
  const effectiveNowMs = isFinished ? Math.max(ticket.createdAtMs, ticket.updatedAtMs) : nowMs;
  const elapsedMs = Math.max(0, effectiveNowMs - ticket.createdAtMs);
  const urgency: Urgency = isFinished ? 'ok' : getUrgency(elapsedMs);
  const band = URGENCY_BAND[urgency];
  const bandStatusLabel = allActiveItemsDone
    ? 'All ready'
    : noActiveItemsLeft
      ? 'No items left'
      : band.label;
  const isEditedTicket =
    ticket.revision > 1 || ticket.hasUnacknowledgedChanges || visibleItems.some((i) => i.changeMarker !== 'none');

  const createdTimeLabel = useMemo(
    () =>
      new Date(ticket.createdAtMs).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      }),
    [ticket.createdAtMs]
  );

  return (
    <div className="relative px-3 pt-1.5">
      {/* Rail segment: neighbouring slips' segments join into one continuous rail */}
      <div className="steel-brushed absolute inset-x-0 top-0 h-3 shadow-[0_3px_6px_rgba(0,0,0,0.35)]" aria-hidden="true" />

      <motion.article
        aria-label={`Ticket for Table ${ticket.tableNumber}`}
        initial={{ opacity: 0, rotate: -7, y: -24 }}
        animate={{ opacity: 1, rotate: 0, y: 0 }}
        exit={{ opacity: 0, y: 80, rotate: 5, transition: { duration: 0.35, ease: [0.5, 0, 0.75, 0] } }}
        transition={SD_MOTION.swing}
        style={{ transformOrigin: '50% 0%', filter: 'drop-shadow(0 12px 14px rgba(6, 20, 13, 0.45))' }}
        className="relative"
      >
        {/* Bulldog clip holding the slip to the rail */}
        <div
          className="steel-brushed absolute top-[-6px] left-1/2 z-10 h-6 w-16 -translate-x-1/2 rounded-b-md rounded-t-sm shadow-[0_2px_4px_rgba(0,0,0,0.4)]"
          aria-hidden="true"
        />

        <div className="perforated relative bg-paper pb-5 text-ink">
          {/* Timer band: colour carries the urgency, readable from across the pass */}
          <div className={`flex items-center justify-between gap-3 px-5 pt-6 pb-3 ${band.band}`}>
            <h2 className="font-wide text-[2rem] leading-none font-bold tnum">Table {ticket.tableNumber}</h2>
            <div className="text-right">
              <p
                className={`font-wide text-[1.6rem] leading-none font-bold tnum ${
                  urgency === 'late' ? 'animate-pulse' : ''
                }`}
              >
                {formatElapsed(elapsedMs)}
              </p>
              <p className="mt-0.5 text-sm font-medium opacity-80">{bandStatusLabel}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-dashed border-steel-3 px-5 py-3 text-ink-2">
            <span>
              {ticket.waiterName}, {createdTimeLabel}
            </span>
            <Badge surface="light" tone="muted">
              Rev {ticket.revision}
            </Badge>
            {isEditedTicket && (
              <Badge surface="light" tone="turmeric">
                Changed
              </Badge>
            )}
            <button
              type="button"
              onClick={() => onPrintTicket(ticket)}
              aria-label={`Print ticket for Table ${ticket.tableNumber}`}
              className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-2 hover:bg-steel"
            >
              <Printer className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <ul>
            <AnimatePresence initial={false}>
              {visibleItems.map((item) => {
                const dish = menuById.get(item.menuItemId);
                const dishName = dish?.name ?? item.menuItemId;
                const isRemoved = item.itemStatus === 'removed' || item.changeMarker === 'removed';
                const needsProtectedAck = itemHasProtectedModifier(item) && item.itemStatus === 'new' && !isRemoved;
                const isReady = item.itemStatus === 'ready';
                const isCannotMake = item.itemStatus === 'cannot_make';
                const isAcked = item.itemStatus === 'acknowledged' && item.changeMarker !== 'changed';
                const isItemBusy = isTicketBusy || Boolean(busyItemIds?.has(item.id));

                return (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={SD_MOTION.card}
                    className={`relative overflow-hidden border-b border-dashed border-steel-3 px-5 py-4 last:border-b-0 ${
                      needsProtectedAck ? 'bg-kumkum-tint/70' : isCannotMake ? 'bg-steel' : ''
                    }`}
                  >
                    {item.changeMarker !== 'none' && (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {item.changeMarker === 'new' && (
                          <Badge surface="light" tone="leaf">
                            New
                          </Badge>
                        )}
                        {item.changeMarker === 'changed' && (
                          <Badge surface="light" tone="turmeric">
                            Changed
                            {item.changeNote && <span className="font-normal">({item.changeNote})</span>}
                          </Badge>
                        )}
                        {isRemoved && (
                          <Badge surface="light" tone="muted">
                            Removed
                          </Badge>
                        )}
                      </div>
                    )}

                    <div className={`flex items-center gap-3 ${isReady ? 'pr-28' : ''}`}>
                      <DishPhoto
                        menuItemId={item.menuItemId}
                        name={dishName}
                        size="md"
                        pop={item.changeMarker !== 'none' && !isRemoved}
                        muted={isRemoved || isCannotMake}
                      />
                      <div className="flex min-w-0 items-baseline gap-3">
                      <span
                        className={`font-wide text-[2rem] leading-none font-bold tnum ${
                          isRemoved || isCannotMake ? 'text-ink-3 line-through' : 'text-ink'
                        }`}
                      >
                        {item.quantity}
                        <span className="text-ink-3">×</span>
                      </span>
                      <h3
                        className={`font-cond text-[1.75rem] leading-[1.05] font-bold ${
                          isRemoved || isCannotMake ? 'text-ink-3 line-through decoration-2' : 'text-ink'
                        }`}
                      >
                        {dishName}
                      </h3>
                      </div>
                    </div>

                    {/* Rubber "Ready" stamp lands on the item when the chef marks it ready */}
                    <AnimatePresence>
                      {isReady && (
                        <motion.span
                          key="stamp"
                          aria-hidden="true"
                          initial={{ scale: 2.2, opacity: 0, rotate: -24 }}
                          animate={{ scale: 1, opacity: 1, rotate: -12 }}
                          exit={{ opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 600, damping: 22 }}
                          className="pointer-events-none absolute top-3 right-4 rounded-md border-[3px] border-leaf px-2.5 py-0.5 font-wide text-2xl font-bold text-leaf opacity-90"
                        >
                          Ready
                        </motion.span>
                      )}
                    </AnimatePresence>

                    {item.modifiers.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {item.modifiers.map((mod) => (
                          <Chip key={mod} label={mod} size="lg" />
                        ))}
                      </div>
                    )}

                    {needsProtectedAck && (
                      <p className="mt-3 flex items-start gap-2 font-semibold text-kumkum-deep">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                        <span>
                          Dietary instruction relayed. Tap &ldquo;Got it&rdquo; or &ldquo;Can&apos;t do&rdquo; before
                          cooking.
                        </span>
                      </p>
                    )}

                    {isReady ? null : isRemoved ? (
                      <button
                        type="button"
                        disabled={isItemBusy}
                        onClick={() => onAcknowledgeRemoval(ticket.id, item.id)}
                        className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink font-semibold text-steel hover:bg-leaf-deep disabled:opacity-45"
                      >
                        <Check className="h-5 w-5" aria-hidden="true" />
                        Acknowledge removal
                      </button>
                    ) : (
                      <div className="mt-3.5 grid grid-cols-2 gap-2">
                        <SlipAction
                          label="Got it"
                          Icon={Check}
                          tone="leaf"
                          active={isAcked}
                          disabled={isItemBusy || isAcked || isReady}
                          onClick={() => onUpdateItemStatus(ticket.id, item.id, 'acknowledged')}
                        />
                        <SlipAction
                          label="Preparing"
                          Icon={Flame}
                          tone="turmeric"
                          active={item.itemStatus === 'preparing'}
                          disabled={isItemBusy || needsProtectedAck || item.itemStatus === 'preparing' || isReady || isCannotMake}
                          onClick={() => onUpdateItemStatus(ticket.id, item.id, 'preparing')}
                        />
                        <SlipAction
                          label="Ready"
                          Icon={CheckCheck}
                          tone="leaf"
                          active={isReady}
                          disabled={isItemBusy || needsProtectedAck || isReady || isCannotMake}
                          onClick={() => onUpdateItemStatus(ticket.id, item.id, 'ready')}
                        />
                        <SlipAction
                          label="Can't do"
                          Icon={Ban}
                          tone="kumkum"
                          active={isCannotMake}
                          disabled={isItemBusy || isCannotMake || isReady}
                          onClick={() => onUpdateItemStatus(ticket.id, item.id, 'cannot_make')}
                        />
                        {isCannotMake && dish && (
                          <button
                            type="button"
                            disabled={isItemBusy || !dish.available}
                            onClick={() => onMarkItemUnavailableForAll(dish.id)}
                            className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 font-semibold text-kumkum-deep ring-1 ring-inset ring-kumkum/40 hover:bg-kumkum-tint disabled:opacity-60"
                          >
                            <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />
                            {dish.available
                              ? 'Also mark unavailable for everyone'
                              : `${dish.name} is now off for everyone`}
                          </button>
                        )}
                      </div>
                    )}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>

          <div className="space-y-2 px-5 pt-2">
            <motion.button
              type="button"
              disabled={isTicketBusy || hasUnacknowledgedProtected || allActiveItemsDone || noActiveItemsLeft}
              onClick={() => onReadyAll(ticket.id)}
              whileTap={{ scale: 0.97 }}
              className={`inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-semibold transition-colors ${
                allActiveItemsDone
                  ? 'bg-leaf-tint text-leaf-deep'
                  : hasUnacknowledgedProtected || noActiveItemsLeft
                    ? 'bg-steel text-ink-3'
                    : 'bg-leaf text-white hover:bg-leaf-deep'
              } disabled:cursor-not-allowed`}
            >
              {hasUnacknowledgedProtected && !allActiveItemsDone && !noActiveItemsLeft ? (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              ) : (
                <CheckCheck className="h-5 w-5" aria-hidden="true" />
              )}
              {allActiveItemsDone
                ? 'Ticket ready'
                : noActiveItemsLeft
                  ? 'Nothing left to cook'
                  : hasUnacknowledgedProtected
                    ? 'Confirm dietary items first'
                    : 'Ready all'}
            </motion.button>
            {(allActiveItemsDone || noActiveItemsLeft) && (
              <motion.button
                type="button"
                disabled={isTicketBusy}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={() => onCloseTicket(ticket.id)}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-ink font-semibold text-steel hover:bg-leaf-deep disabled:opacity-50"
              >
                {allActiveItemsDone ? 'Served, clear ticket' : 'Clear ticket'}
              </motion.button>
            )}
          </div>
        </div>
      </motion.article>
    </div>
  );
}
