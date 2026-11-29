import React, { useState } from 'react';
import { X, Check, ShieldAlert } from 'lucide-react';

const COMMON_ALLERGENS = ['peanuts', 'dairy', 'gluten', 'cashews', 'almonds', 'pistachios'];

export default function DietaryModal({ dietaryPrefs, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({
    vegetarian: Boolean(dietaryPrefs?.vegetarian),
    vegan: Boolean(dietaryPrefs?.vegan),
    jain: Boolean(dietaryPrefs?.jain),
    noOnionGarlic: Boolean(dietaryPrefs?.noOnionGarlic),
    allergies: Array.isArray(dietaryPrefs?.allergies) ? [...dietaryPrefs.allergies] : [],
  }));
  const [customAllergy, setCustomAllergy] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleFlag = (key) => {
    setDraft((prev) => ({
      ...prev,
      [key]: !prev[key],
      ...(key === 'vegan' && !prev.vegan ? { vegetarian: true } : {}),
      ...(key === 'jain' && !prev.jain ? { vegetarian: true, noOnionGarlic: true } : {}),
    }));
  };

  const toggleAllergy = (allergen) => {
    const clean = allergen.toLowerCase();
    setDraft((prev) => {
      const exists = prev.allergies.includes(clean);
      return {
        ...prev,
        allergies: exists
          ? prev.allergies.filter((item) => item !== clean)
          : [...prev.allergies, clean],
      };
    });
  };

  const addCustomAllergy = (e) => {
    e.preventDefault();
    const clean = customAllergy.trim().toLowerCase();
    if (!clean) return;
    if (!draft.allergies.includes(clean)) {
      setDraft((prev) => ({ ...prev, allergies: [...prev.allergies, clean] }));
    }
    setCustomAllergy('');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1612]/70 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Dietary preferences"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#D97706]/30 bg-[#FAF5EE] text-[#1E1612] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1E1612]/10 bg-[#1E1612] px-5 py-4 text-[#FAF5EE]">
          <div>
            <h2 className="font-display text-xl font-bold">Dietary Preferences</h2>
            <p className="text-xs text-[#E7D8C9]">
              Applied automatically to assistant suggestions and menu warnings
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dietary preferences"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { key: 'vegetarian', label: 'Vegetarian' },
              { key: 'vegan', label: 'Vegan' },
              { key: 'jain', label: 'Jain Friendly' },
              { key: 'noOnionGarlic', label: 'No Onion / Garlic' },
            ].map((item) => {
              const active = draft[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleFlag(item.key)}
                  className={`flex min-h-12 items-center justify-between rounded-2xl border-2 px-3.5 py-2.5 text-left text-sm font-bold transition ${
                    active
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#1E1612]/15 bg-white text-[#1E1612] hover:border-[#D97706]'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && <Check className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6B574B]">
              <ShieldAlert className="h-4 w-4 text-[#C2410C]" />
              <span>Allergies to Exclude</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {COMMON_ALLERGENS.map((allergen) => {
                const active = draft.allergies.includes(allergen);
                return (
                  <button
                    key={allergen}
                    type="button"
                    onClick={() => toggleAllergy(allergen)}
                    className={`min-h-12 rounded-full border-2 px-4 py-2 text-sm font-bold capitalize transition ${
                      active
                        ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                        : 'border-[#1E1612]/15 bg-white text-[#1E1612] hover:border-[#C2410C]'
                    }`}
                  >
                    {active ? `No ${allergen}` : allergen}
                  </button>
                );
              })}
              {draft.allergies
                .filter((a) => !COMMON_ALLERGENS.includes(a))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleAllergy(custom)}
                    className="min-h-12 rounded-full border-2 border-[#B91C1C] bg-[#B91C1C] px-4 py-2 text-sm font-bold capitalize text-white"
                  >
                    No {custom} ×
                  </button>
                ))}
            </div>

            <form onSubmit={addCustomAllergy} className="mt-3 flex gap-2">
              <input
                type="text"
                value={customAllergy}
                onChange={(e) => setCustomAllergy(e.target.value)}
                placeholder="Add another allergy (e.g. sesame)"
                className="min-h-12 flex-1 rounded-xl border border-[#1E1612]/20 bg-white px-3.5 text-sm text-[#1E1612] placeholder:text-[#8A7668] focus:border-[#D97706] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-12 rounded-xl bg-[#1E1612] px-4 text-sm font-bold text-[#FAF5EE] hover:bg-[#2E221C]"
              >
                Add
              </button>
            </form>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() =>
                setDraft({
                  vegetarian: false,
                  vegan: false,
                  jain: false,
                  noOnionGarlic: false,
                  allergies: [],
                })
              }
              className="min-h-12 rounded-2xl border border-[#1E1612]/20 bg-white px-4 text-sm font-bold text-[#1E1612] hover:bg-[#F3E9DA]"
            >
              Clear All
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-12 flex-1 rounded-2xl bg-[#D97706] px-4 text-base font-bold text-[#1E1612] shadow hover:bg-[#F59E0B] disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Preferences'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
