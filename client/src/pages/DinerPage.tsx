import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, BookOpen, Languages, Loader2, MessagesSquare, ShoppingBag } from 'lucide-react';
import {
  DINER_LANGUAGES,
  DINER_LANGUAGE_INFO,
  type AssistantReply,
  type Bill,
  type DinerLanguage,
  type DinerMenuItem,
  type DinerPreferences,
  type LoyaltyStatus,
  type ReviewsPayload,
  type ServiceRequestKind,
  type SessionView,
} from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import { ALLERGEN_WORDS, LangContext, SERVICE_WORDS, STRINGS, fill } from '../diner/i18n';
import type { ChatMessage, DinerTab } from '../diner/types';
import { ApiError } from '../lib/api';
import * as api from '../lib/dinerApi';
import { AllergiesSheet } from '../components/diner/AllergiesSheet';
import { AssistantPanel } from '../components/diner/AssistantPanel';
import type { QuizResult } from '../components/diner/QuickQuiz';
import { BillSheet } from '../components/diner/BillSheet';
import { DishSheet } from '../components/diner/DishSheet';
import { PhotoViewer } from '../components/diner/PhotoViewer';
import { LanguageWelcome } from '../components/diner/LanguageWelcome';
import { MenuPanel } from '../components/diner/MenuPanel';
import { OrderPanel } from '../components/diner/OrderPanel';
import { ReviewsSheet } from '../components/diner/ReviewsSheet';
import { ServiceSheet } from '../components/diner/ServiceSheet';
import { avoids, dishConflicts, rupees } from '../components/diner/DishBits';
import { Sheet } from '../components/ui/Sheet';
import { LiveBackdrop } from '../components/ui/LiveBackdrop';
import { DishCloud } from '../components/diner/DishCloud';
import { useInPhoneFrame, usePhoneScene } from '../components/ui/PhoneFrame';

const RESTAURANT = 'Namma Darshini';
const POLL_MS = 5000;
const REQUEST_HOLD_MS = 3 * 60_000;

type Phase = 'loading' | 'welcome' | 'ready' | 'setup' | 'error';
type SheetName = 'service' | 'allergies' | 'reviews' | 'bill' | 'language' | null;

let msgSeq = 0;
const mid = () => `m${Date.now().toString(36)}${(msgSeq++).toString(36)}`;

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Something went wrong. Try again.';
}

const sameNotes = (a: string[], b: string[]) =>
  a.length === b.length && [...a].map((m) => m.toLowerCase()).sort().join('|') === [...b].map((m) => m.toLowerCase()).sort().join('|');

export function DinerPage() {
  const inPhone = useInPhoneFrame();
  const { tableNumber } = useParams();
  const [search] = useSearchParams();
  const table = Number(tableNumber);
  const token = search.get('t') ?? undefined;
  const storageKey = `smartdine.table.${table}`;

  const [phase, setPhase] = useState<Phase>('loading');
  const [fatal, setFatal] = useState<string | null>(null);
  const [menu, setMenu] = useState<DinerMenuItem[]>([]);
  const [reviews, setReviews] = useState<ReviewsPayload | null>(null);
  const [view, setView] = useState<SessionView | null>(null);
  const [startingLang, setStartingLang] = useState<DinerLanguage | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [thinking, setThinking] = useState(false);
  const [tab, setTab] = useState<DinerTab>('ask');
  const [dishId, setDishId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'bad' } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [requests, setRequests] = useState<Partial<Record<ServiceRequestKind, number>>>({});
  const [requestBusy, setRequestBusy] = useState<ServiceRequestKind | null>(null);
  const [allergyChecked, setAllergyChecked] = useState<Set<string>>(new Set());
  const [loyalty, setLoyalty] = useState<LoyaltyStatus | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [voiceReplies, setVoiceReplies] = useState(() => localStorage.getItem('smartdine.voiceReplies') !== 'off');
  // On by default: Sarvam detects which language the diner spoke, even a mix, and the reply follows it
  const [anyLanguage, setAnyLanguage] = useState(() => localStorage.getItem('smartdine.anyLanguage') !== 'off');
  const [clearing, setClearing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechSeqRef = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const viewRef = useRef<SessionView | null>(null);
  const viewEpochRef = useRef(0);
  const pendingMutationsRef = useRef(0);
  const cartChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const thinkingRef = useRef(false);
  viewRef.current = view;

  const session = view?.session ?? null;
  const lang: DinerLanguage = session?.language ?? 'en';
  const t = STRINGS[lang];
  const menuById = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  const preferences: DinerPreferences = session?.preferences ?? {};
  const sentRequests = useMemo(
    () => new Set((Object.entries(requests) as Array<[ServiceRequestKind, number]>).filter(([, at]) => Date.now() - at < REQUEST_HOLD_MS).map(([k]) => k)),
    [requests]
  );

  const showToast = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    setToast({ text, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  /* ------------------------------ boot ------------------------------ */

  const handleBootError = useCallback((err: unknown) => {
    if (err instanceof ApiError && (err.code === 'MIGRATION_REQUIRED' || err.status === 503)) {
      setFatal(err.message);
      setPhase('setup');
    } else {
      setFatal(errorText(err));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    if (!Number.isInteger(table) || table <= 0) {
      setFatal('This link does not name a table. Scan the QR code on your table.');
      setPhase('error');
      return;
    }
    const ctrl = new AbortController();
    void api.fetchReviews(ctrl.signal).then(setReviews).catch(() => undefined);
    (async () => {
      try {
        setMenu(await api.fetchDinerMenu(ctrl.signal));
        const stored = localStorage.getItem(storageKey);
        if (stored) {
          try {
            const v = await api.getSession(stored, ctrl.signal);
            if (v.session.status !== 'closed') {
              setView(v);
              const history = await api.fetchMessages(stored).catch(() => []);
              setMessages(history.map((m) => ({ id: mid(), role: m.role, text: m.content, via: m.via, lang: m.language })));
              setTab(v.order && !v.cart.item_count ? 'order' : 'ask');
              setPhase('ready');
              return;
            }
          } catch (err) {
            if (err instanceof ApiError && err.status === 503) throw err;
          }
          localStorage.removeItem(storageKey);
        }
        setPhase('welcome');
      } catch (err) {
        if (!ctrl.signal.aborted) handleBootError(err);
      }
    })();
    return () => ctrl.abort();
  }, [table, storageKey, handleBootError]);

  /* ------------------------------ speech ------------------------------ */

  const stopSpeech = useCallback(() => {
    speechSeqRef.current += 1;
    audioRef.current?.pause();
    audioRef.current = null;
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingId(null);
  }, []);

  const playSpeech = useCallback(
    async (id: string, text: string, sessionId: string, language?: DinerLanguage) => {
      stopSpeech();
      const seq = speechSeqRef.current;
      setSpeakingId(id);
      let url: string | null = null;
      try {
        const blob = await api.speak(sessionId, text.slice(0, 1200), language);
        if (seq !== speechSeqRef.current) return;
        url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        const done = () => {
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url!);
            audioUrlRef.current = null;
          }
          if (audioRef.current === audio) audioRef.current = null;
          setSpeakingId((s) => (s === id ? null : s));
        };
        audio.onended = done;
        audio.onerror = done;
        await audio.play();
      } catch {
        if (url && audioUrlRef.current === url) {
          URL.revokeObjectURL(url);
          audioUrlRef.current = null;
        }
        setSpeakingId((s) => (s === id ? null : s));
      }
    },
    [stopSpeech]
  );

  useEffect(() => () => stopSpeech(), [stopSpeech]);

  // The phone's status bar takes the colour of the green wall while the table is open
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', '#1F3A2F');
    return () => {
      if (before) meta?.setAttribute('content', before);
    };
  }, []);

  /* ------------------------------ session ------------------------------ */

  const start = async (language: DinerLanguage) => {
    setStartingLang(language);
    setStartError(null);
    try {
      const started = await api.startSession(table, language, token);
      localStorage.setItem(storageKey, started.session.id);
      setView(started);
      setSuggestions(started.suggestions);
      if (started.joined && started.session.language !== language) {
        // Someone at the table already started; keep their session, switch this phone's view
        const v = await api.updateSession(started.session.id, { language });
        setView(v);
      }
      const history = started.joined ? await api.fetchMessages(started.session.id).catch(() => []) : [];
      const greetId = mid();
      setMessages([
        ...history.map((m) => ({ id: mid(), role: m.role, text: m.content, via: m.via, lang: m.language })),
        { id: greetId, role: 'assistant', text: started.greeting },
      ]);
      setTab(started.order && !started.cart.item_count ? 'order' : 'ask');
      setPhase('ready');
      if (voiceReplies) void playSpeech(greetId, started.greeting, started.session.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) handleBootError(err);
      else setStartError(errorText(err));
    } finally {
      setStartingLang(null);
    }
  };

  // Keep the cart and order in step with the kitchen and other phones at the table
  useEffect(() => {
    if (phase !== 'ready' || !session) return;
    const id = session.id;
    const tick = async () => {
      if (document.visibilityState !== 'visible' || pendingMutationsRef.current > 0) return;
      const epoch = viewEpochRef.current;
      try {
        const v = await api.getSession(id);
        if (epoch !== viewEpochRef.current || pendingMutationsRef.current > 0) return;
        setView((prev) => (prev && prev.session.id === id ? v : prev));
      } catch {
        // A missed poll is fine; the next one catches up
      }
    };
    const timer = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(timer);
  }, [phase, session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const runSessionMutation = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    viewEpochRef.current += 1;
    pendingMutationsRef.current += 1;
    try {
      return await fn();
    } finally {
      viewEpochRef.current += 1;
      pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
    }
  }, []);

  const enqueueCartOp = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = cartChainRef.current.then(fn, fn);
    cartChainRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const applyReply = useCallback((reply: AssistantReply) => {
    viewEpochRef.current += 1;
    setView((prev) => (prev ? { ...prev, cart: reply.cart, session: { ...prev.session, preferences: reply.preferences, cart: reply.cart.lines } } : prev));
    if (reply.service_request) {
      setRequests((r) => ({ ...r, [reply.service_request!.kind]: Date.now() }));
      showToast(`${SERVICE_WORDS[lang][reply.service_request.kind]}: ${t.requested}`);
    }
  }, [lang, t.requested, showToast]);

  const finishTurn = (reply: AssistantReply, sessionId: string) => {
    const id = mid();
    const other = reply.language && reply.language !== lang ? reply.language : undefined;
    setMessages((m) => [...m, { id, role: 'assistant', text: reply.reply, reply, lang: other }]);
    applyReply(reply);
    if (voiceReplies) void playSpeech(id, reply.reply, sessionId, other);
  };

  /** language: what the diner was heard speaking, so the reply follows it (spoken, then checked) */
  const send = async (text: string, via: 'text' | 'chip' | 'voice', language?: DinerLanguage) => {
    if (!session || thinkingRef.current) return;
    stopSpeech();
    const other = language && language !== lang ? language : undefined;
    setMessages((m) => [...m, { id: mid(), role: 'diner', text, via, lang: other }]);
    thinkingRef.current = true;
    setThinking(true);
    try {
      await syncCartNow();
      const reply = await runSessionMutation(() => api.askAssistant(session.id, text, { via, language }));
      finishTurn(reply, session.id);
    } catch (err) {
      setMessages((m) => [...m, { id: mid(), role: 'assistant', text: errorText(err), error: true }]);
    } finally {
      thinkingRef.current = false;
      setThinking(false);
    }
  };

  /** Speech to text only: the words go into the text box for the diner to check, then send. */
  const transcribe = (audio: Blob) => {
    if (!session) return Promise.reject(new Error('The table is not open.'));
    stopSpeech();
    return api.transcribe(session.id, audio, anyLanguage);
  };

  /** The diner starts the chat over: the welcome card comes back, the cart and allergies stay. */
  const clearChat = async () => {
    if (!session || thinkingRef.current) return;
    stopSpeech();
    setClearing(true);
    try {
      await api.clearMessages(session.id);
      setMessages([]);
    } catch (err) {
      showToast(errorText(err), 'bad');
    } finally {
      setClearing(false);
    }
  };

  /* ------------------------------ cart ------------------------------ */

  const [photoId, setPhotoId] = useState<string | null>(null);
  const [pendingAdd, setPendingAdd] = useState<{ id: string; quantity: number; modifiers: string[]; what: string } | null>(null);

  /** Adding a dish the table said it avoids takes a second, deliberate tap. */
  const add = (id: string, quantity = 1, modifiers: string[] = []) => {
    const dish = menuById.get(id);
    if (dish && dishConflicts(dish, preferences.avoid ?? [], Boolean(preferences.veg_only))) {
      const hits = [...dish.allergens, ...dish.diet_flags].filter((a) => avoids(preferences.avoid ?? [], a)).map((a) => ALLERGEN_WORDS[lang][a]);
      if (preferences.veg_only && !dish.is_veg) hits.push('non-veg');
      setPendingAdd({ id, quantity, modifiers, what: lang === 'en' ? hits.join(', ').toLowerCase() : hits.join(', ') });
      return;
    }
    void commitAdd(id, quantity, modifiers);
  };

  const commitAdd = async (id: string, quantity = 1, modifiers: string[] = []) => {
    if (!session) return;
    // Already in the cart with the same notes: just raise the quantity, instantly
    const same = viewRef.current?.cart.lines.find((l) => l.menu_item_id === id && sameNotes(l.modifiers, modifiers));
    if (same) {
      setQty(same.line_id, same.quantity + quantity);
      showToast(`${t.added}: ${quantity > 1 ? `${quantity} × ` : ''}${same.name}`);
      return;
    }
    try {
      await syncCartNow();
      await enqueueCartOp(() =>
        runSessionMutation(async () => {
          const next = await api.addToCart(session.id, id, quantity, modifiers);
          viewRef.current = next;
          setView(next);
        })
      );
      showToast(`${t.added}: ${quantity > 1 ? `${quantity} × ` : ''}${menuById.get(id)?.name ?? ''}`);
    } catch (err) {
      showToast(errorText(err), 'bad');
    }
  };

  /*
   * Quantity changes show at once. The cart is saved a moment after the last tap, so a run
   * of taps becomes one request; until it is saved, polling leaves the cart alone.
   */
  const cartSyncRef = useRef<{ dirty: boolean; timer: number | null; version: number; inFlight: Promise<void> | null }>({ dirty: false, timer: null, version: 0, inFlight: null });

  const syncCartNow = useCallback((): Promise<void> => {
    const sync = cartSyncRef.current;
    if (sync.timer !== null) window.clearTimeout(sync.timer);
    sync.timer = null;
    if (!sync.dirty) return sync.inFlight ?? Promise.resolve();
    sync.dirty = false;
    const version = sync.version;
    const sessionId = viewRef.current?.session.id;
    const run = enqueueCartOp(() =>
      runSessionMutation(async () => {
        const latest = viewRef.current;
        if (!latest || !sessionId) return;
        const lines = latest.cart.lines.map((l) => ({ line_id: l.line_id, menu_item_id: l.menu_item_id, quantity: l.quantity, modifiers: l.modifiers }));
        const next = await api.replaceCart(sessionId, lines);
        // A newer tap is already queued: keep what the diner sees and let that save land
        if (version !== sync.version) return;
        viewRef.current = next;
        setView(next);
      })
    )
      .catch(async (err) => {
        showToast(errorText(err), 'bad');
        if (!sessionId) return;
        try {
          const fresh = await api.getSession(sessionId);
          viewRef.current = fresh;
          setView(fresh);
        } catch {
          // The next poll restores the cart
        }
      })
      .finally(() => {
        pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
        if (sync.inFlight === run) sync.inFlight = null;
      });
    sync.inFlight = run;
    return run;
  }, [enqueueCartOp, runSessionMutation, showToast]);

  const setQty = (lineId: string, qty: number) => {
    const current = viewRef.current;
    if (!current) return;
    const quantity = Math.max(0, Math.min(50, qty));
    const lines = current.cart.lines
      .map((l) => (l.line_id === lineId ? { ...l, quantity, line_total: l.unit_price * quantity } : l))
      .filter((l) => l.quantity > 0);
    const next: SessionView = {
      ...current,
      cart: { lines, item_count: lines.reduce((n, l) => n + l.quantity, 0), subtotal: lines.reduce((n, l) => n + l.line_total, 0) },
      session: { ...current.session, cart: lines.map((l) => ({ line_id: l.line_id, menu_item_id: l.menu_item_id, quantity: l.quantity, modifiers: l.modifiers })) },
    };
    viewRef.current = next;
    setView(next);

    const sync = cartSyncRef.current;
    sync.version += 1;
    viewEpochRef.current += 1;
    if (!sync.dirty) pendingMutationsRef.current += 1;
    sync.dirty = true;
    if (sync.timer !== null) window.clearTimeout(sync.timer);
    sync.timer = window.setTimeout(() => void syncCartNow(), 350);
  };

  // Save a waiting cart change before the page goes away
  useEffect(() => () => void syncCartNow(), [syncCartNow]);

  const decrement = (menuItemId: string) => {
    const line = [...(viewRef.current?.cart.lines ?? [])].reverse().find((l) => l.menu_item_id === menuItemId);
    if (line) void setQty(line.line_id, line.quantity - 1);
  };

  const saveNote = async (note: string) => {
    if (!session) return;
    try {
      await syncCartNow();
      await enqueueCartOp(() =>
        runSessionMutation(async () => {
          const next = await api.updateSession(session.id, { order_note: note });
          viewRef.current = next;
          setView(next);
        })
      );
    } catch (err) {
      showToast(errorText(err), 'bad');
    }
  };

  const place = async (noteOverride?: string) => {
    if (!session || placing) return;
    setPlacing(true);
    try {
      await syncCartNow();
      await enqueueCartOp(() =>
        runSessionMutation(async () => {
          const placed = await api.placeOrder(session.id, noteOverride);
          setView((prev) =>
            prev
              ? {
                  ...prev,
                  session: { ...prev.session, status: 'ordered', cart: [], order_note: '', ticket_id: placed.order.ticket_id },
                  cart: { lines: [], item_count: 0, subtotal: 0 },
                  order: placed.order,
                }
              : prev
          );
          const skipped = placed.unavailable_items ?? [];
          if (skipped.length > 0) {
            void api.fetchDinerMenu().then(setMenu).catch(() => undefined);
            const notice = `${skipped.join(', ')}: ${t.soldOut}. ${t.orderSent}`;
            showToast(notice);
            setMessages((m) => [...m, { id: mid(), role: 'assistant', text: notice }]);
          } else {
            showToast(t.orderSent);
            setMessages((m) => [...m, { id: mid(), role: 'assistant', text: t.orderSent }]);
          }
        })
      );
      setTab('order');
    } catch (err) {
      showToast(errorText(err), 'bad');
    } finally {
      setPlacing(false);
    }
  };

  /* ------------------------------ table services ------------------------------ */

  const callFor = async (kind: ServiceRequestKind, note?: string) => {
    if (!session) return;
    setRequestBusy(kind);
    try {
      await api.requestService(session.id, kind, note);
      setRequests((r) => ({ ...r, [kind]: Date.now() }));
      showToast(`${SERVICE_WORDS[lang][kind]}: ${t.requested}`);
    } catch (err) {
      showToast(errorText(err), 'bad');
    } finally {
      setRequestBusy(null);
    }
  };

  /** The quick questions at the start: keep the answers for the whole table, then ask for dishes that fit. */
  const [quizBusy, setQuizBusy] = useState(false);
  const finishQuiz = async ({ preferences: p, message }: QuizResult) => {
    if (!session || quizBusy) return;
    setQuizBusy(true);
    try {
      const next = await runSessionMutation(() =>
        api.updateSession(session.id, { preferences: p })
      );
      setView(next);
      await send(message, 'chip');
    } catch (err) {
      showToast(errorText(err), 'bad');
    } finally {
      setQuizBusy(false);
    }
  };

  const savePreferences = async (p: { veg_only: boolean; avoid: string[] }) => {
    if (!session) return;
    setSavingPrefs(true);
    try {
      const next = await runSessionMutation(() => api.updateSession(session.id, { preferences: { ...p } }));
      setView(next);
      setSheet(null);
    } catch (err) {
      showToast(errorText(err), 'bad');
    } finally {
      setSavingPrefs(false);
    }
  };

  const openBill = async () => {
    if (!session || !view?.order) return;
    try {
      setBill(await api.fetchBill(view.order.ticket_id, session.id));
      setSheet('bill');
    } catch (err) {
      showToast(errorText(err), 'bad');
    }
  };

  const changeLanguage = async (language: DinerLanguage) => {
    if (!session) return;
    setSheet(null);
    try {
      const next = await runSessionMutation(() => api.updateSession(session.id, { language }));
      setView(next);
    } catch (err) {
      showToast(errorText(err), 'bad');
    }
  };

  const newVisit = () => {
    localStorage.removeItem(storageKey);
    stopSpeech();
    setView(null);
    setMessages([]);
    setLoyalty(null);
    setFeedbackSent(false);
    setRequests({});
    setPhase('welcome');
  };

  // On desktop the wall is drawn outside the phone frame: tell it which tab is open (the light wall during the dark welcome)
  usePhoneScene(phase === 'welcome' || !view ? 'ask' : tab);

  /* ------------------------------ render ------------------------------ */

  if (phase === 'loading') {
    return (
      <div className="kolam-wall flex min-h-[100dvh] items-center justify-center" role="status" aria-label="Loading the menu">
        <Loader2 className="h-8 w-8 animate-spin text-chalk-muted" aria-hidden="true" />
      </div>
    );
  }

  if (phase === 'setup' || phase === 'error') {
    return (
      <div className="steel-canvas flex min-h-[100dvh] flex-col justify-center px-6">
        <div className="mx-auto max-w-md">
          <p className="font-wide text-2xl font-bold">{phase === 'setup' ? STRINGS.en.setupNeeded : 'This table link did not open'}</p>
          <p className="mt-3 text-lg text-ink-2">{fatal}</p>
          {phase === 'setup' && <p className="mt-3 text-ink-2">Ask a member of staff to take your order while this is fixed.</p>}
          <button type="button" onClick={() => window.location.reload()} className="mt-6 h-12 rounded-2xl bg-ink px-6 font-bold text-steel">{STRINGS.en.retry}</button>
        </div>
      </div>
    );
  }

  if (phase === 'welcome' || !view || !session) {
    return (
      <div className="min-h-[100dvh]">
        <LanguageWelcome restaurant={RESTAURANT} tableNumber={table} busy={startingLang} error={startError} onPick={start} />
      </div>
    );
  }

  const cart = view.cart;
  const order = view.order;
  const closed = session.status === 'closed';
  const dish = dishId ? menuById.get(dishId) ?? null : null;
  const tabs: Array<{ id: DinerTab; label: string; Icon: typeof BookOpen; badge?: string }> = [
    { id: 'ask', label: t.tabAsk, Icon: MessagesSquare },
    { id: 'menu', label: t.tabMenu, Icon: BookOpen },
    { id: 'order', label: t.tabOrder, Icon: ShoppingBag, badge: cart.item_count ? String(cart.item_count) : order && order.stage_index < 3 ? '•' : undefined },
  ];

  return (
    <LangContext.Provider value={lang}>
      <div className="relative isolate min-h-[100dvh] pb-[calc(5rem+env(safe-area-inset-bottom))]" lang={lang}>
        {/* Each tab has its own wall: sound rings to talk, steel plates for the menu, ticket rows for the order */}
        {!inPhone && <LiveBackdrop scene={tab} />}
        {/* The floating dishes fill a wide screen's margins; inside the desktop phone there are none */}
        {!inPhone && <DishCloud />}
        {/* Coming in from the language board: the header drops in, the tabs rise from the bottom */}
        <motion.header
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 240, damping: 26 }}
          className="kolam-wall sticky top-0 z-30 pt-[env(safe-area-inset-top)] text-chalk shadow-[0_8px_24px_-14px_rgba(15,42,29,0.7)]"
        >
          <div className="mx-auto flex h-16 max-w-xl items-center gap-2 px-4">
            <div className="min-w-0 flex-1">
              <p className="font-wide truncate text-lg leading-tight font-bold">{RESTAURANT}</p>
              <p className="text-sm text-chalk-muted tnum">{t.table} {table}</p>
            </div>
            <button type="button" onClick={() => setSheet('language')} aria-label={t.language} className="inline-flex h-11 items-center gap-1.5 rounded-2xl px-3 font-semibold text-chalk ring-1 ring-chalk/25 hover:bg-chalk/10">
              <Languages className="h-5 w-5" aria-hidden="true" />
              {DINER_LANGUAGE_INFO[lang].name}
            </button>
            <button type="button" onClick={() => setSheet('service')} aria-label={t.callStaff} className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-turmeric px-3.5 font-bold text-ink">
              <BellRing className="h-5 w-5" aria-hidden="true" />
              <span className={inPhone ? 'hidden' : 'hidden min-[400px]:inline'}>{t.callStaff}</span>
            </button>
          </div>
        </motion.header>

        <AnimatePresence>
          {toast && (
            <motion.p
              key={toast.text}
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={SD_MOTION.micro}
              className={`fixed inset-x-0 top-[calc(4.5rem+env(safe-area-inset-top))] z-40 mx-auto w-fit max-w-[90vw] rounded-full px-4 py-2 font-semibold shadow-lift ${toast.tone === 'ok' ? 'bg-ink text-steel' : 'bg-kumkum text-paper'}`}
            >
              {toast.text}
            </motion.p>
          )}
        </AnimatePresence>

        <motion.main
          key={tab}
          // Opacity only: a transform here would pin the fixed mic bar to this box while it runs
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className={`mx-auto max-w-xl ${tab === 'ask' ? 'pb-36' : ''}`}
        >
          {tab === 'ask' && (
            <AssistantPanel
              tableNumber={table}
              onViewPhoto={setPhotoId}
              messages={messages}
              thinking={thinking}
              suggestions={suggestions}
              menuById={menuById}
              cart={cart}
              preferences={preferences}
              voiceReplies={voiceReplies}
              speakingId={speakingId}
              placing={placing}
              hasOrder={Boolean(order)}
              onToggleVoice={() =>
                setVoiceReplies((v) => {
                  localStorage.setItem('smartdine.voiceReplies', v ? 'off' : 'on');
                  if (v) stopSpeech();
                  return !v;
                })
              }
              onSend={send}
              onTranscribe={transcribe}
              onQuizDone={(r) => void finishQuiz(r)}
              quizBusy={quizBusy}
              onVoiceError={(msg) => showToast(msg, 'bad')}
              onAdd={(id) => add(id)}
              onOpenDish={setDishId}
              onPlaceOrder={() => void place()}
              onReplay={(m) => (speakingId === m.id ? stopSpeech() : void playSpeech(m.id, m.text, session.id, m.lang))}
              anyLanguage={anyLanguage}
              onToggleAnyLanguage={() =>
                setAnyLanguage((v) => {
                  localStorage.setItem('smartdine.anyLanguage', v ? 'off' : 'on');
                  return !v;
                })
              }
              clearing={clearing}
              onClearChat={clearChat}
              onEditPreferences={() => setSheet('allergies')}
            />
          )}
          {tab === 'menu' && (
            <MenuPanel
              onViewPhoto={setPhotoId}
              menu={menu}
              cart={cart}
              preferences={preferences}
              reviews={reviews}
              onAdd={(id) => add(id)}
              onDecrement={decrement}
              onOpenDish={setDishId}
              onOpenAllergies={() => setSheet('allergies')}
              onOpenReviews={() => setSheet('reviews')}
            />
          )}
          {tab === 'order' && (
            <OrderPanel
              onViewPhoto={setPhotoId}
              cart={cart}
              menuById={menuById}
              order={order}
              orderNote={session.order_note}
              closed={closed}
              placing={placing}
              loyalty={loyalty}
              feedbackSent={feedbackSent}
              onSetQty={setQty}
              onNote={saveNote}
              onPlace={place}
              onBrowse={() => setTab('menu')}
              onBill={openBill}
              onAskBill={() => callFor('bill')}
              onFeedback={async (rating, comment) => {
                if (!order) return;
                try {
                  await api.sendFeedback(order.ticket_id, session.id, rating, comment);
                  setFeedbackSent(true);
                } catch (err) {
                  showToast(errorText(err), 'bad');
                }
              }}
              onLoyalty={async (phone, name) => {
                if (!order) return;
                try {
                  setLoyalty(await api.joinLoyalty(order.ticket_id, session.id, phone, name));
                } catch (err) {
                  showToast(errorText(err), 'bad');
                }
              }}
              onNewVisit={newVisit}
            />
          )}
        </motion.main>

        {tab === 'menu' && cart.item_count > 0 && (
          <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 px-3">
            <button type="button" onClick={() => setTab('order')} className="mx-auto flex h-14 w-full max-w-xl items-center justify-between rounded-[22px] bg-leaf px-5 text-paper shadow-lift">
              <span className="flex items-center gap-2.5 font-semibold tnum">
                <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-paper/20 px-2">{cart.item_count}</span>
                {rupees(cart.subtotal)}
              </span>
              <span className="text-lg font-bold">{order ? t.addToOrder : t.yourOrder}</span>
            </button>
          </div>
        )}

        <motion.nav
          aria-label="Sections"
          initial={{ y: 90 }}
          animate={{ y: 0 }}
          transition={{ type: 'spring', stiffness: 240, damping: 26, delay: 0.12 }}
          className="glass-bar fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto grid h-[4.25rem] max-w-xl grid-cols-3 px-2">
            {tabs.map(({ id, label, Icon, badge }) => (
              <li key={id} className="flex">
                <button
                  type="button"
                  onClick={() => setTab(id)}
                  aria-current={tab === id ? 'page' : undefined}
                  className={`relative m-1.5 flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-semibold ${tab === id ? 'glass-pill text-ink' : 'text-ink-2'}`}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {badge && (
                      <span className={`absolute -top-1.5 -right-3 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold tnum ${badge === '•' ? 'bg-turmeric text-ink' : 'bg-kumkum text-paper'}`}>
                        {badge === '•' ? <span className="sr-only">Order in progress</span> : badge}
                        {badge === '•' && <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-ink" />}
                      </span>
                    )}
                  </span>
                  <span className="relative">{label}</span>
                </button>
              </li>
            ))}
          </ul>
        </motion.nav>

        <AnimatePresence>
          {dish && (
            <DishSheet
              key={dish.id}
              dish={dish}
              preferences={preferences}
              reviews={reviews}
              checkRequested={allergyChecked.has(dish.id)}
              onClose={() => setDishId(null)}
              onAdd={(id, q, mods) => {
                add(id, q, mods);
                setDishId(null);
              }}
              onAllergyCheck={(d) => {
                void callFor('allergy_check', `Allergy check: ${d.name}${preferences.avoid?.length ? ` (avoids ${preferences.avoid.join(', ')})` : ''}`);
                setAllergyChecked((s) => new Set(s).add(d.id));
              }}
            />
          )}
          {photoId && menuById.get(photoId) && (
            <PhotoViewer
              key="photo"
              dish={menuById.get(photoId)!}
              preferences={preferences}
              onClose={() => setPhotoId(null)}
              onAdd={(id) => {
                setPhotoId(null);
                add(id);
              }}
              onDetails={(id) => {
                setPhotoId(null);
                setDishId(id);
              }}
            />
          )}
          {pendingAdd && (
            <Sheet
              titleId="conflict-title"
              title={fill(t.conflictTitle, { dish: menuById.get(pendingAdd.id)?.name ?? '', what: pendingAdd.what })}
              subtitle={t.conflictBody}
              onClose={() => setPendingAdd(null)}
              closeLabel={t.close}
              zIndex="z-[60]"
              footer={
                <div className="flex gap-3">
                  <button type="button" onClick={() => setPendingAdd(null)} className="h-12 flex-1 rounded-2xl bg-ink text-lg font-bold text-steel">{t.keepOff}</button>
                  <button
                    type="button"
                    onClick={() => {
                      const p = pendingAdd;
                      setPendingAdd(null);
                      void commitAdd(p.id, p.quantity, p.modifiers);
                    }}
                    className="h-12 flex-1 rounded-2xl font-semibold text-kumkum-deep ring-1 ring-kumkum/40"
                  >
                    {t.addAnyway}
                  </button>
                </div>
              }
            >
              <span />
            </Sheet>
          )}
          {sheet === 'service' && <ServiceSheet sent={sentRequests} busy={requestBusy} onPick={(k) => void callFor(k)} onClose={() => setSheet(null)} />}
          {sheet === 'allergies' && <AllergiesSheet preferences={preferences} saving={savingPrefs} onSave={savePreferences} onClose={() => setSheet(null)} />}
          {sheet === 'reviews' && reviews && <ReviewsSheet reviews={reviews} menuById={menuById} onClose={() => setSheet(null)} />}
          {sheet === 'bill' && bill && <BillSheet bill={bill} asked={sentRequests.has('bill')} onAskBill={() => void callFor('bill')} onClose={() => setSheet(null)} />}
          {sheet === 'language' && (
            <Sheet titleId="lang-title" title={t.language} onClose={() => setSheet(null)} closeLabel={t.close} zIndex="z-50">
              <ul className="flex flex-col gap-1 pb-2">
                {DINER_LANGUAGES.map((l) => (
                  <li key={l}>
                    <button
                      type="button"
                      lang={l}
                      onClick={() => void changeLanguage(l)}
                      aria-current={l === lang}
                      className={`flex w-full items-baseline justify-between rounded-2xl px-4 py-3 text-left ${l === lang ? 'bg-ink text-steel' : 'hover:bg-steel'}`}
                    >
                      <span className="text-2xl font-bold">{DINER_LANGUAGE_INFO[l].name}</span>
                      <span className={l === lang ? 'text-steel/70' : 'text-ink-3'}>{DINER_LANGUAGE_INFO[l].english}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Sheet>
          )}
        </AnimatePresence>
      </div>
    </LangContext.Provider>
  );
}
