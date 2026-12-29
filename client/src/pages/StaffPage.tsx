import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import QRCode from 'qrcode';
import { BellRing, Check, ChefHat, Droplets, HandHelping, KeyRound, Printer, Receipt, ShieldAlert, Utensils } from 'lucide-react';
import type { InsightsReport, ServiceRequest, ServiceRequestKind, TicketWithItems } from '@smartdine/shared';
import { ApiError, closeTicket, fetchActiveTickets } from '../lib/api';
import * as api from '../lib/dinerApi';
import { rupees } from '../components/diner/DishBits';
import { useIntroDone } from '../components/intro/introKit';
import { SD_MOTION } from '../design-system/tokens';
import { LiveBackdrop } from '../components/ui/LiveBackdrop';

type StaffTab = 'calls' | 'orders' | 'tables' | 'insights';

const KIND: Record<ServiceRequestKind, { label: string; Icon: typeof Droplets; urgent?: boolean }> = {
  allergy_check: { label: 'Allergy check', Icon: ShieldAlert, urgent: true },
  call_staff: { label: 'Needs help', Icon: HandHelping },
  water: { label: 'Water', Icon: Droplets },
  bill: { label: 'Bill', Icon: Receipt },
  cutlery: { label: 'Spoons and plates', Icon: Utensils },
  other: { label: 'Other', Icon: BellRing },
};

const INTENT_NAMES: Record<string, string> = {
  recommend: 'What to eat', dish_info: "What's in a dish", add_to_cart: 'Add to order', modify_cart: 'Change the order',
  place_order: 'Place the order', order_status: 'Where is my food', bill: 'The bill', call_staff: 'Call staff', greeting: 'Hello', other: 'Other',
};

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', hi: 'Hindi', kn: 'Kannada', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam' };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m === 1 ? '1 min ago' : `${m} min ago`;
}

export function StaffPage() {
  const [tab, setTab] = useState<StaffTab>('calls');
  const [needKey, setNeedKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyVersion, setKeyVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [calls, setCalls] = useState<ServiceRequest[]>([]);

  const onError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) setNeedKey(true);
    else setError(err instanceof Error ? err.message : 'Something went wrong.');
  }, []);

  const loadCalls = useCallback(async () => {
    try {
      setCalls(await api.fetchServiceRequests());
      setError(null);
    } catch (err) {
      onError(err);
    }
  }, [onError]);

  useEffect(() => {
    void loadCalls();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadCalls();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [loadCalls, keyVersion]);

  const ready = useIntroDone();
  const reduce = useReducedMotion();
  const openCalls = calls.filter((c) => c.status === 'open').length;
  const tabs: Array<{ id: StaffTab; label: string; badge?: number }> = [
    { id: 'calls', label: 'Table calls', badge: openCalls || undefined },
    { id: 'orders', label: 'Orders' },
    { id: 'tables', label: 'Table QR codes' },
    { id: 'insights', label: 'Insights' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.page}
      className="relative isolate min-h-[100dvh]"
    >
      {/* A different floor for each section: tiles for calls, the ticket rail, QR squares, graph paper */}
      <LiveBackdrop scene={`floor-${tab}`} />
      <motion.header
        className="glass-bar sticky top-0 z-30 print:hidden"
        initial={reduce ? false : { y: -90, opacity: 0 }}
        animate={ready ? { y: 0, opacity: 1 } : {}}
        transition={{ type: 'spring', stiffness: 220, damping: 26 }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <div className="mr-auto">
            <p className="font-wide text-xl font-bold">Namma Darshini floor</p>
            <p className="text-sm text-ink-2">Tables call here when they need a person. The AI takes the orders.</p>
          </div>
          <Link to="/chef" className="inline-flex h-11 items-center gap-2 rounded-2xl bg-ink px-4 font-semibold text-steel">
            <ChefHat className="h-5 w-5" aria-hidden="true" />
            Kitchen display
          </Link>
        </div>
        <nav aria-label="Staff sections" className="mx-auto max-w-6xl px-3 pb-2">
          <ul className="glass-track inline-flex gap-1 rounded-2xl p-1">
            {tabs.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-current={tab === t.id ? 'page' : undefined}
                  onClick={() => setTab(t.id)}
                  className={`relative inline-flex h-10 items-center gap-2 rounded-xl px-3.5 font-semibold ${tab === t.id ? 'glass-pill text-ink' : 'text-ink-2'}`}
                >
                  <span className="relative">{t.label}</span>
                  {t.badge && <span className="relative rounded-full bg-kumkum px-1.5 text-xs font-bold text-paper tnum">{t.badge}</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </motion.header>

      <motion.main
        className="mx-auto max-w-6xl px-5 py-6"
        initial={reduce ? false : { opacity: 0, y: 24 }}
        animate={ready ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.5, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
        {needKey && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              api.staffKey.set(keyDraft.trim());
              setNeedKey(false);
              setError(null);
              setKeyVersion((v) => v + 1);
            }}
            className="mb-6 flex max-w-lg flex-col gap-3 rounded-[24px] bg-paper p-5 shadow-slip"
          >
            <p className="flex items-center gap-2 font-bold"><KeyRound className="h-5 w-5" aria-hidden="true" />Enter the staff key</p>
            <p className="text-sm text-ink-2">It is the STAFF_API_KEY set on the server. This device remembers it.</p>
            <input value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} type="password" autoComplete="current-password" aria-label="Staff key" className="h-12 rounded-2xl bg-steel/70 px-3.5 focus:bg-paper focus:ring-2 focus:ring-turmeric focus:outline-none" />
            <button type="submit" className="h-12 rounded-2xl bg-ink font-bold text-steel">Unlock</button>
          </form>
        )}
        {error && !needKey && <p role="alert" className="mb-6 rounded-2xl bg-kumkum-tint px-4 py-3 font-medium text-kumkum-deep">{error}</p>}

        {tab === 'calls' && <CallsView calls={calls} onChange={loadCalls} onError={onError} />}
        {tab === 'orders' && <OrdersView onError={onError} />}
        {tab === 'tables' && <TablesView keyVersion={keyVersion} onError={onError} />}
        {tab === 'insights' && <InsightsView keyVersion={keyVersion} onError={onError} />}
      </motion.main>
    </motion.div>
  );
}

/* ------------------------------ calls ------------------------------ */

function CallsView({ calls, onChange, onError }: { calls: ServiceRequest[]; onChange: () => void; onError: (e: unknown) => void }) {
  const sorted = [...calls].sort((a, b) => Number(Boolean(KIND[b.kind]?.urgent)) - Number(Boolean(KIND[a.kind]?.urgent)) || a.created_at.localeCompare(b.created_at));
  const act = async (id: string, status: 'acknowledged' | 'done') => {
    try {
      await api.setServiceRequestStatus(id, status);
      onChange();
    } catch (err) {
      onError(err);
    }
  };
  if (!sorted.length) {
    return <p className="mt-16 text-center text-lg text-ink-2">No table needs anyone right now. New calls appear here within a few seconds.</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((c) => {
        const k = KIND[c.kind] ?? KIND.other;
        return (
          <li key={c.id} className={`flex flex-col gap-3 rounded-[24px] p-4 shadow-slip ${k.urgent ? 'bg-kumkum-tint ring-2 ring-kumkum/40' : 'bg-paper'}`}>
            <div className="flex items-start gap-3">
              <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${k.urgent ? 'bg-kumkum text-paper' : 'bg-turmeric text-ink'}`}>
                <k.Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-wide text-2xl leading-tight font-bold tnum">Table {c.table_number}</p>
                <p className="font-semibold">{k.label}</p>
                {c.note && <p className="mt-1 text-sm text-ink-2">{c.note}</p>}
              </div>
              <span className="text-sm text-ink-3">{ago(c.created_at)}</span>
            </div>
            <div className="flex gap-2">
              {c.status === 'open' ? (
                <button type="button" onClick={() => act(c.id, 'acknowledged')} className="h-11 flex-1 rounded-2xl bg-ink font-semibold text-steel">On my way</button>
              ) : (
                <span className="inline-flex h-11 flex-1 items-center justify-center rounded-2xl bg-steel font-semibold text-ink-2">Someone is going</span>
              )}
              <button type="button" onClick={() => act(c.id, 'done')} className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-leaf px-4 font-semibold text-paper">
                <Check className="h-4 w-4" aria-hidden="true" />Done
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------ orders ------------------------------ */

type FloorTicket = TicketWithItems & { order_code?: string | null; served_at?: string | null; source?: string; order_note?: string | null };

function OrdersView({ onError }: { onError: (e: unknown) => void }) {
  const [tickets, setTickets] = useState<FloorTicket[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<Map<string, { name: string; price: number }>>(new Map());
  useEffect(() => {
    const ctrl = new AbortController();
    api.fetchDinerMenu(ctrl.signal).then((m) => setMenu(new Map(m.map((x) => [x.id, { name: x.name, price: x.price }])))).catch((err) => {
      if (!ctrl.signal.aborted) onError(err);
    });
    return () => ctrl.abort();
  }, [onError]);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setTickets((await fetchActiveTickets(signal)) as FloorTicket[]);
    } catch (err) {
      if (!signal?.aborted) onError(err);
    }
  }, [onError]);
  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(ctrl.signal);
    }, 5000);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
    };
  }, [load]);

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      await load();
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
    }
  };

  if (!tickets.length) return <p className="mt-16 text-center text-lg text-ink-2">No open orders. Orders from the tables show up here and on the kitchen display.</p>;
  return (
    <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      {tickets.map((tk) => {
        const items = tk.items.filter((i) => i.item_status !== 'removed');
        const allReady = items.length > 0 && items.every((i) => i.item_status === 'ready' || i.item_status === 'cannot_make');
        const total = items.filter((i) => i.item_status !== 'cannot_make').reduce((s, i) => s + i.quantity * (menu.get(i.menu_item_id)?.price ?? 0), 0);
        return (
          <li key={tk.id} className="flex flex-col rounded-[24px] bg-paper p-4 shadow-slip">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-wide text-2xl font-bold tnum">Table {tk.table_number}</p>
              <p className="text-sm text-ink-3">{ago(tk.created_at)}</p>
            </div>
            <p className="text-sm text-ink-2">{tk.order_code ?? tk.id.slice(0, 6)}, taken by {tk.waiter_name}</p>
            <ul className="mt-3 flex-1 space-y-1">
              {items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span>{i.quantity} × {menu.get(i.menu_item_id)?.name ?? i.menu_item_id}{i.modifiers.length ? <span className="text-ink-3">, {i.modifiers.join(', ')}</span> : null}</span>
                  <span className={`shrink-0 text-sm font-semibold ${i.item_status === 'ready' ? 'text-leaf' : i.item_status === 'cannot_make' ? 'text-kumkum' : 'text-ink-3'}`}>
                    {i.item_status === 'ready' ? 'Ready' : i.item_status === 'cannot_make' ? "Can't make" : 'Cooking'}
                  </span>
                </li>
              ))}
            </ul>
            {tk.order_note && <p className="mt-2 rounded-xl bg-turmeric-tint px-3 py-1.5 text-sm">“{tk.order_note}”</p>}
            <p className="mt-3 text-right font-semibold tnum">{rupees(total)}</p>
            <div className="mt-3 flex gap-2">
              {tk.served_at ? (
                <span className="inline-flex h-11 flex-1 items-center justify-center rounded-2xl bg-leaf-tint font-semibold text-leaf-deep">Served</span>
              ) : (
                <button
                  type="button"
                  disabled={busy === tk.id}
                  onClick={() => run(tk.id, () => api.markServed(tk.id))}
                  className={`h-11 flex-1 rounded-2xl font-semibold disabled:opacity-60 ${allReady ? 'bg-leaf text-paper' : 'bg-steel text-ink'}`}
                >
                  Mark served
                </button>
              )}
              <button
                type="button"
                disabled={busy === tk.id}
                onClick={() => {
                  if (window.confirm(`Close table ${tk.table_number}? Do this after the bill is paid.`)) void run(tk.id, () => closeTicket(tk.id));
                }}
                className="h-11 rounded-2xl px-4 font-semibold text-ink-2 ring-1 ring-steel-3 disabled:opacity-60"
              >
                Close table
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------ tables & QR ------------------------------ */

function TablesView({ keyVersion, onError }: { keyVersion: number; onError: (e: unknown) => void }) {
  const [tables, setTables] = useState<Array<api.StaffTable & { qr: string }>>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api.fetchStaffTables();
        const withQr = await Promise.all(
          list.map(async (t) => ({
            ...t,
            qr: await QRCode.toDataURL(t.qr_url, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#0F2A1D', light: '#FFFFFF' } }),
          }))
        );
        if (!cancelled) setTables(withQr);
      } catch (err) {
        if (!cancelled) onError(err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [keyVersion, onError]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="max-w-xl text-ink-2">Print these and stand one on each table. Each code carries that table's own key, so an order can only come from the table it names.</p>
        <button type="button" onClick={() => window.print()} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-ink px-4 font-semibold text-steel">
          <Printer className="h-5 w-5" aria-hidden="true" />
          Print table cards
        </button>
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3 print:gap-6">
        {tables.map((t) => (
          <li key={t.table_number} className="flex break-inside-avoid flex-col items-center rounded-[24px] bg-paper p-4 text-center shadow-slip print:shadow-none print:ring-1 print:ring-black/30">
            <p className="font-wide text-lg font-bold">Namma Darshini</p>
            <img src={t.qr} alt={`QR code for table ${t.table_number}`} className="my-2 aspect-square w-full max-w-[200px]" />
            <p className="font-wide text-3xl font-bold tnum">Table {t.table_number}</p>
            <p className="mt-1 text-sm text-ink-2">Scan to see the menu, ask the food assistant and order in your language</p>
            <a href={t.qr_url} className="mt-2 text-xs font-semibold text-leaf underline underline-offset-2 print:hidden">Open as a diner</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ insights ------------------------------ */

function HBars({ rows, unit = '' }: { rows: Array<{ label: string; value: number; note?: string }>; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-ink-3">No data yet.</p>;
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3" title={`${r.label}: ${r.value}${unit}${r.note ? `, ${r.note}` : ''}`}>
          <span className="truncate text-sm font-semibold">{r.label}</span>
          <span className="h-3 rounded-r-[4px] bg-steel-2">
            <span className="block h-full rounded-r-[4px] bg-leaf transition-[width] duration-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="text-right text-sm text-ink-2 tnum">{r.value.toLocaleString('en-IN')}{unit}</span>
        </li>
      ))}
    </ul>
  );
}

function HourChart({ hours }: { hours: Array<{ hour: number; orders: number }> }) {
  const [hover, setHover] = useState<number | null>(null);
  const byHour = new Map(hours.map((h) => [h.hour, h.orders]));
  const span = Array.from({ length: 17 }, (_, i) => i + 6); // 6am to 10pm
  const max = Math.max(1, ...hours.map((h) => h.orders));
  const label = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`;
  return (
    <figure>
      <div className="relative flex h-40 items-end gap-[2px] border-b border-steel-3" onMouseLeave={() => setHover(null)}>
        {span.map((h) => {
          const v = byHour.get(h) ?? 0;
          return (
            <button
              key={h}
              type="button"
              aria-label={`${label(h)}: ${v} orders`}
              onMouseEnter={() => setHover(h)}
              onFocus={() => setHover(h)}
              className="group relative flex h-full flex-1 items-end focus-visible:outline-offset-0"
            >
              <span className={`w-full rounded-t-[4px] ${hover === h ? 'bg-leaf-deep' : 'bg-leaf'}`} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }} />
            </button>
          );
        })}
        {hover !== null && (
          <span
            className="pointer-events-none absolute -top-2 -translate-x-1/2 -translate-y-full rounded-lg bg-ink px-2.5 py-1 text-sm whitespace-nowrap text-steel"
            style={{ left: `${((span.indexOf(hover) + 0.5) / span.length) * 100}%` }}
          >
            {label(hover)}: {byHour.get(hover) ?? 0} orders
          </span>
        )}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-3">
        <span>6am</span><span>12pm</span><span>6pm</span><span>10pm</span>
      </div>
      <figcaption className="sr-only">Orders by hour of day</figcaption>
    </figure>
  );
}

function InsightsView({ keyVersion, onError }: { keyVersion: number; onError: (e: unknown) => void }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<InsightsReport | null>(null);
  const [showTable, setShowTable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    api.fetchInsights(days).then((r) => {
      if (!cancelled) setData(r);
    }).catch((err) => {
      if (!cancelled) onError(err);
    });
    return () => {
      cancelled = true;
    };
  }, [days, keyVersion, onError]);

  const intents = useMemo(
    () => (data ? Object.entries(data.assistant.intents).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: (INTENT_NAMES[k] ?? k.replace(/_/g, ' ')), value: v })) : []),
    [data]
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[1, 7, 30].map((d) => (
          <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`relative h-10 rounded-xl px-4 font-semibold ${days === d ? 'glass-pill-ink text-steel' : 'bg-paper text-ink ring-1 ring-steel-3'}`}>
            <span className="relative">{d === 1 ? 'Today' : `Last ${d} days`}</span>
          </button>
        ))}
      </div>
      {!data ? (
        <p className="text-ink-2" role="status">Loading insights…</p>
      ) : (
        <div className="flex flex-col gap-5">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { k: 'Orders', v: data.orders.toLocaleString('en-IN'), s: `${data.diner_orders} from the AI assistant` },
              { k: 'Revenue', v: rupees(data.revenue), s: `${rupees(data.average_order_value)} per order` },
              { k: 'Chats that ordered', v: data.assistant.conversion_rate === null ? 'None yet' : `${Math.round(data.assistant.conversion_rate * 100)}%`, s: `${data.assistant.conversations} ${data.assistant.conversations === 1 ? 'table' : 'tables'} talked to the assistant` },
              { k: 'Rating', v: data.rating.average === null ? 'None yet' : `${data.rating.average.toFixed(1)} of 5`, s: `${data.rating.count} ratings, ${data.loyalty_members} loyalty members` },
            ].map((x) => (
              <div key={x.k} className="rounded-[22px] bg-paper p-4 shadow-slip">
                <dt className="text-sm font-semibold text-ink-2">{x.k}</dt>
                <dd className="font-wide mt-1 text-3xl font-bold tnum">{x.v}</dd>
                <dd className="mt-0.5 text-sm text-ink-3">{x.s}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-4 text-lg font-bold">Best sellers, plates sold</h2>
              <HBars rows={data.top_dishes.slice(0, 8).map((d) => ({ label: d.name, value: d.quantity, note: rupees(d.revenue) }))} />
            </section>
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-6 text-lg font-bold">Busy hours, orders placed</h2>
              <HourChart hours={data.busiest_hours} />
            </section>
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-4 text-lg font-bold">What diners ask the assistant</h2>
              <HBars rows={intents} />
            </section>
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-4 text-lg font-bold">Languages at the tables, chats</h2>
              <HBars rows={Object.entries(data.assistant.languages).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: LANGUAGE_NAMES[k] ?? k, value: v }))} />
            </section>
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-4 text-lg font-bold">Dishes the assistant suggests most</h2>
              <HBars rows={data.assistant.most_recommended.slice(0, 6).map((d) => ({ label: d.name, value: d.times }))} />
            </section>
            <section className="rounded-[24px] bg-paper p-5 shadow-slip">
              <h2 className="font-wide mb-4 text-lg font-bold">Latest comments</h2>
              {data.recent_comments.length ? (
                <ul className="flex flex-col gap-3">
                  {data.recent_comments.slice(0, 6).map((c, i) => (
                    <li key={i} className="border-l-4 border-turmeric pl-3">
                      <p className="text-sm font-semibold tnum">{c.rating} of 5, {ago(c.created_at)}</p>
                      <p className="text-ink-2">{c.comment}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-3">No comments yet.</p>
              )}
            </section>
          </div>

          <button type="button" onClick={() => setShowTable((v) => !v)} className="self-start text-sm font-semibold text-leaf underline underline-offset-4">
            {showTable ? 'Hide the numbers as a table' : 'Show the numbers as a table'}
          </button>
          {showTable && (
            <table className="w-full max-w-xl rounded-2xl bg-paper text-left text-sm shadow-slip">
              <thead><tr className="border-b border-steel-2"><th className="p-3">Dish</th><th className="p-3 text-right">Plates</th><th className="p-3 text-right">Revenue</th></tr></thead>
              <tbody>
                {data.top_dishes.map((d) => (
                  <tr key={d.menu_item_id} className="border-b border-steel-2 last:border-0"><td className="p-3">{d.name}</td><td className="p-3 text-right tnum">{d.quantity}</td><td className="p-3 text-right tnum">{rupees(d.revenue)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
