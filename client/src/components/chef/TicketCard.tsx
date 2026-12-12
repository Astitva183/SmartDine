import {
  AlertTriangle,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Flame,
  Printer,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  SMARTDINE_CONFIG,
  isProtectedModifier,
  type MenuItem,
  type TicketItemStatus,
} from '@smartdine/shared';
import type { ChefTicket, ChefTicketItem } from '../../types/chef';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';

interface TicketCardProps {
  ticket: ChefTicket;
  nowMs: number;
  menuById: Map<string, MenuItem>;
  onUpdateItemStatus: (ticketId: string, itemId: string, status: TicketItemStatus) => void;
  onAcknowledgeRemoval: (ticketId: string, itemId: string) => void;
  onMarkItemUnavailableForAll: (menuItemId: string) => void;
  onReadyAll: (ticketId: string) => void;
  onCloseTicket: (ticketId: string) => void;
  onPrintTicket: (ticket: ChefTicket) => void;
}

function formatElapsed(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getTimerUrgency(elapsedMs: number) {
  const mins = elapsedMs / 60000;
  const { amberAfterMinutes, redAfterMinutes } = SMARTDINE_CONFIG.ticketTimerThresholds;

  if (mins >= redAfterMinutes) {
    return {
      label: 'Late',
      badgeTone: 'brick' as const,
      borderClass: 'border-[#B94A48]',
      accentClass: 'bg-[#B94A48]',
      Icon: AlertTriangle,
    };
  }
  if (mins >= amberAfterMinutes) {
    return {
      label: 'Getting long',
      badgeTone: 'terracotta' as const,
      borderClass: 'border-[#D97745]',
      accentClass: 'bg-[#D97745]',
      Icon: Clock,
    };
  }
  return {
    label: 'On time',
    badgeTone: 'neutral' as const,
    borderClass: 'border-[#4F4B42]',
    accentClass: 'bg-[#4F4B42]',
    Icon: Clock,
  };
}

function itemHasProtectedModifier(item: ChefTicketItem): boolean {
  return item.modifiers.some((mod) => isProtectedModifier(mod));
}

export function TicketCard({
  ticket,
  nowMs,
  menuById,
  onUpdateItemStatus,
  onAcknowledgeRemoval,
  onMarkItemUnavailableForAll,
  onReadyAll,
  onCloseTicket,
  onPrintTicket,
}: TicketCardProps) {
  const elapsedMs = nowMs - ticket.createdAtMs;
  const urgency = getTimerUrgency(elapsedMs);
  const visibleItems = ticket.items.filter((item) => !item.removalAcknowledged);

  const hasUnacknowledgedProtected = visibleItems.some(
    (item) =>
      item.itemStatus === 'new' &&
      item.changeMarker !== 'removed' &&
      itemHasProtectedModifier(item)
  );

  const activeItemsForReadyCheck = visibleItems.filter(
    (item) => item.itemStatus !== 'removed' && item.itemStatus !== 'cannot_make'
  );
  const allActiveItemsDone =
    activeItemsForReadyCheck.length > 0 &&
    activeItemsForReadyCheck.every((item) => item.itemStatus === 'ready');
  const noActiveItemsLeft = visibleItems.length > 0 && activeItemsForReadyCheck.length === 0;

  const isEditedTicket =
    ticket.revision > 1 ||
    ticket.hasUnacknowledgedChanges ||
    visibleItems.some((i) => i.changeMarker !== 'none');

  const createdTimeLabel = new Date(ticket.createdAtMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <Card
      animateIn
      className={`flex h-full w-full flex-col justify-between overflow-hidden border-2 ${urgency.borderClass}`}
    >
      <div>
        {/* Urgency perimeter bar */}
        <div className={`h-1.5 w-full ${urgency.accentClass}`} aria-hidden="true" />

        {/* Ticket Header (Symmetrical 2-row layout) */}
        <div className="border-b border-[#4F4B42] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="sd-heading text-3xl font-extrabold tracking-tight text-[#F5F0E7] tabular-nums">
                Table {ticket.tableNumber}
              </span>
              <Badge tone="muted">Rev {ticket.revision}</Badge>
            </div>

            <Badge tone={urgency.badgeTone} className="px-3 py-1.5 text-xs sm:text-sm">
              <urgency.Icon className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">{formatElapsed(elapsedMs)}</span>
              <span>· {urgency.label}</span>
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-[#C8C1B4]">
                Waiter: <span className="font-semibold text-[#F5F0E7]">{ticket.waiterName}</span>
                <span className="mx-1.5 text-[#5B564C]">·</span>
                <span className="tabular-nums">{createdTimeLabel}</span>
              </p>
              {isEditedTicket && <Badge tone="terracotta">CHANGED</Badge>}
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => onPrintTicket(ticket)}
              aria-label={`Print ticket for Table ${ticket.tableNumber}`}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </Button>
          </div>
        </div>

        {/* Ticket Items */}
        <ul className="divide-y divide-[#4F4B42]">
          {visibleItems.map((item) => {
            const dish = menuById.get(item.menuItemId);
            const dishName = dish?.name ?? item.menuItemId;
            const isRemoved = item.itemStatus === 'removed' || item.changeMarker === 'removed';
            const hasProtected = itemHasProtectedModifier(item);
            const needsProtectedAck = hasProtected && item.itemStatus === 'new' && !isRemoved;
            const isReady = item.itemStatus === 'ready';
            const isCannotMake = item.itemStatus === 'cannot_make';

            return (
              <li
                key={item.id}
                className={`p-5 transition-colors ${
                  isRemoved
                    ? 'bg-[#2A2823] opacity-75'
                    : isReady
                    ? 'bg-[#43866B]/15'
                    : isCannotMake
                    ? 'bg-[#B94A48]/15'
                    : 'bg-[#33312B]'
                }`}
              >
                {/* Line Change / Status Badges */}
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {item.changeMarker === 'new' && (
                    <Badge tone="sage">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>NEW</span>
                    </Badge>
                  )}
                  {item.changeMarker === 'changed' && (
                    <Badge tone="terracotta">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>CHANGED{item.changeNote ? ` · ${item.changeNote}` : ''}</span>
                    </Badge>
                  )}
                  {isRemoved && (
                    <Badge tone="muted">
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>REMOVED</span>
                    </Badge>
                  )}
                  {item.itemStatus === 'acknowledged' && (
                    <Badge tone="sage">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Got it</span>
                    </Badge>
                  )}
                  {item.itemStatus === 'preparing' && (
                    <Badge tone="terracotta">
                      <Flame className="h-3 w-3" aria-hidden="true" />
                      <span>Preparing</span>
                    </Badge>
                  )}
                  {item.itemStatus === 'ready' && (
                    <Badge tone="sage">
                      <CheckCheck className="h-3 w-3" aria-hidden="true" />
                      <span>Ready</span>
                    </Badge>
                  )}
                  {item.itemStatus === 'cannot_make' && (
                    <Badge tone="brick">
                      <Ban className="h-3 w-3" aria-hidden="true" />
                      <span>Can&apos;t do</span>
                    </Badge>
                  )}
                </div>

                {/* Large Quantity + Dish Name (readable from 2m) */}
                <div className="flex items-baseline gap-3">
                  <span
                    className={`sd-heading text-3xl font-extrabold tabular-nums ${
                      isRemoved ? 'text-[#C8C1B4] line-through' : 'text-[#D97745]'
                    }`}
                  >
                    {item.quantity}×
                  </span>
                  <h3
                    className={`sd-heading text-2xl font-extrabold leading-snug ${
                      isRemoved ? 'text-[#C8C1B4] line-through' : 'text-[#F5F0E7]'
                    }`}
                  >
                    {dishName}
                  </h3>
                </div>

                {/* Distinct modifier instruction band in bold Brick Red chips */}
                {item.modifiers.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-[#4F4B42] bg-[#24231F]/65 p-2.5">
                    {item.modifiers.map((mod) => (
                      <Chip key={mod} label={mod} size="lg" />
                    ))}
                  </div>
                )}

                {/* Protected modifier relay requirement */}
                {needsProtectedAck && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#B94A48] bg-[#B94A48]/20 px-3 py-1.5 text-xs font-bold text-[#F5F0E7]">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#F6B8B7]" aria-hidden="true" />
                    <span>
                      Dietary instruction relayed — tap &ldquo;Got it&rdquo; or &ldquo;Can&apos;t
                      do&rdquo; before preparing.
                    </span>
                  </p>
                )}

                {/* Removed line acknowledgement */}
                {isRemoved ? (
                  <div className="mt-4">
                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => onAcknowledgeRemoval(ticket.id, item.id)}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Acknowledge Removal</span>
                    </Button>
                  </div>
                ) : (
                  /* Item Action Buttons */
                  <div className="mt-4 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant={item.itemStatus === 'acknowledged' && item.changeMarker !== 'changed' ? 'success' : 'secondary'}
                        onClick={() => onUpdateItemStatus(ticket.id, item.id, 'acknowledged')}
                        disabled={(item.itemStatus === 'acknowledged' && item.changeMarker !== 'changed') || isReady}
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Got it</span>
                      </Button>

                      <Button
                        variant={isCannotMake ? 'danger' : 'ghost'}
                        onClick={() => onUpdateItemStatus(ticket.id, item.id, 'cannot_make')}
                        disabled={isCannotMake || isReady}
                      >
                        <Ban className="h-4 w-4" aria-hidden="true" />
                        <span>Can&apos;t do</span>
                      </Button>

                      <Button
                        variant={item.itemStatus === 'preparing' ? 'primary' : 'secondary'}
                        onClick={() => onUpdateItemStatus(ticket.id, item.id, 'preparing')}
                        disabled={needsProtectedAck || item.itemStatus === 'preparing' || isReady || isCannotMake}
                      >
                        <Flame className="h-4 w-4" aria-hidden="true" />
                        <span>Preparing</span>
                      </Button>

                      <Button
                        variant={isReady ? 'success' : 'secondary'}
                        onClick={() => onUpdateItemStatus(ticket.id, item.id, 'ready')}
                        disabled={needsProtectedAck || isReady || isCannotMake}
                      >
                        <CheckCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Ready</span>
                      </Button>
                    </div>

                    {/* Optional extra button when chef taps Can't do */}
                    {isCannotMake && dish && (
                      <Button
                        variant="danger"
                        className="w-full"
                        disabled={!dish.available}
                        onClick={() => onMarkItemUnavailableForAll(dish.id)}
                      >
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {dish.available
                            ? 'Also mark unavailable for everyone'
                            : `${dish.name} is now unavailable`}
                        </span>
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Ticket-level Ready All / Close Ready or Cancelled Ticket Actions */}
      <div className="space-y-2 border-t border-[#4F4B42] bg-[#2C2A25] p-4">
        <Button
          variant="success"
          size="lg"
          className="w-full"
          disabled={hasUnacknowledgedProtected || allActiveItemsDone || noActiveItemsLeft}
          onClick={() => onReadyAll(ticket.id)}
        >
          <CheckCheck className="h-5 w-5" aria-hidden="true" />
          <span>
            {allActiveItemsDone
              ? 'Ticket Ready'
              : noActiveItemsLeft
              ? 'No Cookable Items Left'
              : hasUnacknowledgedProtected
              ? 'Acknowledge Dietary Items First'
              : 'Ready all'}
          </span>
        </Button>
        {(allActiveItemsDone || noActiveItemsLeft) && (
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onCloseTicket(ticket.id)}
          >
            <span>{allActiveItemsDone ? 'Clear Served Ticket' : 'Clear Ticket'}</span>
          </Button>
        )}
      </div>
    </Card>
  );
}
