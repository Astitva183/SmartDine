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
 * - Handles browser offline/online events, coalesced updates, and bounded exponential backoff.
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
  const reconnectTimerRef = useRef<number | null>(null);
  const backoffAttemptRef = useRef<number>(0);

  onTicketsUpdatedRef.current = onTicketsUpdated;
  onMenuUpdatedRef.current = onMenuUpdated;
  onTicketEventRef.current = onTicketEvent;

  const refreshTickets = useCallback(async () => {
    const fresh = deduplicateTickets(await fetchActiveTickets());
    const prev = ticketsRef.current;
    ticketsRef.current = fresh;
    setTickets(fresh);
    onTicketsUpdatedRef.current?.(fresh, prev);
    return fresh;
  }, []);

  const refreshMenu = useCallback(async () => {
    const fresh = await fetchMenu();
    const prev = menuRef.current;
    menuRef.current = fresh;
    setMenu(fresh);
    onMenuUpdatedRef.current?.(fresh, prev);
    return fresh;
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      await Promise.all([refreshMenu(), refreshTickets()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data from Supabase');
    } finally {
      setLoading(false);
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
        setError(err instanceof Error ? err.message : 'Failed to sync tickets');
      });
    }, 90);
  }, [refreshTickets]);

  const scheduleMenuReconcile = useCallback(() => {
    void refreshMenu().catch((err) => {
      setError(err instanceof Error ? err.message : 'Failed to sync menu');
    });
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
        void supabase.removeChannel(activeChannel);
        activeChannel = null;
      }
    };

    const connect = () => {
      if (disposed) return;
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
        )
        .subscribe((status) => {
          if (disposed) return;

          if (status === 'SUBSCRIBED') {
            const wasReconnecting = backoffAttemptRef.current > 0;
            backoffAttemptRef.current = 0;
            setConnectionStatus('connected');
            setError((prev) =>
              prev?.includes('Realtime') ? null : prev
            );
            if (wasReconnecting) {
              void loadAll();
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setConnectionStatus(
              typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
            );
            const delayMs = Math.min(15000, 1000 * Math.pow(2, backoffAttemptRef.current));
            backoffAttemptRef.current += 1;

            if (reconnectTimerRef.current !== null) {
              window.clearTimeout(reconnectTimerRef.current);
            }
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              connect();
            }, delayMs);
          }
        });

      activeChannel = channel;
    };

    const handleOnline = () => {
      backoffAttemptRef.current = 0;
      void loadAll();
      connect();
    };

    const handleOffline = () => {
      setConnectionStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      cleanupChannel();
    };
  }, [channelName, loadAll, scheduleMenuReconcile, scheduleTicketReconcile]);

  const applyTicketLocally = useCallback((updatedTicket: TicketWithItems) => {
    const next = deduplicateTickets(
      ticketsRef.current.some((t) => t.id === updatedTicket.id)
        ? ticketsRef.current.map((t) => (t.id === updatedTicket.id ? updatedTicket : t))
        : [...ticketsRef.current, updatedTicket]
    );
    ticketsRef.current = next;
    setTickets(next);
  }, []);

  const applyMenuLocally = useCallback((updatedItem: MenuItem) => {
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
    applyMenuLocally,
  };
}
