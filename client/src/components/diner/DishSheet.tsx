import { useState } from 'react';
import { Minus, Plus, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { ALLERGY_KITCHEN_NOTE, allergenOfIngredient, type DinerMenuItem, type DinerPreferences, type ReviewsPayload } from '@smartdine/shared';
import { dishPhotoUrl } from '../../data/dishPhotos';
import { useT } from '../../diner/i18n';
import { Sheet } from '../ui/Sheet';
import { SteelPlate } from '../ui/SteelPlate';
import { AllergenTags, SpiceMeter, VegMark, avoids, rupees } from './DishBits';
import { ReviewCard } from './ReviewCard';

interface DishSheetProps {
  dish: DinerMenuItem;
  preferences: DinerPreferences;
  reviews: ReviewsPayload | null;
  checkRequested: boolean;
  onClose: () => void;
  onAdd: (id: string, quantity: number, modifiers: string[]) => void;
  onAllergyCheck: (dish: DinerMenuItem) => void;
}

export function DishSheet({ dish, preferences, reviews, checkRequested, onClose, onAdd, onAllergyCheck }: DishSheetProps) {
  const { t, allergenWord } = useT();
  const [qty, setQty] = useState(1);
  const [mods, setMods] = useState<string[]>([]);
  const avoid = preferences.avoid ?? [];
  const photo = dishPhotoUrl(dish.id);
  const hits = [...dish.allergens, ...dish.diet_flags].filter((id) => avoids(avoid, id));
  const vegConflict = preferences.veg_only && !dish.is_veg;
  const dishReviews = reviews?.reviews.filter((r) => r.dishes.includes(dish.id)).slice(0, 3) ?? [];
  const toggleMod = (m: string) => setMods((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));

  return (
    <Sheet
      titleId="dish-title"
      title={
        <span className="flex items-center gap-2">
          <VegMark veg={dish.is_veg} className="mt-1" />
          {dish.name}
        </span>
      }
      subtitle={
        <span className="flex items-center gap-3">
          <span className="font-semibold text-ink tnum">{rupees(dish.price)}</span>
          <SpiceMeter level={dish.spice_level} />
          {dish.protein_level >= 2 && <span className="text-sm">High protein</span>}
        </span>
      }
      onClose={onClose}
      closeLabel={t.close}
      zIndex="z-50"
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-2xl bg-steel">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="One less" className="inline-flex h-12 w-11 items-center justify-center">
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="w-6 text-center text-lg font-bold tnum" aria-live="polite">{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))} aria-label="One more" className="inline-flex h-12 w-11 items-center justify-center">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            disabled={!dish.available}
            onClick={() => onAdd(dish.id, qty, mods)}
            className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-turmeric text-lg font-bold text-ink disabled:bg-steel disabled:text-ink-3"
          >
            {dish.available ? `${t.add}, ${rupees(dish.price * qty)}` : t.soldOut}
          </button>
        </div>
      }
    >
      {photo && (
        <div className="kolam-wall relative mb-5 flex h-48 items-center justify-center overflow-hidden rounded-[24px]">
          <span aria-hidden="true" className="absolute h-56 w-56 rounded-full bg-leaf/35 blur-2xl" />
          <SteelPlate menuItemId={dish.id} name={dish.name} size={208} className="relative translate-y-6" />
        </div>
      )}
      <p className="text-[1.05rem] leading-relaxed text-ink">{dish.description}</p>
      {dish.tags.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {dish.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-leaf-tint px-2.5 py-0.5 text-xs font-semibold text-leaf-deep capitalize">{tag}</span>
          ))}
        </p>
      )}

      {/* Allergy box first: it is the part that can hurt someone */}
      <section aria-labelledby="dish-allergy" className={`mt-5 rounded-[22px] p-4 ${dish.allergens.length || hits.length || vegConflict ? 'bg-kumkum-tint' : 'bg-leaf-tint'}`}>
        <h3 id="dish-allergy" className="flex items-center gap-2 font-bold">
          {dish.allergens.length ? <ShieldAlert className="h-5 w-5 text-kumkum" aria-hidden="true" /> : <ShieldCheck className="h-5 w-5 text-leaf" aria-hidden="true" />}
          {t.allergyInfo}
        </h3>
        {(hits.length > 0 || vegConflict) && (
          <p className="mt-2 rounded-xl bg-kumkum px-3 py-2 font-bold text-paper">
            {t.safeForYou}: {[...hits.map(allergenWord), ...(vegConflict ? ['Non-veg'] : [])].join(', ')}
          </p>
        )}
        <div className="mt-2.5">
          {dish.allergens.length ? <AllergenTags allergens={dish.allergens} avoid={avoid} size="md" tone="alert" /> : <p className="text-ink-2">{t.noAllergens}</p>}
        </div>
        {dish.diet_flags.length > 0 && (
          <p className="mt-2 text-sm text-ink-2">
            Also has: {dish.diet_flags.map(allergenWord).join(', ')}
          </p>
        )}
        <p className="mt-3 text-sm leading-relaxed text-ink-2">{ALLERGY_KITCHEN_NOTE}</p>
        <button
          type="button"
          disabled={checkRequested}
          onClick={() => onAllergyCheck(dish)}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-2xl bg-paper px-4 py-2 font-semibold text-kumkum-deep ring-1 ring-kumkum/30 disabled:text-leaf-deep disabled:ring-leaf/30"
        >
          {checkRequested ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
          {checkRequested ? t.checkRequested : t.askStaffCheck}
        </button>
      </section>

      <section aria-labelledby="dish-ingredients" className="mt-5">
        <h3 id="dish-ingredients" className="font-bold">{t.whatsIn}</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {dish.ingredients.map((ing) => {
            const allergen = allergenOfIngredient(ing);
            const hit = allergen ? avoids(avoid, allergen) : false;
            return (
              <li
                key={ing}
                className={`rounded-full px-3 py-1 text-sm capitalize ${
                  hit ? 'bg-kumkum font-bold text-paper' : allergen ? 'bg-paper font-semibold text-kumkum-deep ring-1 ring-kumkum/40' : 'bg-steel text-ink'
                }`}
              >
                {ing}
                {allergen && <span className="sr-only"> ({allergenWord(allergen)})</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {dish.preparation && (
        <section aria-labelledby="dish-prep" className="mt-5">
          <h3 id="dish-prep" className="font-bold">{t.howMade}</h3>
          <p className="mt-1.5 leading-relaxed text-ink-2">{dish.preparation}</p>
        </section>
      )}

      {dish.valid_modifiers.length > 0 && (
        <section aria-labelledby="dish-notes" className="mt-5">
          <h3 id="dish-notes" className="font-bold">{t.notes}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {dish.valid_modifiers.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mods.includes(m)}
                onClick={() => toggleMod(m)}
                className={`relative rounded-full px-3.5 py-2 text-sm font-semibold ${mods.includes(m) ? 'glass-pill-ink text-steel' : 'bg-paper text-ink ring-1 ring-steel-3'}`}
              >
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {dishReviews.length > 0 && (
        <section aria-labelledby="dish-reviews" className="mt-6 border-t border-steel-2 pt-5">
          <h3 id="dish-reviews" className="flex items-center gap-2 font-bold">
            <Sparkles className="h-4 w-4 text-turmeric-deep" aria-hidden="true" />
            {t.whatDinersSay}
          </h3>
          <div className="mt-3 flex flex-col gap-5">
            {dishReviews.map((r) => (
              <ReviewCard key={r.id} review={r} compact />
            ))}
          </div>
          {reviews?.source === 'sample' && <p className="mt-3 text-xs text-ink-3">{t.sampleReviews}</p>}
        </section>
      )}
    </Sheet>
  );
}
