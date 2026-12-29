import { useState } from 'react';
import type { DinerPreferences } from '@smartdine/shared';
import { useT } from '../../diner/i18n';
import { Sheet } from '../ui/Sheet';

/** The assistant's avoid tags: peanuts and tree nuts are one "nuts" choice. */
const ALLERGY_TAGS = ['nuts', 'dairy', 'gluten', 'egg', 'mustard', 'sesame'];
const DIET_TAGS = ['onion', 'garlic', 'coconut'];

export function AllergiesSheet({
  preferences,
  saving,
  onSave,
  onClose,
}: {
  preferences: DinerPreferences;
  saving: boolean;
  onSave: (p: { veg_only: boolean; avoid: string[] }) => void;
  onClose: () => void;
}) {
  const { t, avoidWord } = useT();
  const [avoid, setAvoid] = useState<Set<string>>(() => new Set(preferences.avoid ?? []));
  const [veg, setVeg] = useState(Boolean(preferences.veg_only));
  const toggle = (tag: string) =>
    setAvoid((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });

  const Chip = ({ tag, tone }: { tag: string; tone: 'allergen' | 'diet' }) => {
    const on = avoid.has(tag);
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => toggle(tag)}
        className={`min-h-11 rounded-full px-4 py-2 font-semibold ${
          on ? (tone === 'allergen' ? 'bg-kumkum text-paper' : 'bg-ink text-steel') : 'bg-paper text-ink ring-1 ring-steel-3'
        }`}
      >
        {avoidWord(tag)}
      </button>
    );
  };

  return (
    <Sheet
      titleId="allergy-title"
      title={t.allergiesTitle}
      subtitle={t.allergiesHint}
      onClose={onClose}
      closeLabel={t.close}
      zIndex="z-50"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={() => { setAvoid(new Set()); setVeg(false); }} className="h-12 rounded-2xl px-5 font-semibold text-ink-2 ring-1 ring-steel-3">
            {t.clear}
          </button>
          <button type="button" disabled={saving} onClick={() => onSave({ veg_only: veg, avoid: [...avoid] })} className="h-12 flex-1 rounded-2xl bg-ink text-lg font-bold text-steel disabled:opacity-60">
            {t.save}
          </button>
        </div>
      }
    >
      <h3 className="mb-2 text-sm font-semibold text-ink-2">{t.allergyGroup}</h3>
      <div className="flex flex-wrap gap-2">
        {ALLERGY_TAGS.map((tag) => (
          <Chip key={tag} tag={tag} tone="allergen" />
        ))}
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold text-ink-2">{t.dietGroup}</h3>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={veg}
          onClick={() => setVeg((v) => !v)}
          className={`min-h-11 rounded-full px-4 py-2 font-semibold ${veg ? 'bg-leaf text-paper' : 'bg-paper text-ink ring-1 ring-steel-3'}`}
        >
          {t.vegOnly}
        </button>
        {DIET_TAGS.map((tag) => (
          <Chip key={tag} tag={tag} tone="diet" />
        ))}
      </div>
    </Sheet>
  );
}
