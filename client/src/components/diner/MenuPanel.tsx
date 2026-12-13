import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Search, ShieldAlert, X } from 'lucide-react';
import type { CartSummary, DinerMenuItem, DinerPreferences, ReviewsPayload } from '@smartdine/shared';
import { useT } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';
import { AllergenTags, SpiceMeter, Stars, VegMark, avoids, dishConflicts, rupees } from './DishBits';

interface MenuPanelProps {
  menu: DinerMenuItem[];
  cart: CartSummary;
  preferences: DinerPreferences;
  reviews: ReviewsPayload | null;
  onAdd: (id: string) => void;
  onDecrement: (id: string) => void;
  onOpenDish: (id: string) => void;
  onViewPhoto: (id: string) => void;
  onOpenAllergies: () => void;
  onOpenReviews: () => void;
}

type Quick = 'veg' | 'mild' | 'under100' | 'karnataka';

function categoryKey(c: string) {
  return c.trim().toLowerCase().replace(/s$/, '');
}

export function MenuPanel({ menu, cart, preferences, reviews, ...on }: MenuPanelProps) {
  const { t, allergenWord } = useT();
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState<Set<Quick>>(() => new Set(preferences.veg_only ? ['veg'] : []));
  useEffect(() => {
    setQuick((prev) => {
      const hasVeg = prev.has('veg');
      const wantVeg = Boolean(preferences.veg_only);
      if (hasVeg === wantVeg) return prev;
      const next = new Set(prev);
      if (wantVeg) next.add('veg');
      else next.delete('veg');
      return next;
    });
  }, [preferences.veg_only]);
  const avoid = preferences.avoid ?? [];
  const qty = (id: string) => cart.lines.filter((l) => l.menu_item_id === id).reduce((s, l) => s + l.quantity, 0);

  const toggle = (k: Quick) =>
    setQuick((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = menu.filter((m) => {
      if (quick.has('veg') && !m.is_veg) return false;
      if (quick.has('mild') && m.spice_level > 0) return false;
      if (quick.has('under100') && m.price >= 100) return false;
      if (quick.has('karnataka') && !m.tags.includes('karnataka')) return false;
      if (!q) return true;
      return [m.name, m.description, m.category, ...m.aliases, ...m.ingredients, ...m.tags].some((s) => s.toLowerCase().includes(q));
    });
    const groups = new Map<string, { title: string; items: DinerMenuItem[] }>();
    for (const m of shown) {
      const key = categoryKey(m.category);
      const g = groups.get(key) ?? { title: m.category.replace(/^\w/, (c) => c.toUpperCase()), items: [] };
      if (/s$/.test(m.category)) g.title = m.category.replace(/^\w/, (c) => c.toUpperCase());
      g.items.push(m);
      groups.set(key, g);
    }
    // Sold-out dishes sink to the end of their section
    for (const g of groups.values()) g.items.sort((a, b) => Number(b.available) - Number(a.available));
    return [...groups.values()];
  }, [menu, query, quick]);

  const quickChips: Array<{ k: Quick; label: string }> = [
    { k: 'veg', label: t.vegOnly },
    { k: 'mild', label: t.mild },
    { k: 'under100', label: t.under100 },
    { k: 'karnataka', label: t.karnataka },
  ];

  return (
    <div className="px-4 pt-3 pb-10">
      {reviews && (
        <button type="button" onClick={on.onOpenReviews} className="mb-3 flex w-full items-center gap-3 rounded-[20px] bg-paper px-4 py-3 text-left shadow-slip">
          <span className="text-2xl font-bold tnum">{reviews.place.rating.toFixed(1)}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <Stars value={reviews.place.rating} />
            <span className="truncate text-sm text-ink-2">
              {reviews.place.total.toLocaleString('en-IN')} {t.reviews.toLowerCase()}
              {reviews.source === 'google' ? `, ${t.fromGoogle}` : ''}
            </span>
          </span>
          <span className="text-sm font-semibold text-leaf">{t.reviews}</span>
        </button>
      )}

      <label className="glass-track flex h-12 items-center gap-2 rounded-2xl px-3.5">
        <Search className="h-5 w-5 shrink-0 text-ink-3" aria-hidden="true" />
        <span className="sr-only">{t.search}</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} className="h-full min-w-0 flex-1 bg-transparent text-[1.02rem] placeholder:text-ink-3 focus:outline-none" />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label={t.clear} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </label>

      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        <button
          type="button"
          onClick={on.onOpenAllergies}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ${avoid.length ? 'bg-kumkum text-paper' : 'bg-paper text-kumkum-deep ring-1 ring-kumkum/30'}`}
        >
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          {t.allergies}
          {avoid.length > 0 && <span className="rounded-full bg-paper/25 px-1.5 tnum">{avoid.length}</span>}
        </button>
        {quickChips.map(({ k, label }) => (
          <button
            key={k}
            type="button"
            aria-pressed={quick.has(k)}
            onClick={() => toggle(k)}
            className={`relative shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${quick.has(k) ? 'glass-pill-ink text-steel' : 'bg-paper text-ink ring-1 ring-steel-3'}`}
          >
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      {sections.length === 0 && <p className="mt-10 text-center text-ink-2">{t.noMatch}</p>}

      {sections.map((g) => (
        <section key={g.title} className="mt-6" aria-labelledby={`cat-${g.title}`}>
          <h2 id={`cat-${g.title}`} className="font-wide mb-2 text-xl font-bold">
            {g.title} <span className="text-base font-medium text-ink-3 tnum">{g.items.length}</span>
          </h2>
          <ul className="flex flex-col gap-2.5">
            {g.items.map((m) => {
              const n = qty(m.id);
              const conflict = dishConflicts(m, avoid, false);
              const hits = [...m.allergens, ...m.diet_flags].filter((id) => avoids(avoid, id));
              return (
                <li key={m.id} className={`rounded-[22px] bg-paper p-3 shadow-slip ${conflict ? 'ring-2 ring-kumkum/50' : ''}`}>
                  <div className="flex gap-3">
                    <button type="button" onClick={() => on.onViewPhoto(m.id)} aria-label={`${m.name}, photo`} className="shrink-0 self-start rounded-full transition-transform active:scale-95">
                      <SteelPlate menuItemId={m.id} name={m.name} size={92} muted={!m.available} />
                    </button>
                    <button type="button" onClick={() => on.onOpenDish(m.id)} className="flex min-w-0 flex-1 gap-3 text-left" aria-label={`${m.name}, details`}>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <VegMark veg={m.is_veg} />
                          <span className="truncate text-[1.05rem] font-bold">{m.name}</span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 text-sm">
                          <span className="font-semibold tnum">{rupees(m.price)}</span>
                          <SpiceMeter level={m.spice_level} />
                          {!m.available && <span className="rounded-full bg-steel px-2 py-0.5 text-xs font-semibold text-ink-2">{t.soldOut}</span>}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-sm leading-snug text-ink-2">{m.description}</span>
                      </span>
                    </button>
                    <div className="flex shrink-0 flex-col items-end justify-center">
                      {n > 0 ? (
                        <div className="flex items-center rounded-2xl bg-turmeric text-ink">
                          <button type="button" onClick={() => on.onDecrement(m.id)} aria-label={`One less ${m.name}`} className="inline-flex h-11 w-10 items-center justify-center">
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="w-5 text-center font-bold tnum" aria-live="polite">{n}</span>
                          <button type="button" onClick={() => on.onAdd(m.id)} aria-label={`One more ${m.name}`} className="inline-flex h-11 w-10 items-center justify-center">
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!m.available}
                          onClick={() => on.onAdd(m.id)}
                          className="inline-flex h-11 items-center gap-1 rounded-2xl bg-turmeric px-3.5 font-bold text-ink active:scale-95 disabled:bg-steel disabled:text-ink-3"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          {t.add}
                        </button>
                      )}
                    </div>
                  </div>
                  {(m.allergens.length > 0 || conflict) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-dashed border-steel-3 pt-2">
                      {conflict ? (
                        <span className="flex items-center gap-1 text-sm font-bold text-kumkum-deep">
                          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                          {t.safeForYou}: {hits.map(allergenWord).join(', ')}
                        </span>
                      ) : (
                        <>
                          <span className="text-xs font-semibold text-ink-3">{t.contains}</span>
                          <AllergenTags allergens={m.allergens} avoid={avoid} />
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
