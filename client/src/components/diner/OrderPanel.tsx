import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ChefHat, Clock, MessageCircle, Minus, Plus, Receipt, Star, Trash2, UtensilsCrossed } from 'lucide-react';
import { ORDER_STAGES, type CartSummary, type DinerMenuItem, type LoyaltyStatus, type OrderView } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { ITEM_WORDS, STAGE_WORDS, fill, useT } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';
import { rupees } from './DishBits';

interface OrderPanelProps {
  cart: CartSummary;
  menuById?: Map<string, DinerMenuItem>;
  order: OrderView | null;
  orderNote: string;
  closed: boolean;
  placing: boolean;
  loyalty: LoyaltyStatus | null;
  feedbackSent: boolean;
  onSetQty: (lineId: string, qty: number) => void;
  onNote: (note: string) => void;
  onPlace: (note?: string) => void;
  onBrowse: () => void;
  onViewPhoto?: (id: string) => void;
  onBill: () => void;
  onAskBill: () => void;
  onFeedback: (rating: number, comment: string) => Promise<void>;
  onLoyalty: (phone: string, name: string) => Promise<void>;
  onNewVisit: () => void;
}

const ITEM_TONE: Record<string, string> = {
  new: 'bg-steel text-ink-2',
  acknowledged: 'bg-steel text-ink-2',
  preparing: 'bg-turmeric-tint text-ink',
  ready: 'bg-leaf-tint text-leaf-deep',
  cannot_make: 'bg-kumkum-tint text-kumkum-deep',
  removed: 'bg-steel text-ink-3 line-through',
};

export function OrderPanel(props: OrderPanelProps) {
  const { t, lang } = useT();
  const { cart, menuById, order, onViewPhoto } = props;
  const [note, setNote] = useState(props.orderNote);
  useEffect(() => setNote(props.orderNote), [props.orderNote]);
  const soldOutInCart = cart.lines.filter((l) => menuById?.get(l.menu_item_id)?.available === false);
  const availableLinesInCart = cart.lines.filter((l) => menuById?.get(l.menu_item_id)?.available !== false);

  if (props.closed) {
    return (
      <div className="flex flex-col items-center px-6 pt-16 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-leaf text-paper"><Check className="h-8 w-8" aria-hidden="true" /></span>
        <p className="font-wide mt-5 text-2xl font-bold">{t.closedThanks}</p>
        <button type="button" onClick={props.onNewVisit} className="mt-8 h-12 rounded-2xl bg-ink px-6 text-lg font-bold text-steel">{t.newVisit}</button>
      </div>
    );
  }

  const served = order ? order.stage_index >= 3 : false;

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-12">
      {order && <Tracker order={order} />}

      {order && (
        <div className="flex gap-2.5">
          <button type="button" onClick={props.onBill} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-paper font-bold shadow-slip">
            <Receipt className="h-5 w-5" aria-hidden="true" />
            {t.getBill}
          </button>
          <button type="button" onClick={props.onBrowse} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-paper font-bold shadow-slip">
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t.orderMore}
          </button>
        </div>
      )}

      {cart.item_count > 0 ? (
        <section aria-labelledby="cart-title" className="rounded-[26px] bg-paper p-4 shadow-slip">
          <h2 id="cart-title" className="font-wide text-xl font-bold">{order ? t.addToOrder : t.yourOrder}</h2>
          <ul className="mt-3 flex flex-col divide-y divide-steel-2">
            {cart.lines.map((l) => {
              const soldOut = menuById?.get(l.menu_item_id)?.available === false;
              return (
                <li key={l.line_id} className={`flex items-center gap-3 py-3 ${soldOut ? 'opacity-70' : ''}`}>
                  <button type="button" onClick={() => onViewPhoto?.(l.menu_item_id)} aria-label={`${l.name}, photo`} className="shrink-0 rounded-full active:scale-95">
                    <SteelPlate menuItemId={l.menu_item_id} name={l.name} size={60} muted={soldOut} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-bold ${soldOut ? 'line-through text-ink-3' : ''}`}>{l.name}</p>
                    {soldOut && (
                      <span className="mt-0.5 inline-block rounded-full bg-kumkum-tint px-2 py-0.5 text-xs font-bold text-kumkum-deep">
                        {t.soldOut}
                      </span>
                    )}
                    {l.modifiers.length > 0 && <p className="truncate text-sm text-ink-2">{l.modifiers.join(', ')}</p>}
                    <p className="text-sm text-ink-2 tnum">{rupees(l.line_total)}</p>
                  </div>
                  <div className="flex items-center rounded-2xl bg-steel">
                    <button type="button" onClick={() => props.onSetQty(l.line_id, l.quantity - 1)} aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One less ${l.name}`} className="inline-flex h-11 w-10 items-center justify-center">
                      {l.quantity === 1 ? <Trash2 className="h-4 w-4 text-kumkum" aria-hidden="true" /> : <Minus className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <span className="w-5 text-center font-bold tnum">{l.quantity}</span>
                    <button type="button" disabled={soldOut} onClick={() => props.onSetQty(l.line_id, l.quantity + 1)} aria-label={`One more ${l.name}`} className="inline-flex h-11 w-10 items-center justify-center disabled:opacity-35">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {soldOutInCart.length > 0 && (
            <p role="status" className="mt-2 rounded-2xl bg-kumkum-tint px-3.5 py-2.5 text-sm font-semibold text-kumkum-deep">
              {soldOutInCart.map((l) => l.name).join(', ')}: {t.soldOut}.{' '}
              {availableLinesInCart.length > 0 ? 'Only available items will be ordered.' : 'Remove sold-out items to order.'}
            </p>
          )}
          <label className="mt-2 block">
            <span className="text-sm font-semibold text-ink-2">{t.kitchenNote}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => note !== props.orderNote && props.onNote(note)}
              maxLength={250}
              rows={2}
              placeholder={t.kitchenNoteHint}
              className="mt-1 w-full resize-none rounded-2xl bg-steel/70 px-3.5 py-2.5 text-ink placeholder:text-ink-3 focus:bg-paper focus:ring-2 focus:ring-turmeric focus:outline-none"
            />
          </label>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-ink-2">{t.subtotal}</span>
            <span className="text-2xl font-bold tnum">{rupees(cart.subtotal)}</span>
          </div>
          <p className="text-right text-xs text-ink-3">{t.taxesAtBill}</p>
          <button
            type="button"
            disabled={props.placing || availableLinesInCart.length === 0}
            onClick={() => props.onPlace(note)}
            className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-leaf text-lg font-bold text-paper shadow-lift disabled:opacity-60"
          >
            <ChefHat className="h-5 w-5" aria-hidden="true" />
            {props.placing ? t.placing : order ? t.addToOrder : t.placeOrder}
          </button>
        </section>
      ) : (
        !order && (
          <div className="flex flex-col items-center px-4 pt-14 text-center">
            <UtensilsCrossed className="h-10 w-10 text-ink-3" aria-hidden="true" />
            <p className="mt-4 max-w-xs text-lg text-ink-2">{t.emptyCart}</p>
            <button type="button" onClick={props.onBrowse} className="mt-6 h-12 rounded-2xl bg-turmeric px-6 font-bold text-ink">{t.browseMenu}</button>
          </div>
        )
      )}

      {order && served && !order.has_feedback && !props.feedbackSent && <FeedbackCard onSend={props.onFeedback} />}
      {(props.feedbackSent || order?.has_feedback) && <p className="rounded-2xl bg-leaf-tint px-4 py-3 font-semibold text-leaf-deep">{t.rateThanks}</p>}
      {order && <LoyaltyCard loyalty={props.loyalty} onJoin={props.onLoyalty} />}
      {order && (
        <button type="button" onClick={props.onAskBill} className="self-center text-sm font-semibold text-ink-2 underline underline-offset-4">
          {t.askForBill}
        </button>
      )}
      <span className="sr-only" aria-live="polite">{order ? STAGE_WORDS[lang][order.stage] : ''}</span>
    </div>
  );
}

function Tracker({ order }: { order: OrderView }) {
  const { t, lang } = useT();
  const live = order.items.filter((i) => i.status !== 'removed');
  return (
    <section aria-labelledby="track-title" className="overflow-hidden rounded-[26px] bg-chalk-board text-chalk shadow-lift">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div>
          <p className="text-sm text-chalk-muted tnum">{order.order_code}</p>
          <h2 id="track-title" className="font-wide mt-0.5 text-2xl font-bold">{STAGE_WORDS[lang][order.stage]}</h2>
        </div>
        {order.estimate_minutes !== null && order.stage_index < 3 && (
          <div className="text-right">
            <p className="flex items-center justify-end gap-1.5 text-2xl font-bold tnum">
              <Clock className="h-5 w-5 text-turmeric" aria-hidden="true" />~{order.estimate_minutes} {t.minutes}
            </p>
            <p className="max-w-[9rem] text-xs leading-tight text-chalk-muted">{t.estimateNote}</p>
          </div>
        )}
      </div>

      <ol className="mt-5 grid grid-cols-4 gap-1.5 px-5" aria-label="Order progress">
        {ORDER_STAGES.map((stage, i) => {
          const done = i <= order.stage_index;
          const current = i === order.stage_index;
          return (
            <li key={stage} className="flex flex-col gap-2" aria-current={current ? 'step' : undefined}>
              <span className="relative h-1.5 overflow-hidden rounded-full bg-chalk-line">
                {done && (
                  <motion.span
                    layoutId={undefined}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ ...SD_MOTION.card, delay: i * 0.08 }}
                    className={`absolute inset-0 origin-left rounded-full ${current && order.stage_index < 3 ? 'bg-turmeric' : 'bg-[#7FD3A0]'}`}
                  />
                )}
              </span>
              <span className={`text-xs leading-tight ${done ? 'font-semibold text-chalk' : 'text-chalk-muted'}`}>{STAGE_WORDS[lang][stage]}</span>
            </li>
          );
        })}
      </ol>

      <ul className="mt-4 flex flex-col gap-2 border-t border-chalk-line px-5 py-4">
        {live.map((it) => {
          const status = it.status in ITEM_TONE ? it.status : 'new';
          const s = { tone: ITEM_TONE[status], label: ITEM_WORDS[lang][status as keyof (typeof ITEM_WORDS)['en']] };
          return (
            <li key={it.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="font-semibold">{it.quantity} × {it.name}</span>
                {it.modifiers.length > 0 && <span className="block truncate text-sm text-chalk-muted">{it.modifiers.join(', ')}</span>}
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.tone}`}>{s.label}</span>
            </li>
          );
        })}
        {order.note && <li className="text-sm text-chalk-muted">“{order.note}”</li>}
      </ul>
    </section>
  );
}

function FeedbackCard({ onSend }: { onSend: (rating: number, comment: string) => Promise<void> }) {
  const { t } = useT();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="rate-title" className="rounded-[26px] bg-paper p-4 shadow-slip">
      <h2 id="rate-title" className="font-wide text-xl font-bold">{t.rate}</h2>
      <div className="mt-3 flex gap-1" role="radiogroup" aria-label={t.rate}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} stars`} onClick={() => setRating(n)} className="inline-flex h-12 w-12 items-center justify-center rounded-xl">
            <Star className={`h-9 w-9 ${n <= rating ? 'fill-turmeric text-turmeric-deep' : 'text-steel-3'}`} aria-hidden="true" />
          </button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} placeholder={t.commentHint} className="mt-3 w-full resize-none rounded-2xl bg-steel/70 px-3.5 py-2.5 placeholder:text-ink-3 focus:bg-paper focus:ring-2 focus:ring-turmeric focus:outline-none" />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onSend(rating, comment.trim()).finally(() => setBusy(false));
            }}
            className="mt-3 h-12 w-full rounded-2xl bg-ink text-lg font-bold text-steel disabled:opacity-60"
          >
            {t.sendRating}
          </button>
        </>
      )}
    </section>
  );
}

function LoyaltyCard({ loyalty, onJoin }: { loyalty: LoyaltyStatus | null; onJoin: (phone: string, name: string) => Promise<void> }) {
  const { t } = useT();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const digits = phone.replace(/[\s()-]/g, '');
  const valid = /^0?[6-9]\d{9}$/.test(digits) || /^\+[1-9]\d{7,14}$/.test(digits);

  if (loyalty) {
    return (
      <section className="flex items-center gap-3 rounded-[26px] bg-leaf-tint p-4">
        <MessageCircle className="h-6 w-6 shrink-0 text-leaf" aria-hidden="true" />
        <p className="font-semibold text-leaf-deep">
          {fill(t.joined, { points: loyalty.points })} <span className="font-normal text-ink-2">({loyalty.phone_masked}, +{loyalty.points_this_order})</span>
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="loyalty-title" className="rounded-[26px] bg-paper p-4 shadow-slip">
      <h2 id="loyalty-title" className="flex items-center gap-2 font-wide text-xl font-bold">
        <MessageCircle className="h-5 w-5 text-leaf" aria-hidden="true" />
        {t.loyaltyTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.loyaltyBody}</p>
      <div className="mt-3 flex flex-col gap-2">
        <label className="block">
          <span className="sr-only">{t.phone}</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder={t.phone} className="h-12 w-full rounded-2xl bg-steel/70 px-3.5 placeholder:text-ink-3 focus:bg-paper focus:ring-2 focus:ring-turmeric focus:outline-none" />
        </label>
        <label className="block">
          <span className="sr-only">{t.name}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder={t.name} maxLength={60} className="h-12 w-full rounded-2xl bg-steel/70 px-3.5 placeholder:text-ink-3 focus:bg-paper focus:ring-2 focus:ring-turmeric focus:outline-none" />
        </label>
        <label className="flex items-start gap-3 py-1 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 accent-leaf" />
          <span>{t.consent}</span>
        </label>
        <button
          type="button"
          disabled={!valid || !consent || busy}
          onClick={async () => {
            setBusy(true);
            await onJoin(phone, name.trim()).finally(() => setBusy(false));
          }}
          className="h-12 rounded-2xl bg-leaf text-lg font-bold text-paper disabled:bg-steel disabled:text-ink-3"
        >
          {t.join}
        </button>
      </div>
    </section>
  );
}
