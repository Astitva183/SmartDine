import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ClipboardCheck, RefreshCw } from 'lucide-react';
import type { MenuItem, TicketEvent, TicketItemStatus, TicketWithItems } from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import {
  closeTicket,
  readyAllTicketItems,
  updateMenuAvailability,
  updateTicketItemStatus,
} from '../lib/api';
import { playKitchenChime } from '../lib/kitchenSound';
import { useRealtimeSync } from '../lib/realtime';
import type { ChefTab, ChefTicket, ChefTicketItem } from '../types/chef';
import { ChefHeader } from '../components/chef/ChefHeader';
import { TicketCard } from '../components/chef/TicketCard';
import { ChefMenuTab } from '../components/chef/ChefMenuTab';
import { PrintTicketModal } from '../components/chef/PrintTicketModal';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Notification, type NotificationTone } from '../components/ui/Notification';
import { SkeletonBlock } from '../components/ui/Skeleton';

interface ChefBanner {
  id: string;
  tone: NotificationTone;
  title: string;
  description?: string;
}

function mapTicketWithItemsToChef(ticket: TicketWithItems): ChefTicket {
  const items: ChefTicketItem[] = ticket.items.map((item) => {
    const isRemoved = item.item_status === 'removed';
    const changeMarker = isRemoved
      ? 'removed'
      : item.is_changed
      ? item.change_note === 'New item'
        ? 'new'
        : 'changed'
      : 'none';

    return {
      id: item.id,
      menuItemId: item.menu_item_id,
      quantity: item.quantity,
      modifiers: item.modifiers,
      itemStatus: item.item_status,
      changeMarker,
      changeNote: item.change_note,
      removalAcknowledged: isRemoved && !item.is_changed,
    };
  });

  const hasUnacknowledgedChanges = items.some(
    (i) =>
      i.changeMarker === 'new' ||
      i.changeMarker === 'changed' ||
      (i.changeMarker === 'removed' && !i.removalAcknowledged)
  );

  return {
    id: ticket.id,
    tableNumber: ticket.table_number,
    waiterName: ticket.waiter_name,
    status: ticket.status,
    revision: ticket.revision,
    createdAtMs: new Date(ticket.created_at).getTime(),
    updatedAtMs: new Date(ticket.updated_at).getTime(),
    hasUnacknowledgedChanges,
    items,
  };
}

export function ChefPage() {
  const [activeTab, setActiveTab] = useState<ChefTab>('tickets');
  const [ticketFilter, setTicketFilter] = useState<'all' | 'pending' | 'preparing' | 'ready' | 'changed'>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [printTicket, setPrintTicket] = useState<ChefTicket | null>(null);
  const [banner, setBanner] = useState<ChefBanner | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const seenTicketIdsRef = useRef<Set<string>>(new Set());
  const initialSyncedRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(isMuted);
  const latestTicketsRef = useRef<TicketWithItems[]>([]);
  const latestMenuByIdRef = useRef<Map<string, MenuItem>>(new Map());
  isMutedRef.current = isMuted;

  const handleTicketEvent = useCallback((event: TicketEvent) => {
    if (event.type !== 'already_started') return;
    const ticket = latestTicketsRef.current.find((t) => t.id === event.ticket_id);
    const item = ticket?.items.find((i) => i.id === event.ticket_item_id);
    const dishName = item
      ? latestMenuByIdRef.current.get(item.menu_item_id)?.name ?? item.menu_item_id
      : 'an active item';

    playKitchenChime(isMutedRef.current);
    setBanner({
      id: `started-${event.id}`,
      tone: 'brick',
      title: ticket
        ? `Urgent: Waiter edited STARTED item on Table ${ticket.table_number}`
        : 'Urgent: Waiter edited a STARTED item',
      description: `${dishName} was already Preparing — tap "Got it" or "Can't do".`,
    });
  }, []);

  const handleTicketsUpdated = useCallback(
    (nextTickets: TicketWithItems[], prevTickets: TicketWithItems[]) => {
      if (!initialSyncedRef.current) {
        for (const t of nextTickets) {
          seenTicketIdsRef.current.add(t.id);
        }
        initialSyncedRef.current = true;
        return;
      }

      const prevById = new Map(prevTickets.map((t) => [t.id, t]));
      for (const ticket of nextTickets) {
        if (!seenTicketIdsRef.current.has(ticket.id)) {
          seenTicketIdsRef.current.add(ticket.id);
          playKitchenChime(isMutedRef.current);
          setBanner({
            id: `new-${ticket.id}`,
            tone: 'sage',
            title: `New ticket: Table ${ticket.table_number}`,
            description: `Waiter ${ticket.waiter_name} · ${ticket.items.length} items`,
          });
        } else {
          const prev = prevById.get(ticket.id);
          if (prev && ticket.revision > prev.revision) {
            playKitchenChime(isMutedRef.current);
            const prevItemsMap = new Map(prev.items.map((i) => [i.id, i]));
            const touchedStartedItem = ticket.items.find((item) => {
              const oldItem = prevItemsMap.get(item.id);
              return (
                oldItem?.item_status === 'preparing' &&
                (item.is_changed ||
                  item.item_status === 'removed' ||
                  oldItem.quantity !== item.quantity ||
                  oldItem.modifiers.join('|') !== item.modifiers.join('|'))
              );
            });

            if (touchedStartedItem) {
              const dishName =
                latestMenuByIdRef.current.get(touchedStartedItem.menu_item_id)?.name ??
                touchedStartedItem.menu_item_id;
              setBanner({
                id: `started-rev-${ticket.id}-${ticket.revision}`,
                tone: 'brick',
                title: `Table ${ticket.table_number}: Waiter asked about STARTED ${dishName}`,
                description:
                  touchedStartedItem.change_note ??
                  'Tap "Got it", "Acknowledge Removal", or "Can\'t do".',
              });
            } else {
              setBanner({
                id: `rev-${ticket.id}-${ticket.revision}`,
                tone: 'terracotta',
                title: `Table ${ticket.table_number} updated (Rev ${ticket.revision})`,
                description: 'Check NEW / CHANGED / REMOVED item badges.',
              });
            }
          }
        }
      }
    },
    []
  );

  const {
    menu,
    tickets,
    loading,
    error,
    connectionStatus,
    reload,
    refreshTickets,
    applyTicketLocally,
    applyMenuLocally,
  } = useRealtimeSync({
    channelName: 'smartdine-chef',
    onTicketsUpdated: handleTicketsUpdated,
    onTicketEvent: handleTicketEvent,
  });

  latestTicketsRef.current = tickets;

  // Live 1-second timer tick for kitchen ticket age badges
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const menuById = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const item of menu) map.set(item.id, item);
    return map;
  }, [menu]);
  latestMenuByIdRef.current = menuById;

  // Oldest tickets first, hiding closed tickets
  const orderedTickets = useMemo(() => {
    return tickets
      .filter((t) => t.status !== 'closed')
      .map(mapTicketWithItemsToChef)
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [tickets]);

  const unavailableCount = useMemo(
    () => menu.filter((item) => !item.available).length,
    [menu]
  );

  const dashboardCounts = useMemo(() => {
    let pending = 0;
    let preparing = 0;
    let ready = 0;
    let changed = 0;

    for (const t of orderedTickets) {
      if (t.status === 'ready') {
        ready += 1;
      } else if (t.items.some((i) => i.itemStatus === 'preparing')) {
        preparing += 1;
      } else {
        pending += 1;
      }
      if (t.hasUnacknowledgedChanges || t.revision > 1) {
        changed += 1;
      }
    }

    return {
      total: orderedTickets.length,
      pending,
      preparing,
      ready,
      changed,
    };
  }, [orderedTickets]);

  const visibleTickets = useMemo(() => {
    switch (ticketFilter) {
      case 'pending':
        return orderedTickets.filter(
          (t) => t.status !== 'ready' && !t.items.some((i) => i.itemStatus === 'preparing')
        );
      case 'preparing':
        return orderedTickets.filter(
          (t) => t.status !== 'ready' && t.items.some((i) => i.itemStatus === 'preparing')
        );
      case 'ready':
        return orderedTickets.filter((t) => t.status === 'ready');
      case 'changed':
        return orderedTickets.filter((t) => t.hasUnacknowledgedChanges || t.revision > 1);
      default:
        return orderedTickets;
    }
  }, [orderedTickets, ticketFilter]);

  const handleUpdateItemStatus = async (
    ticketId: string,
    itemId: string,
    nextStatus: TicketItemStatus
  ) => {
    setActionError(null);
    try {
      const updated = await updateTicketItemStatus(ticketId, itemId, {
        item_status: nextStatus,
      });
      applyTicketLocally(updated);

      if (nextStatus === 'cannot_make') {
        setBanner({
          id: String(Date.now()),
          tone: 'brick',
          title: 'Marked "Can\'t do" — Waiter alerted',
          description: 'You can also mark the dish unavailable for everyone below the item.',
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update item status');
    }
  };

  const handleAcknowledgeRemoval = async (ticketId: string, itemId: string) => {
    setActionError(null);
    try {
      const updated = await updateTicketItemStatus(ticketId, itemId, {
        item_status: 'removed',
        acknowledge_removal: true,
      });
      applyTicketLocally(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to acknowledge removal');
    }
  };

  const handleMarkUnavailableForAll = async (menuItemId: string) => {
    setActionError(null);
    try {
      const updatedItem = await updateMenuAvailability(menuItemId, false);
      applyMenuLocally(updatedItem);
      setBanner({
        id: String(Date.now()),
        tone: 'terracotta',
        title: `${updatedItem.name} marked unavailable for everyone`,
        description: 'Waiter phones and the Menu tab updated via Supabase Realtime.',
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update menu availability');
    }
  };

  const handleToggleMenuAvailability = async (menuItemId: string) => {
    setActionError(null);
    const target = menuById.get(menuItemId);
    if (!target) return;

    try {
      const updatedItem = await updateMenuAvailability(menuItemId, !target.available);
      applyMenuLocally(updatedItem);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to toggle availability');
    }
  };

  const handleReadyAll = async (ticketId: string) => {
    setActionError(null);
    try {
      const updated = await readyAllTicketItems(ticketId);
      applyTicketLocally(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark all items ready');
    }
  };

  const handleCloseTicket = async (ticketId: string) => {
    setActionError(null);
    try {
      await closeTicket(ticketId);
      await refreshTickets();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to clear ticket');
    }
  };

  const combinedError = actionError || error;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={SD_MOTION.page}
      className="sd-chef-theme min-h-screen flex flex-col"
    >
      <ChefHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeTicketCount={orderedTickets.length}
        unavailableMenuCount={unavailableCount}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((m) => !m)}
        connectionStatus={connectionStatus}
        onRefresh={() => void reload()}
      />

      <main className="flex-1 p-4 sm:p-6 space-y-5">
        {combinedError && (
          <div
            role="alert"
            className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 rounded-2xl border border-[#B94A48] bg-[#B94A48]/25 px-4 py-3 text-[#F5F0E7]"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#F6B8B7]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">Supabase Sync Issue</p>
                <p className="text-xs text-[#F5F0E7]/85">{combinedError}</p>
              </div>
            </div>
            <Button variant="secondary" onClick={() => void reload()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        )}

        {connectionStatus === 'offline' && (
          <div className="mx-auto max-w-[1600px]">
            <Notification
              tone="brick"
              title="Realtime disconnected — offline"
              description="Waiting for network connection to resume syncing with Supabase."
            />
          </div>
        )}

        <AnimatePresence>
          {banner && (
            <div className="mx-auto max-w-[1600px]">
              <Notification
                key={banner.id}
                tone={banner.tone}
                title={banner.title}
                description={banner.description}
                onDismiss={() => setBanner(null)}
              />
            </div>
          )}
        </AnimatePresence>

        {loading ? (
          <div
            aria-label="Loading kitchen board"
            className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3"
          >
            {[0, 1, 2].map((idx) => (
              <Card key={idx} className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <SkeletonBlock surface="dark" className="h-8 w-32" />
                  <SkeletonBlock surface="dark" className="h-7 w-28 rounded-full" />
                </div>
                <SkeletonBlock surface="dark" className="h-4 w-24" />
                <div className="space-y-3 border-t border-[#4F4B42] pt-4">
                  <SkeletonBlock surface="dark" className="h-7 w-48" />
                  <SkeletonBlock surface="dark" className="h-9 w-28" />
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <SkeletonBlock surface="dark" className="h-12" />
                    <SkeletonBlock surface="dark" className="h-12" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : activeTab === 'tickets' ? (
          orderedTickets.length === 0 ? (
            <Card className="mx-auto flex max-w-lg flex-col items-center border-dashed p-12 text-center">
              <ClipboardCheck className="h-12 w-12 text-[#43866B]" aria-hidden="true" />
              <h2 className="mt-4 text-2xl font-extrabold text-[#F5F0E7]">
                Kitchen Board Clear
              </h2>
              <p className="mt-2 text-sm text-[#C8C1B4]">
                Waiting for orders from the Waiter view. New tickets will appear automatically.
              </p>
            </Card>
          ) : (
            <div className="mx-auto max-w-[1600px] space-y-5">
              {/* Kitchen Command Summary & Queue Filters */}
              <div
                aria-label="Kitchen queue summary"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#4F4B42] bg-[#33312B] px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter tickets by status">
                  {(
                    [
                      { id: 'all', label: 'All Active', count: dashboardCounts.total },
                      { id: 'pending', label: 'Pending', count: dashboardCounts.pending },
                      { id: 'preparing', label: 'Preparing', count: dashboardCounts.preparing },
                      { id: 'ready', label: 'Ready', count: dashboardCounts.ready },
                      { id: 'changed', label: 'Updated', count: dashboardCounts.changed },
                    ] as const
                  ).map((pill) => {
                    const selected = ticketFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setTicketFilter(pill.id)}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                          selected
                            ? 'border-[#D97745] bg-[#D97745] text-[#24231F]'
                            : 'border-[#4F4B42] bg-[#24231F] text-[#F5F0E7] hover:bg-[#3D3A33]'
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                            selected
                              ? 'bg-[#24231F]/15 text-[#24231F]'
                              : 'bg-[#3D3A33] text-[#C8C1B4]'
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-xs font-semibold text-[#C8C1B4] tabular-nums">
                  {unavailableCount > 0
                    ? `${unavailableCount} menu ${unavailableCount === 1 ? 'dish' : 'dishes'} marked out`
                    : 'All menu dishes available'}
                </p>
              </div>

              {visibleTickets.length === 0 ? (
                <Card className="mx-auto flex max-w-md flex-col items-center border-dashed p-10 text-center">
                  <p className="sd-heading text-lg font-extrabold text-[#F5F0E7]">
                    No tickets in this filter
                  </p>
                  <p className="mt-1 text-xs text-[#C8C1B4]">
                    Switch back to All Active to view every open table.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={() => setTicketFilter('all')}
                  >
                    Show All Active ({orderedTickets.length})
                  </Button>
                </Card>
              ) : (
                <div
                  aria-label="Active kitchen tickets board"
                  className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                >
                  <AnimatePresence initial={false}>
                    {visibleTickets.map((ticket) => (
                      <TicketCard
                        key={ticket.id}
                        ticket={ticket}
                        nowMs={nowMs}
                        menuById={menuById}
                        onUpdateItemStatus={(tId, iId, st) =>
                          void handleUpdateItemStatus(tId, iId, st)
                        }
                        onAcknowledgeRemoval={(tId, iId) => void handleAcknowledgeRemoval(tId, iId)}
                        onMarkItemUnavailableForAll={(mId) =>
                          void handleMarkUnavailableForAll(mId)
                        }
                        onReadyAll={(tId) => void handleReadyAll(tId)}
                        onCloseTicket={(tId) => void handleCloseTicket(tId)}
                        onPrintTicket={(t) => setPrintTicket(t)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          )
        ) : (
          <ChefMenuTab
            menu={menu}
            onToggleAvailability={(id) => void handleToggleMenuAvailability(id)}
          />
        )}
      </main>

      <AnimatePresence>
        {printTicket && (
          <PrintTicketModal
            ticket={printTicket}
            menuById={menuById}
            onClose={() => setPrintTicket(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
