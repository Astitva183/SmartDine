import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Check, Globe, Leaf, Loader2, Mic, Plus, SendHorizontal, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { DINER_LANGUAGE_INFO, type AssistantReply, type DinerLanguage, type CartSummary, type DinerMenuItem, type DinerPreferences, type DishRecommendation } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { fill, timeGreeting, useT } from '../../diner/i18n';
import type { ChatMessage } from '../../diner/types';
import { useRecorder } from '../../lib/useRecorder';
import { SteelPlate } from '../ui/SteelPlate';
import { scrollPageToEnd } from '../ui/PhoneFrame';
import { VoiceWaveform } from '../ui/VoiceWaveform';
import { AllergenTags, SpiceMeter, VegMark, dishConflicts, rupees } from './DishBits';
import { QuickQuiz, type QuizResult } from './QuickQuiz';

interface AssistantPanelProps {
  tableNumber: number;
  messages: ChatMessage[];
  thinking: boolean;
  suggestions: string[];
  menuById: Map<string, DinerMenuItem>;
  cart: CartSummary;
  preferences: DinerPreferences;
  voiceReplies: boolean;
  speakingId: string | null;
  placing: boolean;
  hasOrder: boolean;
  onToggleVoice: () => void;
  onSend: (text: string, via: 'text' | 'chip' | 'voice', language?: DinerLanguage) => void;
  /** Speech to text only; the words land in the text box to be checked before sending */
  onTranscribe: (audio: Blob) => Promise<{ text: string; language: DinerLanguage }>;
  onVoiceError: (message: string) => void;
  onAdd: (menuItemId: string) => void;
  onOpenDish: (menuItemId: string) => void;
  onViewPhoto: (menuItemId: string) => void;
  onPlaceOrder: () => void;
  onReplay: (message: ChatMessage) => void;
  onEditPreferences: () => void;
  /** Sarvam detects the spoken language, even a mix, instead of assuming the table's */
  anyLanguage: boolean;
  onToggleAnyLanguage: () => void;
  clearing: boolean;
  onClearChat: () => void;
  /** The quick questions were answered: save them as the table's preferences, then ask */
  onQuizDone: (result: QuizResult) => void;
  quizBusy: boolean;
}

/** Recommendations, plus the dish the diner asked about so they can open or add it. */
function cardsFor(reply: AssistantReply, menuById: Map<string, DinerMenuItem>): DishRecommendation[] {
  const cards = [...reply.recommendations];
  const info = reply.dish_info_id ? menuById.get(reply.dish_info_id) : undefined;
  if (info && !cards.some((c) => c.menu_item_id === info.id)) {
    cards.unshift({ menu_item_id: info.id, name: info.name, price: info.price, reason: info.description });
  }
  return cards;
}

/** Dishes shown on the first screen, skipping any the table avoids or the kitchen has run out of. */
const FAVOURITES = ['masala_dosa', 'idli_vada', 'bisi_bele_bath', 'filter_coffee', 'kesari_bath', 'khara_bath', 'rava_idli', 'tea'];

function WelcomeCard({ tableNumber, menuById, preferences, onOpenDish, anyLanguage }: {
  tableNumber: number;
  menuById: Map<string, DinerMenuItem>;
  preferences: DinerPreferences;
  onOpenDish: (id: string) => void;
  anyLanguage: boolean;
}) {
  const { t, lang } = useT();
  const picks = FAVOURITES.map((id) => menuById.get(id))
    .filter((d): d is DinerMenuItem => Boolean(d && d.available && !dishConflicts(d, preferences.avoid ?? [], Boolean(preferences.veg_only))))
    .slice(0, 4);
  return (
    <motion.li initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SD_MOTION.card} className="kolam-wall overflow-hidden rounded-[28px] px-5 pt-5 pb-4 text-chalk shadow-lift">
      <p className="font-wide text-[1.7rem] leading-tight font-bold">{timeGreeting(lang)}</p>
      <p className="mt-1 text-chalk-muted">{fill(t.tableReady, { n: tableNumber })}</p>
      {anyLanguage && (
        <p className="mt-3 flex items-start gap-2 text-sm text-chalk">
          <Globe className="mt-0.5 h-4 w-4 shrink-0 text-turmeric" aria-hidden="true" />
          {t.anyLanguageHint}
        </p>
      )}
      {picks.length > 0 && (
        <>
          <p className="mt-5 text-sm font-semibold text-turmeric">{t.favourites}</p>
          <ul className="-mx-1 mt-2 grid grid-cols-4 gap-1">
            {picks.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => onOpenDish(d.id)} className="flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-1.5 text-center hover:bg-chalk/8 focus-visible:outline-2 focus-visible:outline-turmeric">
                  <SteelPlate menuItemId={d.id} name={d.name} size={68} />
                  <span className="line-clamp-2 text-[0.8rem] leading-tight font-semibold">{d.name}</span>
                  <span className="text-xs text-chalk-muted tnum">{rupees(d.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </motion.li>
  );
}

function Avatar() {
  return (
    <span aria-hidden="true" className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-leaf text-paper shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
      <Leaf className="h-4 w-4" />
    </span>
  );
}

export function AssistantPanel(props: AssistantPanelProps) {
  const { t, avoidWord, lang } = useT();
  const { messages, thinking, suggestions, menuById, cart, preferences } = props;
  const [draft, setDraft] = useState('');
  // Set while the box holds words that were spoken: the language they were heard in
  const [spoken, setSpoken] = useState<DinerLanguage | null>(null);
  const [writing, setWriting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // Skipping the quick questions holds for the visit, even if the chat is cleared
  const skipKey = `smartdine.quizSkipped.${props.tableNumber}`;
  const [quizSkipped, setQuizSkipped] = useState(() => {
    try {
      return sessionStorage.getItem(skipKey) === '1';
    } catch {
      return false;
    }
  });
  const skipQuiz = () => {
    setQuizSkipped(true);
    try {
      sessionStorage.setItem(skipKey, '1');
    } catch {
      /* private mode: skip for this screen only */
    }
  };
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // The box grows with what is in it, up to five lines, so a long spoken sentence can be read and edited whole
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [draft]);

  /** Spoken words go into the box, after anything already there, ready to edit and send. */
  const onAudio = async (audio: Blob) => {
    setWriting(true);
    try {
      const { text, language } = await props.onTranscribe(audio);
      setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text).slice(0, 500));
      setSpoken(language);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      });
    } catch (err) {
      props.onVoiceError(err instanceof Error ? err.message : 'Could not hear that. Please try again.');
    } finally {
      setWriting(false);
    }
  };
  const recorder = useRecorder((blob) => void onAudio(blob), props.onVoiceError);
  const qtyInCart = (id: string) => cart.lines.filter((l) => l.menu_item_id === id).reduce((s, l) => s + l.quantity, 0);

  /*
   * Keep the newest message in view. The composer and tab bar are fixed over the bottom of
   * the screen, so scroll the page to its very end (past the padding they cover), not just
   * to the last message, which would leave it hidden behind them. Coming back to this tab
   * jumps there at once; a new message scrolls smoothly.
   */
  const firstScroll = useRef(true);
  useEffect(() => {
    const behavior: ScrollBehavior = firstScroll.current ? 'auto' : 'smooth';
    firstScroll.current = false;
    const frame = requestAnimationFrame(() => scrollPageToEnd(behavior));
    return () => cancelAnimationFrame(frame);
  }, [messages.length, thinking]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || thinking) return;
    if (spoken) props.onSend(text, 'voice', spoken);
    else props.onSend(text, 'text');
    setDraft('');
    setSpoken(null);
  };

  const prefChips: string[] = [
    ...(preferences.veg_only ? [t.vegOnly] : []),
    ...(preferences.max_spice === 0 ? [t.mild] : []),
    ...(preferences.budget ? [`≤ ${rupees(preferences.budget)}`] : []),
    ...(preferences.avoid ?? []).map(avoidWord),
  ];
  const firstVisit = !messages.some((m) => m.role === 'diner');
  const quizOn = firstVisit && !quizSkipped && (!thinking || props.quizBusy);
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const chips = lastAssistant?.reply?.question?.options?.length ? [] : (lastAssistant?.reply?.suggestions?.length ? lastAssistant.reply.suggestions : suggestions);

  return (
    <div className="flex flex-col">
      {/* Chat controls: listen for any language, and start the chat over */}
      <div className="mx-4 mt-3 flex min-h-11 items-center gap-2">
        {confirmClear ? (
          <div role="alertdialog" aria-label={t.clearChatAsk} className="flex w-full flex-wrap items-center gap-2 rounded-[20px] bg-paper px-3 py-2 shadow-slip">
            <p className="mr-auto text-sm font-semibold text-ink">{t.clearChatAsk}</p>
            <button type="button" onClick={() => setConfirmClear(false)} className="h-9 rounded-full px-3 text-sm font-semibold text-ink-2 hover:bg-steel">
              {t.keepChat}
            </button>
            <button
              type="button"
              disabled={props.clearing}
              onClick={() => {
                props.onClearChat();
                setConfirmClear(false);
                setDraft('');
                setSpoken(null);
              }}
              className="h-9 rounded-full bg-kumkum px-4 text-sm font-bold text-paper disabled:opacity-60"
            >
              {t.clearChatYes}
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              role="switch"
              aria-checked={props.anyLanguage}
              onClick={props.onToggleAnyLanguage}
              title={t.anyLanguageHint}
              className={`inline-flex h-10 items-center gap-2 rounded-full pr-1.5 pl-3 text-sm font-semibold ring-1 transition-colors ${
                props.anyLanguage ? 'bg-leaf text-paper ring-leaf' : 'bg-paper text-ink-2 ring-steel-3'
              }`}
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              {t.anyLanguage}
              <span aria-hidden="true" className={`relative ml-0.5 h-6 w-10 rounded-full transition-colors ${props.anyLanguage ? 'bg-paper/30' : 'bg-steel-3'}`}>
                <motion.span
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-paper shadow"
                  animate={{ left: props.anyLanguage ? 18 : 2 }}
                  transition={SD_MOTION.spring}
                />
              </span>
            </button>
            {!firstVisit && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={thinking || props.clearing}
                className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-2 hover:bg-paper disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t.clearChat}
              </button>
            )}
          </>
        )}
      </div>

      {prefChips.length > 0 && !firstVisit && (
        <button
          type="button"
          onClick={props.onEditPreferences}
          className="mx-4 mt-3 flex items-center gap-2 self-start rounded-full bg-paper px-3 py-1.5 text-left text-sm text-ink-2 ring-1 ring-steel-3"
        >
          <span className="font-semibold text-ink">{t.allergiesTitle}:</span>
          <span className="line-clamp-1">{prefChips.join(', ')}</span>
        </button>
      )}

      <ol className="flex flex-col gap-5 px-4 pt-4 pb-20" aria-live="polite" aria-relevant="additions">
        {firstVisit && <WelcomeCard tableNumber={props.tableNumber} menuById={menuById} preferences={preferences} onOpenDish={props.onViewPhoto} anyLanguage={props.anyLanguage} />}
        {messages.map((m) =>
          m.role === 'diner' ? (
            <motion.li key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SD_MOTION.card} className="flex flex-col items-end">
              {m.via === 'voice' && (
                <span className="mb-1 flex items-center gap-1 text-xs text-ink-3">
                  <Mic className="h-3 w-3" aria-hidden="true" />
                  {t.heard}
                  {m.lang && <>, {DINER_LANGUAGE_INFO[m.lang].name}</>}
                </span>
              )}
              <p className="max-w-[85%] rounded-[22px] rounded-br-md bg-ink px-4 py-2.5 text-[1.02rem] leading-snug text-steel">{m.text}</p>
            </motion.li>
          ) : (
            <motion.li key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SD_MOTION.card} className="flex gap-2.5">
              <Avatar />
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <p className={`max-w-[95%] text-[1.06rem] leading-relaxed ${m.error ? 'text-kumkum-deep' : 'text-ink'}`}>{m.text}</p>
                  {!m.error && (
                    <button
                      type="button"
                      onClick={() => props.onReplay(m)}
                      aria-label="Play this reply aloud"
                      className={`-mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${props.speakingId === m.id ? 'bg-turmeric text-ink' : 'text-ink-3 hover:bg-paper'}`}
                    >
                      <Volume2 className={`h-4 w-4 ${props.speakingId === m.id ? 'animate-pulse' : ''}`} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {m.reply && cardsFor(m.reply, menuById).length > 0 && (
                  <ul className="-mr-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pr-4 pb-2 [scrollbar-width:none]">
                    {cardsFor(m.reply, menuById).map((r, i) => {
                      const dish = menuById.get(r.menu_item_id);
                      const n = qtyInCart(r.menu_item_id);
                      return (
                        <motion.li
                          key={r.menu_item_id}
                          initial={{ opacity: 0, x: 24 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ ...SD_MOTION.card, delay: 0.08 * i }}
                          className="flex w-[15.5rem] shrink-0 snap-start flex-col overflow-hidden rounded-[24px] bg-paper shadow-slip"
                        >
                          <button
                            type="button"
                            onClick={() => props.onViewPhoto(r.menu_item_id)}
                            aria-label={`${r.name}, photo`}
                            className="kolam-wall relative flex h-36 items-end justify-center overflow-hidden"
                          >
                            <SteelPlate menuItemId={r.menu_item_id} name={r.name} size={150} className="translate-y-7 transition-transform duration-300 hover:scale-105" />
                            <span className="absolute top-2.5 right-2.5 rounded-full bg-ink/70 px-2.5 py-1 text-sm font-bold text-chalk tnum">{rupees(r.price)}</span>
                          </button>
                          <button type="button" onClick={() => props.onOpenDish(r.menu_item_id)} className="flex flex-1 flex-col px-3.5 pt-3 text-left" aria-label={`${r.name}, details`}>
                            <span className="flex items-center gap-1.5">
                              {dish && <VegMark veg={dish.is_veg} />}
                              <span className="truncate font-bold">{r.name}</span>
                              {dish && <SpiceMeter level={dish.spice_level} />}
                            </span>
                            <span className="mt-1 line-clamp-3 text-sm leading-snug text-ink-2">{r.reason}</span>
                            {dish && dish.allergens.length > 0 && (
                              <span className="mt-2 block"><AllergenTags allergens={dish.allergens} avoid={preferences.avoid} limit={3} /></span>
                            )}
                          </button>
                          <div className="p-3">
                            <button
                              type="button"
                              onClick={() => props.onAdd(r.menu_item_id)}
                              aria-label={`${t.add} ${r.name}`}
                              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-turmeric font-bold text-ink active:scale-95"
                            >
                              {n > 0 ? <><Check className="h-4 w-4" aria-hidden="true" />{n}</> : <><Plus className="h-4 w-4" aria-hidden="true" />{t.add}</>}
                            </button>
                          </div>
                        </motion.li>
                      );
                    })}
                  </ul>
                )}

                {m.reply?.question && m.reply.question.options.length > 0 && m.id === lastAssistant?.id && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.reply.question.options.map((o) => (
                      <button key={o} type="button" onClick={() => props.onSend(o, 'chip')} className="rounded-full bg-turmeric-tint px-4 py-2 font-semibold text-ink ring-1 ring-turmeric-deep/30">
                        {o}
                      </button>
                    ))}
                  </div>
                )}

                {m.reply?.confirm_order && m.id === lastAssistant?.id && cart.item_count > 0 && (
                  <div className="mt-3 rounded-[22px] bg-paper p-4 shadow-slip">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-bold">{t.confirmTitle}</p>
                      {(m.reply.cart.item_count !== cart.item_count || m.reply.cart.subtotal !== cart.subtotal) && (
                        <span className="text-xs font-semibold text-leaf-deep tnum">{cart.item_count} {cart.item_count === 1 ? 'item' : 'items'}</span>
                      )}
                    </div>
                    <ul className="mt-2 space-y-1 text-ink-2">
                      {cart.lines.map((l) => (
                        <li key={l.line_id} className="flex justify-between gap-3">
                          <span>{l.quantity} × {l.name}{l.modifiers.length ? <span className="text-ink-3">, {l.modifiers.join(', ')}</span> : null}</span>
                          <span className="tnum">{rupees(l.line_total)}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      disabled={props.placing}
                      onClick={props.onPlaceOrder}
                      className="mt-3 flex h-12 w-full items-center justify-center rounded-2xl bg-leaf text-lg font-bold text-paper disabled:opacity-60"
                    >
                      {props.placing ? t.placing : `${props.hasOrder ? t.addToOrder : t.placeOrder}, ${rupees(cart.subtotal)}`}
                    </button>
                  </div>
                )}
              </div>
            </motion.li>
          )
        )}
        {quizOn && <QuickQuiz menuById={menuById} preferences={preferences} busy={props.quizBusy || thinking} onDone={props.onQuizDone} onSkip={skipQuiz} />}
        {firstVisit && !thinking && !quizOn && (
          <li className="-mt-2 flex flex-wrap gap-2 pl-[2.6rem]">
            {prefChips.length === 0 && (
              <button type="button" onClick={() => props.onSend(t.noAllergiesMsg, 'chip')} className="rounded-full bg-paper px-4 py-2 font-semibold text-ink shadow-slip ring-1 ring-steel-3">
                {t.noAllergies}
              </button>
            )}
            <button type="button" onClick={props.onEditPreferences} className="rounded-full bg-ink px-4 py-2 font-semibold text-steel">
              {prefChips.length ? fill(t.keptInMind, { list: prefChips.join(', ') }) : t.setAllergies}
            </button>
          </li>
        )}
        {thinking && (
          <li className="flex items-center gap-2.5" role="status">
            <Avatar />
            <span className="flex items-center gap-1" aria-label={t.thinking}>
              {[0, 1, 2].map((i) => (
                <motion.span key={i} className="h-2 w-2 rounded-full bg-leaf" animate={{ opacity: [0.25, 1, 0.25] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.18 }} />
              ))}
            </span>
          </li>
        )}
      </ol>

      {/* Composer: sits above the tab bar */}
      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20">
        <div className="mx-auto max-w-xl px-3">
          {/* Spoken words are in the box: say so, and which language they were heard in */}
          {spoken && draft && !writing && recorder.state !== 'recording' && (
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SD_MOTION.micro}
              className="mb-2 flex w-fit items-center gap-1.5 rounded-full bg-paper/95 px-3 py-1.5 text-sm font-semibold text-ink-2 shadow-slip ring-1 ring-steel-3"
            >
              <Mic className="h-3.5 w-3.5 text-leaf" aria-hidden="true" />
              <span>
                {t.fixHeard}
                {spoken !== lang && <span className="text-leaf-deep">, {DINER_LANGUAGE_INFO[spoken].name}</span>}
              </span>
            </motion.p>
          )}
          {chips.length > 0 && !thinking && !draft && !writing && !quizOn && recorder.state !== 'recording' && (
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
              {chips.map((s) => (
                <button key={s} type="button" onClick={() => props.onSend(s, 'chip')} className="shrink-0 rounded-full bg-paper/95 px-3.5 py-2 text-sm font-semibold text-ink shadow-slip ring-1 ring-steel-3">
                  {s}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={submit} className="glass-bar flex items-end gap-2 rounded-[26px] p-2">
            {recorder.state === 'recording' ? (
              <>
                <button type="button" onClick={() => recorder.stop(true)} aria-label="Cancel recording" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-paper">
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <VoiceWaveform active levels={recorder.levels} tone="bg-leaf" />
                  <span className="truncate text-sm font-semibold text-ink-2">{t.listening}</span>
                  <span className="ml-auto text-sm text-ink-3 tnum">0:{String(recorder.seconds).padStart(2, '0')}</span>
                </div>
                <button type="button" onClick={() => recorder.stop()} aria-label="Send what I said" className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-kumkum text-paper shadow-lift">
                  <Square className="h-5 w-5 fill-current" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={props.onToggleVoice}
                  aria-pressed={props.voiceReplies}
                  aria-label={props.voiceReplies ? t.voiceOn : t.voiceOff}
                  title={props.voiceReplies ? t.voiceOn : t.voiceOff}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-paper"
                >
                  {props.voiceReplies ? <Volume2 className="h-5 w-5" aria-hidden="true" /> : <VolumeX className="h-5 w-5" aria-hidden="true" />}
                </button>
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">{spoken ? t.fixHeard : t.askPlaceholder}</span>
                  {writing && (
                    <span role="status" className="absolute inset-0 flex items-center gap-2 px-1 text-[1.02rem] font-semibold text-ink-2">
                      <Loader2 className="h-4 w-4 animate-spin text-leaf" aria-hidden="true" />
                      {t.writing}
                    </span>
                  )}
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    disabled={writing}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (!e.target.value) setSpoken(null);
                    }}
                    onKeyDown={(e) => {
                      // Enter sends, Shift+Enter starts a new line; never mid-way through typing a word in an Indic keyboard
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    placeholder={writing ? '' : t.askPlaceholder}
                    maxLength={500}
                    enterKeyHint="send"
                    className="block max-h-[8.5rem] min-h-12 w-full resize-none rounded-2xl bg-transparent px-1 py-3 text-[1.02rem] leading-snug text-ink placeholder:text-ink-3 focus:outline-none"
                  />
                </label>
                {draft.trim() && !writing ? (
                  <>
                    {/* Say more: the next words are added to the end of the box */}
                    {recorder.state !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => void recorder.start()}
                        aria-label={t.holdToTalk}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 ring-1 ring-steel-3 hover:bg-paper"
                      >
                        <Mic className="h-5 w-5" aria-hidden="true" />
                      </button>
                    )}
                    <button type="submit" disabled={thinking} aria-label={t.send} className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ink text-steel disabled:opacity-50">
                      <SendHorizontal className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={writing || recorder.state === 'unsupported'}
                    onClick={() => void recorder.start()}
                    aria-label={t.holdToTalk}
                    className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-turmeric text-ink shadow-lift ring-4 ring-turmeric/25 disabled:opacity-40"
                  >
                    <Mic className="h-6 w-6" aria-hidden="true" />
                    {props.anyLanguage && (
                      <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-leaf text-paper ring-2 ring-paper">
                        <Globe className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                )}
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
