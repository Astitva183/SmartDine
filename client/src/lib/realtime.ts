import { useCallback, useEffect, useRef, useState } from 'react';
import type { MenuItem, TicketEvent, TicketWithItems } from '@smartdine/shared';
import { fetchActiveTickets, fetchMenu } from './api';
import { getSupabaseClient } from './supabase';

export type RealtimeConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface UseRealtimeSyncOptions {
  channelName: string;
  onTicketsUpdated?: (nextTickets: TicketWithItems[], prevTickets: TicketWithItems[]) => void;
  onMenuUpdated?: (nextMenu: MenuItem[], prevMenu: MenuItem[]) => void;
  onTicketEvent?: (event: TicketEvent) => void;
}

function deduplicateTickets(tickets: TicketWithItems[]): TicketWithItems[] {
  const byId = new Map<string, TicketWithItems>();
  for (const ticket of tickets) {
    const dedupedItemsMap = new Map(ticket.items.map((item) => [item.id, item]));
    byId.set(ticket.id, {
      ...ticket,
      items: Array.from(dedupedItemsMap.values()),
    });
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

/**
 * Shared Supabase Realtime + REST reconciliation hook used by Waiter and Chef views.
 * - Loads initial menu & active tickets from Express/Supabase (no silent mock fallback).
 * - Subscribes to postgres_changes on menu_items, tickets, ticket_items, and ticket_events.
 * - Guards against stale out-of-order responses and channel teardown reconnect loops.
 */
export function useRealtimeSync({
  channelName,
  onTicketsUpdated,
  onMenuUpdated,
  onTicketEvent,
}: UseRealtimeSyncOptions) {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tickets, setTickets] = useState<TicketWithItems[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting'
  );

  const ticketsRef = useRef<TicketWithItems[]>([]);
  const menuRef = useRef<MenuItem[]>([]);
  const onTicketsUpdatedRef = useRef(onTicketsUpdated);
  const onMenuUpdatedRef = useRef(onMenuUpdated);
  const onTicketEventRef = useRef(onTicketEvent);
  const syncTimerRef = useRef<number | null>(null);
  const menuSyncTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const ticketAbortRef = useRef<AbortController | null>(null);
  const menuAbortRef = useRef<AbortController | null>(null);
  const backoffAttemptRef = useRef<number>(0);
  const ticketReqSeqRef = useRef<number>(0);
  const menuReqSeqRef = useRef<number>(0);
  const localTicketEpochRef = useRef<number>(0);
  const localMenuEpochRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  onTicketsUpdatedRef.current = onTicketsUpdated;
  onMenuUpdatedRef.current = onMenuUpdated;
  onTicketEventRef.current = onTicketEvent;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      ticketAbortRef.current?.abort();
      ticketAbortRef.current = null;
      menuAbortRef.current?.abort();
      menuAbortRef.current = null;
    };
  }, []);

  const refreshTickets = useCallback(async () => {
    const reqId = ++ticketReqSeqRef.current;
    const epoch = localTicketEpochRef.current;
    ticketAbortRef.current?.abort();
    const controller = new AbortController();
    ticketAbortRef.current = controller;

    try {
      const fresh = deduplicateTickets(await fetchActiveTickets(controller.signal));
      if (!mountedRef.current || reqId !== ticketReqSeqRef.current || epoch !== localTicketEpochRef.current) {
        return ticketsRef.current;
      }
      const prev = ticketsRef.current;
      ticketsRef.current = fresh;
      setTickets(fresh);
      onTicketsUpdatedRef.current?.(fresh, prev);
      return fresh;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError' && reqId !== ticketReqSeqRef.current) {
        return ticketsRef.current;
      }
      throw err;
    } finally {
      if (ticketAbortRef.current === controller) {
        ticketAbortRef.current = null;
      }
    }
  }, []);

  const refreshMenu = useCallback(async () => {
    const reqId = ++menuReqSeqRef.current;
    const epoch = localMenuEpochRef.current;
    menuAbortRef.current?.abort();
    const controller = new AbortController();
    menuAbortRef.current = controller;

    try {
      const fresh = await fetchMenu(controller.signal);
      if (!mountedRef.current || reqId !== menuReqSeqRef.current || epoch !== localMenuEpochRef.current) {
        return menuRef.current;
      }
      const prev = menuRef.current;
      menuRef.current = fresh;
      setMenu(fresh);
      onMenuUpdatedRef.current?.(fresh, prev);
      return fresh;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError' && reqId !== menuReqSeqRef.current) {
        return menuRef.current;
      }
      throw err;
    } finally {
      if (menuAbortRef.current === controller) {
        menuAbortRef.current = null;
      }
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!mountedRef.current) return;
    setError(null);
    try {
      await Promise.all([refreshMenu(), refreshTickets()]);
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to load data from Supabase');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [refreshMenu, refreshTickets]);

  const scheduleTicketReconcile = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    // Coalesce burst inserts (ticket + ticket_items) to prevent partial renders
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void refreshTickets().catch((err) => {
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to sync tickets');
        }
      });
    }, 90);
  }, [refreshTickets]);

  const scheduleMenuReconcile = useCallback(() => {
    if (menuSyncTimerRef.current !== null) {
      window.clearTimeout(menuSyncTimerRef.current);
    }
    menuSyncTimerRef.current = window.setTimeout(() => {
      menuSyncTimerRef.current = null;
      void refreshMenu().catch((err) => {
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to sync menu');
        }
      });
    }, 90);
  }, [refreshMenu]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setConnectionStatus('offline');
      setError('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env');
      return;
    }

    let disposed = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;

    const cleanupChannel = () => {
      if (activeChannel) {
        const channelToRemove = activeChannel;
        activeChannel = null;
        void supabase.removeChannel(channelToRemove);
      }
    };

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearReconnectTimer();

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionStatus('offline');
        return;
      }

      cleanupChannel();
      setConnectionStatus(backoffAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const channel = supabase
        .channel(`${channelName}-${Date.now()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'menu_items' },
          (payload) => {
            if (payload.eventType === 'UPDATE' && payload.new) {
              const updatedItem = payload.new as MenuItem;
              localMenuEpochRef.current += 1;
              const prev = menuRef.current;
              const next = prev.map((m) => (m.id === updatedItem.id ? updatedItem : m));
              menuRef.current = next;
              setMenu(next);
              onMenuUpdatedRef.current?.(next, prev);
            } else {
              scheduleMenuReconcile();
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tickets' },
          () => scheduleTicketReconcile()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'ticket_items' },
          () => scheduleTicketReconcile()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'ticket_events' },
          (payload) => {
            if (payload.eventType === 'INSERT' && payload.new) {
              onTicketEventRef.current?.(payload.new as TicketEvent);
            }
            scheduleTicketReconcile();
          }
        );

      activeChannel = channel;

      channel.subscribe((status) => {
        // Ignore teardown events from superseded channels to prevent reconnect loops
        if (disposed || channel !== activeChannel) return;

        if (status === 'SUBSCRIBED') {
          clearReconnectTimer();
          const wasReconnecting = backoffAttemptRef.current > 0;
          backoffAttemptRef.current = 0;
          setConnectionStatus('connected');
          setError((prev) => (prev?.includes('Realtime') ? null : prev));
          if (wasReconnecting) {
            void loadAll();
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            clearReconnectTimer();
            setConnectionStatus('offline');
            return;
          }
          setConnectionStatus('reconnecting');
          const delayMs = Math.min(15000, 1000 * Math.pow(2, backoffAttemptRef.current));
          backoffAttemptRef.current += 1;

          clearReconnectTimer();
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            connect();
          }, delayMs);
        }
      });
    };

    const handleOnline = () => {
      backoffAttemptRef.current = 0;
      void loadAll();
      connect();
    };

    const handleOffline = () => {
      clearReconnectTimer();
      setConnectionStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (menuSyncTimerRef.current !== null) {
        window.clearTimeout(menuSyncTimerRef.current);
        menuSyncTimerRef.current = null;
      }
      clearReconnectTimer();
      cleanupChannel();
    };
  }, [channelName, loadAll, scheduleMenuReconcile, scheduleTicketReconcile]);

  const applyTicketLocally = useCallback((updatedTicket: TicketWithItems) => {
    localTicketEpochRef.current += 1;
    const next = deduplicateTickets(
      ticketsRef.current.some((t) => t.id === updatedTicket.id)
        ? ticketsRef.current.map((t) => (t.id === updatedTicket.id ? updatedTicket : t))
        : [...ticketsRef.current, updatedTicket]
    );
    ticketsRef.current = next;
    setTickets(next);
  }, []);

  const removeTicketLocally = useCallback((ticketId: string) => {
    localTicketEpochRef.current += 1;
    const next = ticketsRef.current.filter((t) => t.id !== ticketId);
    ticketsRef.current = next;
    setTickets(next);
  }, []);

  const applyMenuLocally = useCallback((updatedItem: MenuItem) => {
    localMenuEpochRef.current += 1;
    const next = menuRef.current.map((m) => (m.id === updatedItem.id ? updatedItem : m));
    menuRef.current = next;
    setMenu(next);
  }, []);

  return {
    menu,
    tickets,
    loading,
    error,
    connectionStatus,
    reload: loadAll,
    refreshTickets,
    refreshMenu,
    applyTicketLocally,
    removeTicketLocally,
    applyMenuLocally,
  };
}
