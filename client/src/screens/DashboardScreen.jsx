import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
  ExternalLink,
} from 'lucide-react';
import {
  acknowledgeDashboardWaiterCall,
  fetchDashboardData,
  subscribeSseEvents,
  updateDashboardMenuAvailability,
  updateDashboardOrderStatus,
} from '../utils/api.js';
import { formatElapsedTime, RESTAURANT_INFO, TABLES } from '../utils/localize.js';
import { navigateTo } from '../utils/router.js';
import { VegMarker } from '../components/DietBadges.jsx';
import DishImage from '../components/DishImage.jsx';

const ORDER_STATUSES = ['New', 'Preparing', 'Ready', 'Served'];

export default function DashboardScreen() {
  const [orders, setOrders] = useState([]);
  const [waiterCalls, setWaiterCalls] = useState([]);
  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sseStatus, setSseStatus] = useState('connecting'); // 'live' | 'connecting' | 'polling'
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [orderStatusFilter, setOrderStatusFilter] = useState('active');
  const [tableFilter, setTableFilter] = useState('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [busyDishId, setBusyDishId] = useState(null);
  const [busyWaiterId, setBusyWaiterId] = useState(null);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      setError('');
      const data = await fetchDashboardData();
      setOrders(data.orders || []);
      setWaiterCalls(data.waiterCalls || data.calls || []);
      setMenu(data.menu || data.items || []);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Live elapsed timer tick
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Real-time SSE connection + polling fallback
  useEffect(() => {
    let pollTimer = null;

    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        loadDashboard({ silent: true });
      }, 4500);
    };

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const unsub = subscribeSseEvents({
      onOpen: () => {
        setSseStatus('live');
        stopPolling();
      },
      onError: () => {
        setSseStatus('polling');
        startPolling();
      },
      onOrderCreated: (payload) => {
        const order = payload?.order;
        if (!order) return;
        setOrders((prev) => {
          if (prev.some((o) => o.id === order.id)) return prev;
          return [order, ...prev];
        });
      },
      onOrderUpdated: (payload) => {
        const order = payload?.order;
        if (!order) return;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === order.id);
          if (!exists) return [order, ...prev];
          return prev.map((o) => (o.id === order.id ? order : o));
        });
      },
      onMenuUpdated: (payload) => {
        const updatedDish = payload?.dish;
        const dishId = payload?.dishId || updatedDish?.id;
        if (!dishId) return;
        setMenu((prev) =>
          prev.map((d) =>
            d.id === dishId
              ? updatedDish || { ...d, available: Boolean(payload.available) }
              : d
          )
        );
      },
      onWaiterCalled: (payload) => {
        const wc = payload?.waiterCall;
        if (!wc) return;
        setWaiterCalls((prev) => {
          const exists = prev.some((item) => item.id === wc.id);
          if (!exists) return [wc, ...prev];
          return prev.map((item) => (item.id === wc.id ? wc : item));
        });
      },
    });

    return () => {
      unsub();
      stopPolling();
    };
  }, [loadDashboard]);

  const handleOrderStatus = async (orderId, status) => {
    setBusyOrderId(orderId);
    try {
      const res = await updateDashboardOrderStatus(orderId, status);
      if (res.order) {
        setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      }
    } catch (err) {
      setError(err.message || 'Failed to update order status.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleToggleAvailability = async (dish) => {
    setBusyDishId(dish.id);
    const nextAvailable = !dish.available;
    try {
      const res = await updateDashboardMenuAvailability(dish.id, nextAvailable);
      const updated = res.dish || { ...dish, available: nextAvailable };
      setMenu((prev) => prev.map((d) => (d.id === dish.id ? updated : d)));
    } catch (err) {
      setError(err.message || 'Failed to update dish availability.');
    } finally {
      setBusyDishId(null);
    }
  };

  const handleAcknowledgeWaiter = async (callId) => {
    setBusyWaiterId(callId);
    try {
      const res = await acknowledgeDashboardWaiterCall(callId);
      const updated = res.waiterCall;
      if (updated) {
        setWaiterCalls((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to acknowledge waiter call.');
    } finally {
      setBusyWaiterId(null);
    }
  };

  const activeWaiterCalls = useMemo(
    () => waiterCalls.filter((c) => !c.acknowledged),
    [waiterCalls]
  );

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (tableFilter !== 'all' && String(order.tableId) !== String(tableFilter)) {
        return false;
      }
      if (orderStatusFilter === 'active') {
        return order.status !== 'Served';
      }
      if (orderStatusFilter !== 'all') {
        return order.status === orderStatusFilter;
      }
      return true;
    });
  }, [orders, orderStatusFilter, tableFilter]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter((dish) => {
      const hay = [
        dish.transliteration,
        dish.category,
        ...Object.values(dish.name || {}),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [menu, menuSearch]);

  const activeCount = orders.filter((o) => o.status !== 'Served').length;
  const soldOutCount = menu.filter((d) => !d.available).length;

  return (
    <div className="min-h-screen bg-[#FAF5EE] text-[#1E1612]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#D97706]/30 bg-[#1E1612] text-[#FAF5EE] shadow-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              aria-label="Back to launcher"
              className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <ChefHat className="h-5 w-5 text-[#FBBF24]" />
                <h1 className="font-display text-xl font-bold sm:text-2xl">
                  {RESTAURANT_INFO.name} — Kitchen &amp; Floor Dashboard
                </h1>
              </div>
              <p className="text-xs text-[#D7C4B2]">
                {activeCount} active order{activeCount === 1 ? '' : 's'} ·{' '}
                {activeWaiterCalls.length} waiter alert
                {activeWaiterCalls.length === 1 ? '' : 's'} · {soldOutCount} sold out
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live SSE indicator */}
            <div
              className={`inline-flex min-h-12 items-center gap-2 rounded-2xl border px-3.5 text-xs font-extrabold ${
                sseStatus === 'live'
                  ? 'border-[#15803D]/50 bg-[#15803D]/20 text-[#86EFAC]'
                  : 'border-[#D97706]/50 bg-[#D97706]/20 text-[#FCD34D]'
              }`}
            >
              {sseStatus === 'live' ? (
                <>
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#4ADE80]" />
                  <Wifi className="h-4 w-4" />
                  <span>Live SSE Connected</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4" />
                  <span>
                    {sseStatus === 'connecting' ? 'Connecting SSE…' : 'Polling Fallback'}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => loadDashboard({ silent: true })}
              className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 text-xs font-bold text-[#FAF5EE] hover:bg-white/20"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Refresh</span>
            </button>

            <a
              href="/table/1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl bg-[#D97706] px-3.5 text-xs font-extrabold text-[#1E1612] hover:bg-[#F59E0B]"
            >
              <span>Table 1 View</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6">
        {error && (
          <div className="rounded-2xl border border-[#B91C1C]/40 bg-[#FEE2E2] px-4 py-3 text-sm font-bold text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Active Waiter Calls Banner */}
        <section aria-label="Active Waiter Calls">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[#1E1612]">
              <BellRing className="h-5 w-5 text-[#C2410C]" />
              Active Waiter Calls ({activeWaiterCalls.length})
            </h2>
          </div>

          {activeWaiterCalls.length === 0 ? (
            <div className="rounded-2xl border border-[#1E1612]/10 bg-[#FFFDF9] px-4 py-3.5 text-sm font-medium text-[#6B574B]">
              No pending waiter calls right now.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeWaiterCalls.map((call) => (
                <div
                  key={call.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#C2410C] bg-[#FFF7ED] p-3.5 shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#C2410C] px-2.5 py-0.5 text-xs font-extrabold text-white">
                        Table {call.tableId}
                      </span>
                      <span className="text-xs font-semibold text-[#6B574B]">
                        {formatElapsedTime(call.createdAt, nowMs)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-[#1E1612]">
                      {call.reason}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyWaiterId === call.id}
                    onClick={() => handleAcknowledgeWaiter(call.id)}
                    className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-[#15803D] px-3.5 text-xs font-extrabold text-white hover:bg-[#166534] disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Acknowledge
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Main 2-column grid: Live Order Queue + Live Menu Availability */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Live Order Queue */}
          <section className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-[#1E1612]">
                Live Order Queue
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by table"
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                  className="min-h-12 rounded-xl border border-[#1E1612]/20 bg-white px-3 text-xs font-bold text-[#1E1612]"
                >
                  <option value="all">All Tables</option>
                  {TABLES.map((t) => (
                    <option key={t} value={String(t)}>
                      Table {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'active', label: 'Active Queue' },
                { id: 'all', label: 'All Orders' },
                ...ORDER_STATUSES.map((s) => ({ id: s, label: s })),
              ].map((tab) => {
                const active = orderStatusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(tab.id)}
                    className={`min-h-12 shrink-0 rounded-xl border px-3.5 text-xs font-bold transition ${
                      active
                        ? 'border-[#1E1612] bg-[#1E1612] text-[#FBBF24]'
                        : 'border-[#1E1612]/15 bg-white text-[#1E1612] hover:border-[#D97706]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {loading ? (
              <div className="rounded-3xl border border-[#1E1612]/10 bg-white p-8 text-center text-sm font-semibold text-[#6B574B]">
                Loading live orders…
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-3xl border border-[#1E1612]/10 bg-[#FFFDF9] p-8 text-center">
                <p className="font-display text-lg font-bold text-[#1E1612]">
                  No orders in this view
                </p>
                <p className="mt-1 text-sm text-[#6B574B]">
                  Orders placed from Table Assistant or Visual Menu appear here instantly.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredOrders.map((order) => {
                  const isBusy = busyOrderId === order.id;
                  return (
                    <article
                      key={order.id}
                      className="order-card rounded-3xl border border-[#1E1612]/15 bg-[#FFFDF9] p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1612]/10 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-xl bg-[#1E1612] px-3 py-1 text-xs font-extrabold text-[#FBBF24]">
                            Table {order.tableId}
                          </span>
                          <span className="text-base font-extrabold text-[#1E1612]">
                            {order.id}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F3E9DA] px-2.5 py-0.5 text-xs font-semibold text-[#57453A]">
                            <Clock className="h-3.5 w-3.5 text-[#C2410C]" />
                            {formatElapsedTime(order.createdAt, nowMs)}
                          </span>
                        </div>

                        <span className="text-lg font-extrabold tabular-nums text-[#1E1612]">
                          ₹{order.total}
                        </span>
                      </div>

                      <ul className="mt-3 space-y-1.5 text-sm">
                        {(order.items || []).map((item) => (
                          <li
                            key={`${order.id}-${item.dishId}-${item.notes || ''}`}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF5EE] px-3 py-2"
                          >
                            <div>
                              <span className="font-bold text-[#1E1612]">
                                {item.quantity} ×{' '}
                                {item.transliteration || item.name?.en || item.dishId}
                              </span>
                              {item.name?.kn && (
                                <span className="ml-2 text-xs font-semibold text-[#6B574B]">
                                  {item.name.kn}
                                </span>
                              )}
                              {item.notes && (
                                <p className="text-xs italic text-[#C2410C]">
                                  Note: {item.notes}
                                </p>
                              )}
                            </div>
                            <span className="font-bold tabular-nums text-[#4A3B32]">
                              ₹{item.lineTotal ?? item.unitPrice * item.quantity}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {/* Status step buttons */}
                      <div className="mt-3.5 grid grid-cols-4 gap-1.5 pt-1">
                        {ORDER_STATUSES.map((step) => {
                          const isCurrent = order.status === step;
                          return (
                            <button
                              key={step}
                              type="button"
                              disabled={isBusy || isCurrent}
                              onClick={() => handleOrderStatus(order.id, step)}
                              className={`min-h-12 rounded-xl border-2 text-xs font-extrabold transition ${
                                isCurrent
                                  ? step === 'Ready' || step === 'Served'
                                    ? 'border-[#15803D] bg-[#15803D] text-white'
                                    : step === 'Preparing'
                                      ? 'border-[#D97706] bg-[#D97706] text-[#1E1612]'
                                      : 'border-[#C2410C] bg-[#C2410C] text-white'
                                  : 'border-[#1E1612]/15 bg-white text-[#1E1612] hover:border-[#D97706] hover:bg-[#FAF5EE]'
                              } disabled:cursor-default`}
                            >
                              {step}
                            </button>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Live Menu Availability Panel */}
          <section className="space-y-3.5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[#1E1612]">
                Live Menu Availability
              </h2>
              <span className="rounded-full bg-[#1E1612] px-2.5 py-0.5 text-xs font-bold text-[#FBBF24]">
                {menu.length - soldOutCount}/{menu.length} Available
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B574B]" />
              <input
                type="search"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Filter menu dishes…"
                aria-label="Filter menu availability list"
                className="min-h-12 w-full rounded-2xl border border-[#1E1612]/15 bg-white pr-4 pl-10 text-sm text-[#1E1612] placeholder:text-[#8A7668] focus:border-[#D97706] focus:outline-none"
              />
            </div>

            <div className="max-h-[72vh] space-y-2 overflow-y-auto pr-0.5">
              {filteredMenu.map((dish) => {
                const isBusy = busyDishId === dish.id;
                return (
                  <div
                    key={dish.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                      dish.available
                        ? 'border-[#1E1612]/10 bg-[#FFFDF9]'
                        : 'border-[#B91C1C]/35 bg-[#FEF2F2]'
                    }`}
                  >
                    <DishImage
                      src={dish.image}
                      alt={dish.transliteration}
                      soldOut={!dish.available}
                      wrapperClassName="h-11 w-11 shrink-0 rounded-lg border border-[#1E1612]/10"
                      className="h-11 w-11 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <VegMarker diet={dish.diet} size="sm" />
                        <span className="truncate text-sm font-bold text-[#1E1612]">
                          {dish.transliteration}
                        </span>
                      </div>
                      <p className="pl-6 text-xs text-[#6B574B]">
                        {dish.name?.kn ? `${dish.name.kn} · ` : ''}
                        {dish.category} · ₹{dish.price}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleAvailability(dish)}
                      aria-pressed={!dish.available}
                      className={`inline-flex min-h-12 min-w-28 shrink-0 items-center justify-center rounded-xl px-3 text-xs font-extrabold transition ${
                        dish.available
                          ? 'border border-[#15803D]/35 bg-[#15803D] text-white hover:bg-[#166534]'
                          : 'border border-[#B91C1C] bg-[#B91C1C] text-white hover:bg-[#991B1B]'
                      } disabled:opacity-60`}
                    >
                      {isBusy
                        ? 'Saving…'
                        : dish.available
                          ? 'Available'
                          : 'Sold Out'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
