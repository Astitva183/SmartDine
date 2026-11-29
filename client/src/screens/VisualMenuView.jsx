import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Sparkles,
  X,
  Info,
  SlidersHorizontal,
} from 'lucide-react';
import { MENU_CATEGORIES, formatDishNames } from '../utils/localize.js';
import { VegMarker, SpiceMeter, DishFlagBadges } from '../components/DietBadges.jsx';
import DishImage from '../components/DishImage.jsx';

const DIET_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'veg', label: 'Veg' },
  { id: 'non-veg', label: 'Non-Veg' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'jain', label: 'Jain' },
];

const PRICE_FILTERS = [
  { id: 'all', label: 'All Prices', max: null },
  { id: '100', label: 'Under ₹100', max: 100 },
  { id: '150', label: 'Under ₹150', max: 150 },
  { id: '200', label: 'Under ₹200', max: 200 },
];

const SPICE_FILTERS = [
  { id: 'all', label: 'All Spice', max: null },
  { id: 'mild', label: 'Mild (1–2)', max: 2 },
  { id: 'medium', label: 'Medium (1–3)', max: 3 },
];

export default function VisualMenuView({
  menu = [],
  cart = { items: [] },
  activeLang = 'en',
  dietaryPrefs = {},
  busyDishId = null,
  onAddDish,
  onUpdateQty,
  onSelectDishDetails,
  similarTargetDish = null,
  onChangeSimilarTarget,
}) {
  const [category, setCategory] = useState('All');
  const [diet, setDiet] = useState('all');
  const [priceFilter, setPriceFilter] = useState('all');
  const [spiceFilter, setSpiceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [applySessionDietary, setApplySessionDietary] = useState(false);

  const cartQtyMap = useMemo(() => {
    const map = new Map();
    for (const item of cart?.items || []) {
      map.set(item.dishId, (map.get(item.dishId) || 0) + item.quantity);
    }
    return map;
  }, [cart]);

  const hasSessionDietary = Boolean(
    dietaryPrefs?.vegetarian ||
      dietaryPrefs?.vegan ||
      dietaryPrefs?.jain ||
      dietaryPrefs?.noOnionGarlic ||
      (dietaryPrefs?.allergies && dietaryPrefs.allergies.length > 0)
  );

  const userAllergies = dietaryPrefs?.allergies || [];

  const filteredMenu = useMemo(() => {
    if (similarTargetDish) {
      const target = similarTargetDish;
      return menu
        .filter((dish) => dish.available && dish.id !== target.id)
        .map((dish) => {
          let score = 0;
          if (dish.category === target.category) score += 50;
          if (dish.diet === target.diet) score += 30;
          if (Math.abs(dish.spiceLevel - target.spiceLevel) <= 1) score += 15;
          if (Math.abs(dish.price - target.price) <= 60) score += 10;
          return { dish, score };
        })
        .sort((a, b) => b.score - a.score || a.dish.price - b.dish.price)
        .slice(0, 6)
        .map((entry) => entry.dish);
    }

    const maxPrice = PRICE_FILTERS.find((p) => p.id === priceFilter)?.max ?? null;
    const maxSpice = SPICE_FILTERS.find((s) => s.id === spiceFilter)?.max ?? null;
    const q = search.trim().toLowerCase();

    return menu.filter((dish) => {
      if (category !== 'All' && dish.category !== category) return false;
      if (diet === 'veg' && dish.diet !== 'veg') return false;
      if (diet === 'non-veg' && dish.diet !== 'non-veg') return false;
      if (diet === 'vegan' && !dish.isVegan) return false;
      if (diet === 'jain' && !dish.isJainFriendly) return false;
      if (maxPrice !== null && dish.price > maxPrice) return false;
      if (maxSpice !== null && dish.spiceLevel > maxSpice) return false;

      if (applySessionDietary) {
        if (dietaryPrefs?.vegetarian && dish.diet !== 'veg') return false;
        if (dietaryPrefs?.vegan && !dish.isVegan) return false;
        if (dietaryPrefs?.jain && !dish.isJainFriendly) return false;
        if (dietaryPrefs?.noOnionGarlic && dish.containsOnionGarlic) return false;
        if (userAllergies.length > 0) {
          const hasAllergy = (dish.allergens || []).some((a) =>
            userAllergies.some(
              (ua) =>
                a.toLowerCase().includes(ua.toLowerCase()) ||
                ua.toLowerCase().includes(a.toLowerCase())
            )
          );
          if (hasAllergy) return false;
        }
      }

      if (q) {
        const haystack = [
          dish.id,
          dish.transliteration,
          dish.category,
          dish.description,
          ...Object.values(dish.name || {}),
          ...(dish.ingredients || []),
          ...(dish.aliases || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    menu,
    category,
    diet,
    priceFilter,
    spiceFilter,
    search,
    applySessionDietary,
    dietaryPrefs,
    userAllergies,
    similarTargetDish,
  ]);

  const resetFilters = () => {
    setCategory('All');
    setDiet('all');
    setPriceFilter('all');
    setSpiceFilter('all');
    setSearch('');
    setApplySessionDietary(false);
    onChangeSimilarTarget?.(null);
  };

  return (
    <div className="space-y-4">
      {/* Search + Filter Controls */}
      <div className="space-y-3 rounded-3xl border border-[#1E1612]/10 bg-[#FFFDF9] p-4 shadow-sm">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B574B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                onChangeSimilarTarget?.(null);
                setSearch(e.target.value);
              }}
              placeholder="Search dishes, ingredients, or script (e.g. Dosa, ಮುದ್ದೆ, paneer)…"
              aria-label="Search menu dishes"
              className="min-h-12 w-full rounded-2xl border border-[#1E1612]/15 bg-[#FAF5EE] pr-4 pl-10 text-sm font-medium text-[#1E1612] placeholder:text-[#8A7668] focus:border-[#D97706] focus:outline-none"
            />
          </div>

          {hasSessionDietary && (
            <button
              type="button"
              onClick={() => setApplySessionDietary((v) => !v)}
              className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl border-2 px-4 text-xs font-extrabold transition ${
                applySessionDietary
                  ? 'border-[#15803D] bg-[#15803D] text-white'
                  : 'border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {applySessionDietary ? 'Dietary Filter: ON' : 'Apply My Dietary Prefs'}
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          {['All', ...MENU_CATEGORIES].map((cat) => {
            const active = !similarTargetDish && category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  onChangeSimilarTarget?.(null);
                  setCategory(cat);
                }}
                className={`min-h-12 shrink-0 rounded-2xl border px-4 text-sm font-bold transition ${
                  active
                    ? 'border-[#1E1612] bg-[#1E1612] text-[#FBBF24] shadow-sm'
                    : 'border-[#1E1612]/15 bg-[#FAF5EE] text-[#1E1612] hover:border-[#D97706]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Diet + Price + Spice Filters */}
        <div className="flex flex-wrap gap-2">
          <div className="flex flex-wrap gap-1.5">
            {DIET_FILTERS.map((opt) => {
              const active = diet === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChangeSimilarTarget?.(null);
                    setDiet(opt.id);
                  }}
                  className={`min-h-12 rounded-xl border px-3 text-xs font-bold transition ${
                    active
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#1E1612]/15 bg-white text-[#2D221C] hover:border-[#D97706]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRICE_FILTERS.map((opt) => {
              const active = priceFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChangeSimilarTarget?.(null);
                    setPriceFilter(opt.id);
                  }}
                  className={`min-h-12 rounded-xl border px-3 text-xs font-bold transition ${
                    active
                      ? 'border-[#D97706] bg-[#D97706] text-[#1E1612]'
                      : 'border-[#1E1612]/15 bg-white text-[#2D221C] hover:border-[#D97706]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SPICE_FILTERS.map((opt) => {
              const active = spiceFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChangeSimilarTarget?.(null);
                    setSpiceFilter(opt.id);
                  }}
                  className={`min-h-12 rounded-xl border px-3 text-xs font-bold transition ${
                    active
                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                      : 'border-[#1E1612]/15 bg-white text-[#2D221C] hover:border-[#C2410C]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Similar Available Banner */}
      {similarTargetDish && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#D97706] bg-[#FEF3C7] px-4 py-3 text-[#1E1612]">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-5 w-5 text-[#C2410C]" />
            <span>
              Showing available alternatives similar to{' '}
              <strong>{similarTargetDish.transliteration}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onChangeSimilarTarget?.(null)}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-[#1E1612] px-3.5 text-xs font-bold text-[#FAF5EE]"
          >
            <X className="h-4 w-4" />
            Show Full Menu
          </button>
        </div>
      )}

      {/* Results Summary */}
      <div className="flex items-center justify-between px-1 text-xs font-bold text-[#6B574B]">
        <span>
          Showing {filteredMenu.length} dish{filteredMenu.length === 1 ? '' : 'es'}
        </span>
        {(category !== 'All' ||
          diet !== 'all' ||
          priceFilter !== 'all' ||
          spiceFilter !== 'all' ||
          search ||
          applySessionDietary ||
          similarTargetDish) && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-12 rounded-xl px-3 text-[#C2410C] underline underline-offset-2 hover:bg-[#F3E9DA]"
          >
            Reset all filters
          </button>
        )}
      </div>

      {/* Dishes Grid */}
      {filteredMenu.length === 0 ? (
        <div className="rounded-3xl border border-[#1E1612]/15 bg-white p-8 text-center">
          <p className="font-display text-lg font-bold text-[#1E1612]">
            No dishes match these filters
          </p>
          <p className="mt-1 text-sm text-[#6B574B]">
            Try widening your price, spice, or dietary filter.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 min-h-12 rounded-2xl bg-[#1E1612] px-5 text-sm font-bold text-[#FBBF24]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {filteredMenu.map((dish) => {
            const { regionalScript, transliteration } = formatDishNames(dish, activeLang);
            const qty = cartQtyMap.get(dish.id) || 0;
            const isBusy = busyDishId === dish.id;
            const soldOut = !dish.available;

            return (
              <article
                key={dish.id}
                className={`dish-card flex flex-col justify-between rounded-3xl border p-4 shadow-sm transition ${
                  soldOut
                    ? 'border-[#1E1612]/15 bg-[#F3E9DA]/60 opacity-90'
                    : 'border-[#1E1612]/12 bg-[#FFFDF9] hover:border-[#D97706]/50'
                }`}
              >
                <div>
                  <DishImage
                    src={dish.image}
                    alt={transliteration}
                    soldOut={soldOut}
                    wrapperClassName="mb-3 rounded-2xl cursor-pointer"
                    className="h-40 w-full object-cover transition duration-300 hover:scale-[1.02] sm:h-44"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDishDetails(dish)}
                      aria-label={`View ${transliteration} details`}
                      className="absolute inset-0 focus:outline-none"
                    />
                    {soldOut && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#1E1612]/45">
                        <span className="rounded-full bg-[#B91C1C] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white shadow-md">
                          Sold Out
                        </span>
                      </div>
                    )}
                  </DishImage>

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <VegMarker diet={dish.diet} />
                        <span className="rounded-full bg-[#F3E9DA] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#57453A]">
                          {dish.category}
                        </span>
                        {soldOut && (
                          <span className="rounded-full bg-[#B91C1C] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">
                            Sold Out
                          </span>
                        )}
                      </div>

                      {regionalScript && (
                        <p className="mt-2 text-base font-bold text-[#C2410C]">
                          {regionalScript}
                        </p>
                      )}
                      <h3 className="font-display text-lg font-bold leading-snug text-[#1E1612]">
                        {transliteration}
                      </h3>
                    </div>

                    <span className="shrink-0 rounded-2xl bg-[#1E1612] px-3 py-1.5 text-base font-extrabold tabular-nums text-[#FBBF24]">
                      ₹{dish.price}
                    </span>
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-[#4A3B32]">
                    {dish.description}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <SpiceMeter level={dish.spiceLevel} />
                    <DishFlagBadges dish={dish} userAllergies={userAllergies} />
                  </div>

                  <p className="mt-2.5 line-clamp-2 text-xs text-[#6B574B]">
                    <span className="font-bold text-[#4A3B32]">Ingredients:</span>{' '}
                    {(dish.ingredients || []).join(', ')}
                  </p>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#1E1612]/10 pt-3">
                  <button
                    type="button"
                    onClick={() => onSelectDishDetails(dish)}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[#1E1612]/20 bg-white px-3.5 text-xs font-bold text-[#1E1612] hover:bg-[#F3E9DA]"
                  >
                    <Info className="h-4 w-4 text-[#D97706]" />
                    Details
                  </button>

                  {soldOut ? (
                    <div className="flex flex-1 items-center gap-2">
                      <button
                        type="button"
                        disabled
                        className="min-h-12 flex-1 cursor-not-allowed rounded-2xl bg-[#E5DACB] px-3 text-xs font-bold text-[#6B574B]"
                      >
                        Sold Out
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSimilarTarget?.(dish)}
                        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-[#D97706] px-3.5 text-xs font-extrabold text-[#1E1612] hover:bg-[#F59E0B]"
                      >
                        <Sparkles className="h-4 w-4" />
                        See similar available
                      </button>
                    </div>
                  ) : qty > 0 ? (
                    <div className="flex flex-1 items-center justify-between rounded-2xl bg-[#1E1612] p-0.5 text-[#FAF5EE]">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateQty(dish.id, qty - 1)}
                        aria-label={`Decrease ${transliteration}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="px-2 text-sm font-extrabold tabular-nums">
                        {qty} added
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateQty(dish.id, qty + 1)}
                        aria-label={`Increase ${transliteration}`}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#D97706] text-[#1E1612] hover:bg-[#F59E0B] disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onAddDish(dish.id)}
                      className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm hover:bg-[#166534] disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" />
                      {isBusy ? 'Adding…' : 'Add'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
