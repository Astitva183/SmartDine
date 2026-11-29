import React from 'react';
import { X, Clock, Plus, Minus, Sparkles, AlertTriangle } from 'lucide-react';
import { VegMarker, SpiceMeter, DishFlagBadges } from './DietBadges.jsx';
import DishImage from './DishImage.jsx';
import { formatDishNames, LANGUAGE_PICKER_OPTIONS } from '../utils/localize.js';

export default function DishDetailsModal({
  dish,
  activeLang = 'en',
  cartQty = 0,
  userAllergies = [],
  onClose,
  onAdd,
  onUpdateQty,
  onSeeSimilar,
}) {
  if (!dish) return null;

  const { regionalScript, transliteration } = formatDishNames(dish, activeLang);
  const normalizedAllergies = (userAllergies || []).map((a) =>
    String(a).trim().toLowerCase()
  );
  const matchingAllergens = (dish.allergens || []).filter((a) =>
    normalizedAllergies.some(
      (ua) => a.toLowerCase().includes(ua) || ua.includes(a.toLowerCase())
    )
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1612]/70 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${transliteration} details`}
      onClick={onClose}
    >
      <div
        className="animate-sheet-up max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#D97706]/30 bg-[#FAF5EE] text-[#1E1612] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#1E1612]/10 bg-[#1E1612] px-5 py-4 text-[#FAF5EE]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <VegMarker diet={dish.diet} />
              <span className="rounded-full bg-[#D97706]/25 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-[#FBBF24]">
                {dish.category}
              </span>
              {!dish.available && (
                <span className="rounded-full bg-[#B91C1C] px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
                  Sold Out
                </span>
              )}
            </div>
            {regionalScript && (
              <p className="mt-2 text-lg font-bold text-[#FCD34D]">{regionalScript}</p>
            )}
            <h2 className="font-display text-2xl font-bold leading-tight text-[#FAF5EE]">
              {transliteration}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish details"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#FAF5EE] hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <DishImage
          src={dish.image}
          alt={transliteration}
          loading="eager"
          soldOut={!dish.available}
          wrapperClassName="border-b border-[#1E1612]/10"
          className="h-48 w-full object-cover sm:h-56"
        >
          {!dish.available && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#1E1612]/40">
              <span className="rounded-full bg-[#B91C1C] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white shadow">
                Sold Out
              </span>
            </div>
          )}
        </DishImage>

        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-2xl font-extrabold text-[#1E1612]">₹{dish.price}</span>
            <div className="flex flex-wrap items-center gap-2">
              <SpiceMeter level={dish.spiceLevel} />
              <span className="inline-flex items-center gap-1 rounded-full border border-[#1E1612]/15 bg-[#F3E9DA] px-2.5 py-0.5 text-xs font-semibold text-[#4A3B32]">
                <Clock className="h-3.5 w-3.5 text-[#D97706]" />
                {dish.prepTimeMins} min
              </span>
            </div>
          </div>

          <p className="text-base leading-relaxed text-[#2D221C]">{dish.description}</p>

          {matchingAllergens.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#B91C1C]/40 bg-[#B91C1C]/10 p-3.5 text-sm font-semibold text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <span>
                Allergen alert: This dish contains {matchingAllergens.join(', ')}.
              </span>
            </div>
          )}

          <DishFlagBadges dish={dish} userAllergies={userAllergies} />

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B574B]">
              Ingredients
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(dish.ingredients || []).map((ing) => (
                <span
                  key={ing}
                  className="rounded-xl border border-[#1E1612]/10 bg-white px-2.5 py-1 text-xs font-medium text-[#2D221C]"
                >
                  {ing}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B574B]">
              Multilingual Names
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-1.5 rounded-2xl border border-[#1E1612]/10 bg-[#F3E9DA]/60 p-3 sm:grid-cols-2">
              {LANGUAGE_PICKER_OPTIONS.map((lang) => (
                <div key={lang.code} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#6B574B]">{lang.shortLabel}</span>
                  <span className="truncate font-semibold text-[#1E1612]">
                    {dish.name?.[lang.code] || dish.transliteration}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2">
            {!dish.available ? (
              <div className="space-y-2.5">
                <div className="rounded-2xl border border-[#B91C1C]/30 bg-[#B91C1C]/10 p-3 text-center text-sm font-semibold text-[#991B1B]">
                  Currently sold out in the kitchen.
                </div>
                {onSeeSimilar && (
                  <button
                    type="button"
                    onClick={() => {
                      onSeeSimilar(dish);
                      onClose();
                    }}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#D97706] px-4 py-3 text-base font-bold text-[#1E1612] shadow-sm hover:bg-[#F59E0B]"
                  >
                    <Sparkles className="h-5 w-5" />
                    See Similar Available Dishes
                  </button>
                )}
              </div>
            ) : cartQty > 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E1612] p-2 text-[#FAF5EE]">
                <button
                  type="button"
                  onClick={() => onUpdateQty(dish.id, cartQty - 1)}
                  aria-label="Decrease quantity"
                  className="inline-flex h-12 w-14 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                >
                  <Minus className="h-5 w-5" />
                </button>
                <span className="text-base font-bold">
                  {cartQty} in Cart · ₹{dish.price * cartQty}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateQty(dish.id, cartQty + 1)}
                  aria-label="Increase quantity"
                  className="inline-flex h-12 w-14 items-center justify-center rounded-xl bg-[#D97706] text-[#1E1612] hover:bg-[#F59E0B]"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onAdd(dish.id);
                  onClose();
                }}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-md hover:bg-[#166534]"
              >
                <Plus className="h-5 w-5" />
                Add to Order · ₹{dish.price}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
