import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KitchenSteamBackdrop } from '../components/ui/Backdrops';
import { LiveBackdrop } from '../components/ui/LiveBackdrop';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ClipboardCheck, RefreshCw } from 'lucide-react';
import type { MenuItem, TicketEvent, TicketItemStatus, TicketWithItems } from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import {
  closeTicket,
  getServerNowMs,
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
import { Notification, type NotificationTone } from '../components/ui/Notification';
import { SkeletonBlock } from '../components/ui/Skeleton';
import {
  ScrollPop,
  SignalFlowTrack,
  TypewriterText,
} from '../components/ui/MotionPrimitives';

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
  const [nowMs, setNowMs] = useState<number>(() => getServerNowMs());
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [printTicketId, setPrintTicketId] = useState<string | null>(null);
  const [banner, setBanner] = useState<ChefBanner | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyItemIds, setBusyItemIds] = useState<Set<string>>(() => new Set());
  const [busyTicketIds, setBusyTicketIds] = useState<Set<string>>(() => new Set());
  const [busyMenuIds, setBusyMenuIds] = useState<Set<string>>(() => new Set());

  const seenTicketIdsRef = useRef<Set<string>>(new Set());
  const initialSyncedRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(isMuted);
  const latestTicketsRef = useRef<TicketWithItems[]>([]);
  const latestMenuByIdRef = useRef<Map<string, MenuItem>>(new Map());
  const recentStartedAtRef = useRef<Map<string, number>>(new Map());
  const bannerSeqRef = useRef<number>(0);
  const busyIdsRef = useRef<Set<string>>(new Set());
  isMutedRef.current = isMuted;

  const handleTicketEvent = useCallback((event: TicketEvent) => {
    if (event.type !== 'already_started') return;
    const ticket = latestTicketsRef.current.find((t) => t.id === event.ticket_id);
    const item = ticket?.items.find((i) => i.id === event.ticket_item_id);
    const dishName = item
      ? latestMenuByIdRef.current.get(item.menu_item_id)?.name ?? item.menu_item_id
      : 'an active item';

    recentStartedAtRef.current.set(event.ticket_id, Date.now());
    playKitchenChime(isMutedRef.current);
    setBanner({
      id: `started-${event.ticket_id}`,
      tone: 'kumkum',
      title: ticket
        ? `Table ${ticket.table_number} changed a dish you already started`
        : 'A waiter changed a dish you already started',
      description: `${dishName} was being prepared. Tap "Got it" or "Can't do" on the ticket.`,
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
            tone: 'leaf',
            title: `New ticket for table ${ticket.table_number}`,
            description: `${ticket.items.length} ${ticket.items.length === 1 ? 'item' : 'items'} from ${ticket.waiter_name}`,
          });
        } else {
          const prev = prevById.get(ticket.id);
          if (prev && ticket.revision > prev.revision) {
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
              const recentAt = recentStartedAtRef.current.get(ticket.id) ?? 0;
              if (Date.now() - recentAt > 3000) {
                playKitchenChime(isMutedRef.current);
              }
              recentStartedAtRef.current.delete(ticket.id);
              const dishName =
                latestMenuByIdRef.current.get(touchedStartedItem.menu_item_id)?.name ??
                touchedStartedItem.menu_item_id;
              setBanner({
                id: `started-${ticket.id}`,
                tone: 'kumkum',
                title: `Table ${ticket.table_number} changed ${dishName}, which you already started`,
                description:
                  touchedStartedItem.change_note ??
                  'Tap "Got it", "Acknowledge removal", or "Can\'t do" on the ticket.',
              });
            } else {
              playKitchenChime(isMutedRef.current);
              setBanner({
                id: `rev-${ticket.id}-${ticket.revision}`,
                tone: 'turmeric',
                title: `Table ${ticket.table_number} sent an update (rev ${ticket.revision})`,
                description: 'Look for the New, Changed and Removed marks on the ticket.',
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
    applyTicketLocally,
    removeTicketLocally,
    applyMenuLocally,
  } = useRealtimeSync({
    channelName: 'smartdine-chef',
    onTicketsUpdated: handleTicketsUpdated,
    onTicketEvent: handleTicketEvent,
  });

  latestTicketsRef.current = tickets;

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

  // Live 1-second timer tick only while ticket timers are visible and tab is active
  const hasVisibleTicketTimers = activeTab === 'tickets' && orderedTickets.length > 0;
  useEffect(() => {
    if (!hasVisibleTicketTimers) return;
    setNowMs(getServerNowMs());
    const id = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setNowMs(getServerNowMs());
      }
    }, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(getServerNowMs());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hasVisibleTicketTimers]);

  const unavailableCount = useMemo(
    () => menu.filter((item) => !item.available).length,
    [menu]
  );

  const hasCookableItems = (t: ChefTicket) =>
    t.items.some((i) => i.itemStatus !== 'removed' && i.itemStatus !== 'cannot_make');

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
      } else if (hasCookableItems(t)) {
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
          (t) =>
            t.status !== 'ready' &&
            !t.items.some((i) => i.itemStatus === 'preparing') &&
            hasCookableItems(t)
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

  const printTicket = useMemo(
    () => (printTicketId ? orderedTickets.find((t) => t.id === printTicketId) ?? null : null),
    [orderedTickets, printTicketId]
  );

  const withBusySet = async (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    kind: string,
    id: string,
    fn: () => Promise<void>
  ) => {
    const lockKey = `${kind}:${id}`;
    if (busyIdsRef.current.has(lockKey)) return;
    busyIdsRef.current.add(lockKey);
    setter((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      await fn();
    } finally {
      busyIdsRef.current.delete(lockKey);
      setter((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleUpdateItemStatus = async (
    ticketId: string,
    itemId: string,
    nextStatus: TicketItemStatus
  ) => {
    await withBusySet(setBusyItemIds, 'item', itemId, async () => {
      setActionError(null);
      try {
        const updated = await updateTicketItemStatus(ticketId, itemId, {
          item_status: nextStatus,
        });
        applyTicketLocally(updated);

        if (nextStatus === 'cannot_make') {
          bannerSeqRef.current += 1;
          setBanner({
            id: `cannot-${bannerSeqRef.current}`,
            tone: 'kumkum',
            title: 'Marked "Can\'t do". The waiter has been told.',
            description: 'To stop new orders for it, mark it unavailable for everyone on the ticket.',
          });
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "That change didn't save. Try again.");
      }
    });
  };

  const handleAcknowledgeRemoval = async (ticketId: string, itemId: string) => {
    await withBusySet(setBusyItemIds, 'item', itemId, async () => {
      setActionError(null);
      try {
        const updated = await updateTicketItemStatus(ticketId, itemId, {
          item_status: 'removed',
          acknowledge_removal: true,
        });
        applyTicketLocally(updated);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The removal wasn't acknowledged. Try again.");
      }
    });
  };

  const handleMarkUnavailableForAll = async (menuItemId: string) => {
    await withBusySet(setBusyMenuIds, 'menu', menuItemId, async () => {
      setActionError(null);
      try {
        const updatedItem = await updateMenuAvailability(menuItemId, false);
        applyMenuLocally(updatedItem);
        bannerSeqRef.current += 1;
        setBanner({
          id: `unavail-${bannerSeqRef.current}`,
          tone: 'turmeric',
          title: `${updatedItem.name} is now off for everyone`,
          description: 'Waiter phones have been updated.',
        });
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The menu didn't update. Try again.");
      }
    });
  };

  const handleToggleMenuAvailability = async (menuItemId: string) => {
    const target = menuById.get(menuItemId);
    if (!target) return;

    await withBusySet(setBusyMenuIds, 'menu', menuItemId, async () => {
      setActionError(null);
      try {
        const updatedItem = await updateMenuAvailability(menuItemId, !target.available);
        applyMenuLocally(updatedItem);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The menu didn't update. Try again.");
      }
    });
  };

  const handleReadyAll = async (ticketId: string) => {
    await withBusySet(setBusyTicketIds, 'ticket', ticketId, async () => {
      setActionError(null);
      try {
        const updated = await readyAllTicketItems(ticketId);
        applyTicketLocally(updated);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The ticket wasn't marked ready. Try again.");
      }
    });
  };

  const handleCloseTicket = async (ticketId: string) => {
    await withBusySet(setBusyTicketIds, 'ticket', ticketId, async () => {
      setActionError(null);
      try {
        await closeTicket(ticketId);
        removeTicketLocally(ticketId);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The ticket wasn't cleared. Try again.");
      }
    });
  };

  const combinedError = actionError || error;

  // Calm confirmations fade on their own; warnings stay until the chef dismisses them.
  useEffect(() => {
    if (!banner || banner.tone === 'kumkum') return;
    const id = window.setTimeout(() => setBanner(null), 6000);
    return () => window.clearTimeout(id);
  }, [banner]);

  const filterTabs = [
    { id: 'all', label: 'All', count: dashboardCounts.total },
    { id: 'pending', label: 'Waiting', count: dashboardCounts.pending },
    { id: 'preparing', label: 'Cooking', count: dashboardCounts.preparing },
    { id: 'ready', label: 'Ready', count: dashboardCounts.ready },
    { id: 'changed', label: 'Changed', count: dashboardCounts.changed },
  ] as const;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.page}
      className="relative isolate flex min-h-screen flex-col overflow-x-clip text-chalk"
    >
      {/* The wall at the pass: chalk marks behind the tickets, steel plates behind the menu */}
      <LiveBackdrop scene={`kitchen-${activeTab}`} />
      <KitchenSteamBackdrop />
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

      {/* Toasts float over the rail so new tickets never shove the board around */}
      <div className="pointer-events-none fixed top-24 right-6 z-40 flex w-[min(420px,calc(100vw-3rem))] flex-col gap-2">
        <AnimatePresence>
          {banner && (
            <div key={banner.id} className="pointer-events-auto">
              <Notification
                tone={banner.tone}
                title={banner.title}
                description={banner.description}
                onDismiss={() => setBanner(null)}
              />
            </div>
          )}
        </AnimatePresence>
      </div>

      <main className="mx-auto w-full max-w-[1680px] flex-1 px-6 py-6">
        <AnimatePresence>
          {combinedError && (
            <motion.div
              key="sync-error"
              role="alert"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl bg-kumkum/20 px-5 py-4 ring-1 ring-kumkum">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-6 w-6 shrink-0 text-[#FF8F9E]" aria-hidden="true" />
                  <div>
                    <p className="text-lg font-semibold">The board can&apos;t reach the order server</p>
                    <p className="text-chalk-muted">{combinedError}</p>
                  </div>
                </div>
                <Button variant="primary" onClick={() => void reload()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Retry
                </Button>
              </div>
            </motion.div>
          )}
          {connectionStatus === 'offline' && (
            <motion.div key="offline" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mb-6">
              <Notification
                tone="kumkum"
                title="Offline. New tickets won't arrive."
                description="The board reconnects by itself when the network is back."
              />
            </motion.div>
          )}
        </AnimatePresence>

        {loading ? (
          <div aria-label="Loading kitchen board" className="flex flex-wrap items-start gap-y-10 pt-2">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="relative w-full px-3 pt-1.5 md:w-1/2 xl:w-1/3 2xl:w-1/4">
                <div className="steel-brushed absolute inset-x-0 top-0 h-3" aria-hidden="true" />
                <div className="space-y-4 bg-paper/10 p-5 pt-8">
                  <SkeletonBlock surface="dark" className="h-9 w-40" />
                  <SkeletonBlock surface="dark" className="h-5 w-28" />
                  <SkeletonBlock surface="dark" className="h-8 w-56" />
                  <div className="grid grid-cols-2 gap-2">
                    <SkeletonBlock surface="dark" className="h-12" />
                    <SkeletonBlock surface="dark" className="h-12" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'menu' ? (
          <motion.div
            key="menu"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SD_MOTION.card}
          >
            <ChefMenuTab
              menu={menu}
              busyMenuIds={busyMenuIds}
              onToggleAvailability={(id) => void handleToggleMenuAvailability(id)}
            />
          </motion.div>
        ) : (
          <>
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
              <div role="tablist" aria-label="Filter tickets by status" className="glass-track-dark flex flex-wrap items-center gap-1 rounded-2xl p-1">
                {filterTabs.map((tab) => {
                  const selected = ticketFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setTicketFilter(tab.id)}
                      className={`relative inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-lg font-semibold transition-colors ${
                        selected ? 'text-chalk' : 'text-chalk-muted hover:text-chalk'
                      }`}
                    >
                      <span className="relative z-10">{tab.label}</span>
                      <span className={`relative z-10 tnum ${selected ? 'text-turmeric' : ''}`}>{tab.count}</span>
                      {selected && (
                        <motion.span
                          layoutId="sd-chef-filter"
                          transition={SD_MOTION.spring}
                          className="glass-pill-dark absolute inset-0 rounded-xl"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-chalk-muted">
                {unavailableCount > 0
                  ? `${unavailableCount} ${unavailableCount === 1 ? 'dish is' : 'dishes are'} off the menu`
                  : 'Every dish is on'}
              </p>
            </div>

            {orderedTickets.length === 0 ? (
              <ScrollPop className="relative pt-1.5">
                <div className="steel-brushed absolute inset-x-0 top-0 h-3 rounded-full shadow-md" aria-hidden="true" />
                <div className="mx-auto my-12 max-w-xl rounded-[32px] border border-chalk-line/60 bg-black/20 px-8 py-14 text-center backdrop-blur-md">
                  <motion.div
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    <ClipboardCheck className="mx-auto h-12 w-12 text-turmeric" aria-hidden="true" />
                  </motion.div>
                  <p className="font-wide mt-5 text-[2rem] leading-tight font-bold text-chalk">
                    <TypewriterText text="The rail is empty" speedMs={28} cursorClassName="bg-turmeric" />
                  </p>
                  <p className="mx-auto mt-3 max-w-md text-lg text-chalk-muted">
                    New tickets hang here the moment a waiter sends them, oldest on the left.
                  </p>
                  <SignalFlowTrack className="mx-auto mt-7 max-w-xs" />
                </div>
              </ScrollPop>
            ) : visibleTickets.length === 0 ? (
              <div className="py-20 text-center">
                <p className="font-wide text-2xl font-bold text-chalk">Nothing in this view</p>
                <p className="mt-1 text-lg text-chalk-muted">
                  {orderedTickets.length} {orderedTickets.length === 1 ? 'ticket is' : 'tickets are'} on the rail.
                </p>
                <Button variant="secondary" className="mt-5" onClick={() => setTicketFilter('all')}>
                  Show all tickets
                </Button>
              </div>
            ) : (
              <div aria-label="Active kitchen tickets board" className="flex flex-wrap items-start gap-y-12">
                <AnimatePresence initial={false} mode="popLayout">
                  {visibleTickets.map((ticket, idx) => (
                    <motion.div
                      key={ticket.id}
                      layout
                      initial={{ opacity: 0, y: 24, scale: 0.94 }}
                      whileInView={{ opacity: 1, y: 0, scale: 1 }}
                      viewport={{ once: true, amount: 0.1 }}
                      transition={{ ...SD_MOTION.swing, delay: Math.min(idx * 0.05, 0.2) }}
                      className="w-full md:w-1/2 xl:w-1/3 2xl:w-1/4"
                    >
                      <TicketCard
                        ticket={ticket}
                        nowMs={nowMs}
                        menuById={menuById}
                        busyItemIds={busyItemIds}
                        isTicketBusy={busyTicketIds.has(ticket.id)}
                        onUpdateItemStatus={(tId, iId, st) => void handleUpdateItemStatus(tId, iId, st)}
                        onAcknowledgeRemoval={(tId, iId) => void handleAcknowledgeRemoval(tId, iId)}
                        onMarkItemUnavailableForAll={(mId) => void handleMarkUnavailableForAll(mId)}
                        onReadyAll={(tId) => void handleReadyAll(tId)}
                        onCloseTicket={(tId) => void handleCloseTicket(tId)}
                        onPrintTicket={(t) => setPrintTicketId(t.id)}
                      />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </main>

      <AnimatePresence>
        {printTicket && (
          <PrintTicketModal key="print" ticket={printTicket} menuById={menuById} onClose={() => setPrintTicketId(null)} />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
