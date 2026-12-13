import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, X } from 'lucide-react';
import type { DinerMenuItem, DinerPreferences, SpiceLevel } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { fill, useT } from '../../diner/i18n';
import { SteelPlate } from '../ui/SteelPlate';

type Mood = 'snack' | 'meal' | 'sweet' | 'drink' | 'surprise';
type Party = 1 | 2 | 3 | 4 | 5;
type Diet = 'veg' | 'vegan' | 'jain' | 'any';
/** Per dish. The menu runs from ₹25 to ₹140, so these are the limits that change anything. */
type Budget = 50 | 100 | null;
type Step = 'mood' | 'party' | 'diet' | 'spice' | 'budget' | 'allergy';

/** The assistant's avoid tags: peanuts and tree nuts are one "nuts" choice. */
const ALLERGY_TAGS = ['nuts', 'dairy', 'gluten', 'egg', 'mustard', 'sesame', 'coconut'];
/** What each diet leaves out, ticked for the diner on the allergy question */
const DIET_TAGS: Record<Diet, string[]> = { veg: [], vegan: ['dairy', 'egg'], jain: ['onion', 'garlic'], any: [] };
const MOOD_DISH: Record<Mood, string> = { snack: 'idli_vada', meal: 'bisi_bele_bath', sweet: 'kesari_bath', drink: 'filter_coffee', surprise: 'masala_dosa' };

export interface QuizResult {
  /** null clears a limit the table had; a question not answered leaves it as it was */
  preferences: Omit<DinerPreferences, 'max_spice' | 'budget'> & { max_spice?: SpiceLevel | null; budget?: number | null };
  /** What to ask the assistant once the answers are saved, in the table's language */
  message: string;
}

/**
 * A few one-tap questions before the first suggestion. Each answer moves on. Skip leaves
 * one question as it was and moves on; the cross closes them all. Back, or a tap on the
 * progress bar, returns to an earlier question with its answer still marked.
 */
export function QuickQuiz({ menuById, preferences, busy, onDone, onSkip }: {
  menuById: Map<string, DinerMenuItem>;
  preferences: DinerPreferences;
  busy: boolean;
  onDone: (result: QuizResult) => void;
  /** Close the questions altogether */
  onSkip: () => void;
}) {
  const { t, avoidWord } = useT();
  const reduce = useReducedMotion();
  const [mood, setMood] = useState<Mood | null>(null);
  const [party, setParty] = useState<Party | null>(null);
  const [diet, setDiet] = useState<Diet | null>(null);
  const [spice, setSpice] = useState<SpiceLevel | null>(null);
  const [budget, setBudget] = useState<Budget | undefined>(undefined);
  const [avoid, setAvoid] = useState<Set<string>>(() => new Set((preferences.avoid ?? []).filter((a) => ALLERGY_TAGS.includes(a))));
  const [skipped, setSkipped] = useState<Set<Step>>(() => new Set());
  const [idx, setIdx] = useState(0);
  const [furthest, setFurthest] = useState(0);

  // Sweets and drinks have no spice to ask about
  const stepsFor = (m: Mood | null): Step[] =>
    m === 'sweet' || m === 'drink' ? ['mood', 'party', 'diet', 'budget', 'allergy'] : ['mood', 'party', 'diet', 'spice', 'budget', 'allergy'];
  const steps = stepsFor(mood);
  const step = steps[Math.min(idx, steps.length - 1)];
  const answered: Record<Step, boolean> = {
    mood: mood !== null,
    party: party !== null,
    diet: diet !== null,
    spice: spice !== null,
    budget: budget !== undefined,
    allergy: false,
  };

  const goTo = (i: number) => {
    setIdx(i);
    setFurthest((f) => Math.max(f, i));
  };
  /**
   * After an answer: on to the next question still open. Coming back to change an earlier
   * answer returns the diner to where they were, past the ones already answered or skipped.
   */
  const advance = (from: Step, list = steps) => {
    setSkipped((s) => {
      const n = new Set(s);
      n.delete(from);
      return n;
    });
    const i = list.indexOf(from);
    if (i >= list.length - 1) return;
    const open = list.findIndex((s, j) => j > i && !answered[s] && !skipped.has(s));
    goTo(open === -1 ? list.length - 1 : open);
  };

  const finish = ({ none = false, skipAllergy = false } = {}) => {
    const dietTags = diet ? DIET_TAGS[diet] : [];
    const current = preferences.avoid ?? [];
    let avoidOut: string[] | undefined;
    if (skipAllergy) {
      // Allergies not answered: keep what the table had, plus what the diet leaves out
      avoidOut = dietTags.length ? [...new Set([...current, ...dietTags])] : undefined;
    } else {
      const picked = none ? [] : [...avoid];
      const kept = current.filter((a) => !ALLERGY_TAGS.includes(a));
      avoidOut = [...new Set([...picked, ...dietTags, ...kept])];
    }
    const ask = { snack: t.msgSnack, meal: t.msgMeal, sweet: t.msgSweet, drink: t.msgDrink, surprise: t.msgSurprise }[mood ?? 'surprise'];
    const who = party === null ? '' : party === 1 ? t.partyMsg1 : fill(t.partyMsgN, { n: party === 5 ? '5+' : party });
    // Only say "no allergies" when the diner said so; a skipped question claims nothing
    const noneSaid = !skipAllergy && (none || avoid.size === 0) && dietTags.length === 0;
    onDone({
      preferences: {
        veg_only: diet ? diet !== 'any' : Boolean(preferences.veg_only),
        ...(avoidOut ? { avoid: avoidOut } : {}),
        // "The spicier the better" clears any limit
        ...(spice !== null ? { max_spice: spice === 2 ? null : spice } : {}),
        ...(budget !== undefined ? { budget } : {}),
      },
      message: [who, noneSaid ? t.noAllergiesMsg : '', ask].filter(Boolean).join(' '),
    });
  };

  /** Skip leaves this question as it was, and moves on */
  const skipOne = () => {
    if (step === 'allergy') {
      finish({ skipAllergy: true });
      return;
    }
    if (step === 'mood') setMood(null);
    if (step === 'party') setParty(null);
    if (step === 'diet') setDiet(null);
    if (step === 'spice') setSpice(null);
    if (step === 'budget') setBudget(undefined);
    setSkipped((s) => new Set(s).add(step));
    goTo(Math.min(idx + 1, steps.length - 1));
  };

  const question = { mood: t.qMood, party: t.qParty, diet: t.qDiet, spice: t.qSpice, budget: t.qBudget, allergy: t.qAllergy }[step];
  const at = steps.indexOf(step);
  const dietTags = diet ? DIET_TAGS[diet] : [];

  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SD_MOTION.card}
      aria-label={t.quizTitle}
      className="rounded-[28px] bg-paper/95 p-4 shadow-lift ring-1 ring-steel-3 backdrop-blur-sm"
    >
      {/* Header: back, where they are, and close */}
      <div className="flex min-h-10 items-center gap-1">
        {at > 0 && (
          <button type="button" onClick={() => goTo(at - 1)} aria-label={t.quizBack} className="-ml-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-steel-2">
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          {at === 0 ? (
            <>
              <p className="font-bold text-ink">{t.quizTitle}</p>
              <p className="text-sm text-ink-3">{t.quizWhy}</p>
            </>
          ) : (
            <p className="text-sm font-semibold text-ink-3 tnum">{fill(t.quizOf, { n: at + 1, total: steps.length })}</p>
          )}
        </div>
        <button type="button" onClick={onSkip} aria-label={t.quizSkipAll} title={t.quizSkipAll} className="-mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-steel-2 hover:text-ink">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Progress: one segment per question. Answered ones are leaf, skipped ones hollow; tap one to go back to it */}
      <div className="mt-2 flex items-center gap-1.5">
        {steps.map((s, i) => {
          const reachable = i <= furthest && i !== at;
          const tone = i === at ? 'bg-turmeric' : answered[s] ? 'bg-leaf' : skipped.has(s) ? 'bg-transparent ring-1 ring-inset ring-ink-3/70' : 'bg-steel-3';
          return (
            <button
              key={s}
              type="button"
              disabled={!reachable}
              onClick={() => goTo(i)}
              aria-label={fill(t.quizOf, { n: i + 1, total: steps.length })}
              aria-current={i === at ? 'step' : undefined}
              className="group flex h-6 flex-1 items-center disabled:cursor-default"
            >
              <span className={`h-1.5 w-full rounded-full transition-colors duration-300 ${tone} ${reachable ? 'group-hover:h-2' : ''}`} />
            </button>
          );
        })}
      </div>
      <p className="sr-only" aria-live="polite">{fill(t.quizOf, { n: at + 1, total: steps.length })}</p>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, x: -24 }}
          transition={SD_MOTION.micro}
          className="mt-2"
        >
          <p className="font-wide text-[1.35rem] leading-tight font-bold text-ink">{question}</p>

          {step === 'mood' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['snack', 'meal', 'sweet', 'drink', 'surprise'] as Mood[]).map((m) => {
                const dish = menuById.get(MOOD_DISH[m]);
                const label = { snack: t.moodSnack, meal: t.moodMeal, sweet: t.moodSweet, drink: t.moodDrink, surprise: t.moodSurprise }[m];
                return (
                  <Choice
                    key={m}
                    on={mood === m}
                    tall={m !== 'surprise'}
                    className={m === 'surprise' ? 'col-span-2 justify-center' : ''}
                    onClick={() => {
                      setMood(m);
                      if (m === 'sweet' || m === 'drink') setSpice(null);
                      advance('mood', stepsFor(m));
                    }}
                  >
                    {dish && <SteelPlate menuItemId={dish.id} name={dish.name} size={m === 'surprise' ? 36 : 46} />}
                    <span>{label}</span>
                  </Choice>
                );
              })}
            </div>
          )}

          {step === 'party' && (
            <div className="mt-3 grid grid-cols-5 gap-2">
              {([1, 2, 3, 4, 5] as Party[]).map((n) => (
                <Choice key={n} on={party === n} tall onClick={() => { setParty(n); advance('party'); }} ariaLabel={n === 1 ? t.partyJustMe : n === 5 ? '5+' : String(n)}>
                  <span className="font-wide text-2xl font-bold tnum">{n === 5 ? '5+' : n}</span>
                </Choice>
              ))}
            </div>
          )}

          {step === 'diet' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['veg', 'vegan', 'jain', 'any'] as Diet[]).map((d) => (
                <Choice key={d} on={diet === d} onClick={() => { setDiet(d); advance('diet'); }} className="items-start">
                  <span className="flex flex-col">
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] ring-2 ${d === 'any' ? 'ring-turmeric-deep' : 'ring-leaf'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${d === 'any' ? 'bg-turmeric-deep' : 'bg-leaf'}`} />
                      </span>
                      {{ veg: t.dietVeg, vegan: t.dietVegan, jain: t.dietJain, any: t.dietAny }[d]}
                    </span>
                    <span className={`mt-0.5 text-sm font-normal ${diet === d ? 'text-steel/75' : 'text-ink-3'}`}>
                      {{ veg: t.dietVegHint, vegan: t.dietVeganHint, jain: t.dietJainHint, any: t.dietAnyHint }[d]}
                    </span>
                  </span>
                </Choice>
              ))}
            </div>
          )}

          {step === 'spice' && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([0, 1, 2] as SpiceLevel[]).map((s) => (
                <Choice key={s} on={spice === s} onClick={() => { setSpice(s); advance('spice'); }} tall>
                  <span className="flex gap-0.5 text-lg" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={i <= s ? 'text-kumkum' : spice === s ? 'text-steel/30' : 'text-steel-3'}>●</span>
                    ))}
                  </span>
                  <span className="text-[0.95rem]">{[t.spiceMild, t.spiceMedium, t.spiceHot][s]}</span>
                </Choice>
              ))}
            </div>
          )}

          {step === 'budget' && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([50, 100, null] as Budget[]).map((b) => (
                <Choice key={String(b)} on={budget === b} onClick={() => { setBudget(b); advance('budget'); }} tall>
                  <span className="text-[0.95rem]">{b === 50 ? t.budgetLow : b === 100 ? t.budgetMid : t.budgetAny}</span>
                </Choice>
              ))}
            </div>
          )}

          {step === 'allergy' && (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {ALLERGY_TAGS.map((tag) => {
                  // Already left out by the diet they picked: shown ticked, and not something to untick here
                  const implied = dietTags.includes(tag);
                  const on = implied || avoid.has(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      disabled={implied}
                      onClick={() => setAvoid((cur) => { const n = new Set(cur); if (n.has(tag)) n.delete(tag); else n.add(tag); return n; })}
                      className={`inline-flex h-11 items-center gap-1.5 rounded-full px-4 font-semibold transition-colors ${
                        on ? 'bg-kumkum text-paper' : 'bg-steel-2 text-ink ring-1 ring-steel-3'
                      } ${implied ? 'opacity-70' : ''}`}
                    >
                      {on && <Check className="h-4 w-4" aria-hidden="true" />}
                      {avoidWord(tag)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex gap-2">
                {avoid.size === 0 && dietTags.length === 0 && (
                  <button type="button" disabled={busy} onClick={() => finish({ none: true })} className="h-12 flex-1 rounded-2xl bg-steel-2 px-3 font-semibold text-ink ring-1 ring-steel-3 disabled:opacity-50">
                    {t.noAllergies}
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => finish()} className="h-12 flex-1 rounded-2xl bg-ink px-3 font-bold text-steel disabled:opacity-50">
                  {t.quizFinish}
                </button>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Skip just this question */}
      <div className="mt-3 flex justify-end">
        <button type="button" disabled={busy} onClick={skipOne} className="h-10 rounded-full px-4 font-semibold text-ink-2 hover:bg-steel-2 disabled:opacity-50">
          {t.quizSkip}
        </button>
      </div>
    </motion.li>
  );
}

function Choice({ on, onClick, tall, className = '', ariaLabel, children }: { on: boolean; onClick: () => void; tall?: boolean; className?: string; ariaLabel?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`flex items-center gap-2.5 rounded-2xl px-3 text-left font-semibold transition-[background-color,box-shadow,transform] active:scale-[0.97] ${
        tall ? 'min-h-[4.75rem] flex-col justify-center gap-1.5 py-2 text-center' : 'min-h-14 py-2.5'
      } ${on ? 'bg-ink text-steel' : 'bg-steel-2 text-ink ring-1 ring-steel-3 hover:ring-leaf'} ${className}`}
    >
      {children}
    </button>
  );
}
