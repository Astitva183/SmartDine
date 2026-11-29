import React from 'react';
import { Flame, Leaf, AlertTriangle } from 'lucide-react';

export function VegMarker({ diet = 'veg', size = 'md' }) {
  const isVeg = diet === 'veg';
  const boxCls = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const dotCls = size === 'sm' ? 'h-2 w-2' : 'h-2.5 w-2.5';
  return (
    <span
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] border-2 bg-white ${boxCls} ${
        isVeg ? 'border-[#15803D]' : 'border-[#B91C1C]'
      }`}
    >
      <span
        className={`rounded-full ${dotCls} ${
          isVeg ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
        }`}
      />
    </span>
  );
}

export function SpiceMeter({ level = 1, compact = false }) {
  const clamped = Math.min(5, Math.max(1, Number(level) || 1));
  const label =
    clamped <= 1 ? 'Mild' : clamped === 2 ? 'Gentle' : clamped === 3 ? 'Medium' : 'Spicy';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
        clamped >= 4
          ? 'border-[#C2410C]/35 bg-[#C2410C]/10 text-[#9A3412]'
          : 'border-[#D97706]/35 bg-[#D97706]/10 text-[#92400E]'
      }`}
      title={`Spice level ${clamped} of 5 (${label})`}
    >
      <Flame className="h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
      {!compact && <span>{label}</span>}
      <span className="tabular-nums">{clamped}/5</span>
    </span>
  );
}

export function DishFlagBadges({ dish, userAllergies = [], showAllergens = true }) {
  if (!dish) return null;
  const normalizedUserAllergies = (userAllergies || []).map((a) =>
    String(a).trim().toLowerCase()
  );

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {dish.isVegan && (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#15803D]/30 bg-[#15803D]/10 px-2 py-0.5 text-xs font-semibold text-[#15803D]">
          <Leaf className="h-3 w-3" />
          Vegan
        </span>
      )}
      {dish.isJainFriendly && (
        <span className="inline-flex items-center rounded-full border border-[#15803D]/30 bg-[#15803D]/10 px-2 py-0.5 text-xs font-semibold text-[#15803D]">
          Jain
        </span>
      )}
      {!dish.containsOnionGarlic && !dish.isJainFriendly && (
        <span className="inline-flex items-center rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2 py-0.5 text-xs font-semibold text-[#92400E]">
          No Onion/Garlic
        </span>
      )}
      {showAllergens &&
        (dish.allergens || []).map((allergen) => {
          const isMatch = normalizedUserAllergies.some((ua) =>
            allergen.toLowerCase().includes(ua) || ua.includes(allergen.toLowerCase())
          );
          return (
            <span
              key={allergen}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                isMatch
                  ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                  : 'border-[#1E1612]/15 bg-[#F3E9DA] text-[#57453A]'
              }`}
            >
              {isMatch && <AlertTriangle className="h-3 w-3" />}
              Contains {allergen}
            </span>
          );
        })}
    </div>
  );
}
