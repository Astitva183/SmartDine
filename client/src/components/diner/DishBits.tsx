import { Flame, Star } from 'lucide-react';
import type { AllergenId, DietFlagId, DinerMenuItem } from '@smartdine/shared';
import { useT } from '../../diner/i18n';

/** The FSSAI mark printed on Indian menus: green square-dot for veg, brown triangle for non-veg. */
export function VegMark({ veg, className = '' }: { veg: boolean; className?: string }) {
  return (
    <span
      role="img"
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      className={`inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[3px] border-[1.5px] bg-paper ${veg ? 'border-leaf' : 'border-[#8B4513]'} ${className}`}
    >
      {veg ? (
        <span className="h-[7px] w-[7px] rounded-full bg-leaf" />
      ) : (
        <span className="h-0 w-0 border-x-[4px] border-b-[7px] border-x-transparent border-b-[#8B4513]" />
      )}
    </span>
  );
}

const SPICE_LABEL = ['Mild', 'Medium spicy', 'Spicy'];

/** No flame for mild, one for medium, two for hot. */
export function SpiceMeter({ level }: { level: number }) {
  if (level <= 0) return <span className="text-xs font-semibold text-leaf">{SPICE_LABEL[0]}</span>;
  return (
    <span role="img" aria-label={SPICE_LABEL[level] ?? 'Spicy'} className="inline-flex items-center">
      {Array.from({ length: Math.min(2, level) }, (_, i) => (
        <Flame key={i} aria-hidden="true" className="-mx-px h-3.5 w-3.5 fill-kumkum/85 text-kumkum" />
      ))}
    </span>
  );
}

/**
 * Allergens as words, never as icons alone: a diner with an allergy should not
 * have to decode anything. What the table avoids is shown in solid kumkum.
 */
export function AllergenTags({
  allergens,
  flags = [],
  avoid = [],
  limit,
  size = 'sm',
  tone = 'plain',
}: {
  allergens: AllergenId[];
  flags?: DietFlagId[];
  avoid?: string[];
  limit?: number;
  size?: 'sm' | 'md';
  /** alert: inside the allergy box, every allergen in kumkum. plain: neutral, only what the table avoids is red. */
  tone?: 'plain' | 'alert';
}) {
  const { allergenWord } = useT();
  const items: Array<{ id: AllergenId | DietFlagId; allergen: boolean }> = [
    ...allergens.map((id) => ({ id, allergen: true })),
    ...flags.map((id) => ({ id, allergen: false })),
  ];
  const shown = limit ? items.slice(0, limit) : items;
  const pad = size === 'md' ? 'px-2.5 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map(({ id, allergen }) => {
        const hit = avoids(avoid, id);
        return (
          <span
            key={id}
            className={`inline-flex items-center rounded-full font-semibold ${pad} ${
              hit
                ? 'bg-kumkum text-paper'
                : allergen
                  ? tone === 'alert'
                    ? 'bg-paper text-kumkum-deep ring-1 ring-kumkum/35'
                    : 'bg-steel text-ink ring-1 ring-steel-3'
                  : 'bg-steel text-ink-2'
            }`}
          >
            {allergenWord(id)}
          </span>
        );
      })}
      {limit && items.length > limit && <span className={`rounded-full bg-steel text-ink-2 ${pad}`}>+{items.length - limit}</span>}
    </span>
  );
}

/** Does the table's avoid list (assistant tags) cover this allergen or diet flag? */
export function avoids(avoid: string[], id: AllergenId | DietFlagId) {
  if (avoid.includes(id)) return true;
  if ((id === 'peanuts' || id === 'tree_nuts') && avoid.includes('nuts')) return true;
  return false;
}

export function dishConflicts(item: DinerMenuItem, avoid: string[], vegOnly: boolean) {
  if (vegOnly && !item.is_veg) return true;
  return [...item.allergens, ...item.diet_flags].some((id) => avoids(avoid, id));
}

export function Stars({ value, size = 'sm', className = '' }: { value: number; size?: 'sm' | 'md'; className?: string }) {
  const px = size === 'md' ? 'h-4.5 w-4.5' : 'h-3.5 w-3.5';
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className={`inline-flex items-center gap-px ${className}`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className={`relative inline-block ${px}`} aria-hidden="true">
            <Star className={`absolute inset-0 ${px} text-steel-3`} fill="currentColor" strokeWidth={0} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className={`${px} text-turmeric-deep`} fill="currentColor" strokeWidth={0} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
