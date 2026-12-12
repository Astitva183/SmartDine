import { useEffect, useMemo, useState } from 'react';
import { KolamBackdrop } from '../components/ui/Backdrops';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  AudioWaveform,
  ChefHat,
  Languages,
  Mic,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import { fetchHealth, fetchMenu, type HealthPayload } from '../lib/api';
import { hasSupabaseClientConfig } from '../lib/supabase';
import { HeroDemo } from '../components/home/HeroDemo';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { DishPhoto } from '../components/ui/DishPhoto';
import { DISH_PHOTO_CREDITS } from '../data/dishPhotos';
import {
  AcousticMotionGraphic,
  AmbientAura,
  ScrollPop,
  SignalFlowTrack,
  TypewriterText,
} from '../components/ui/MotionPrimitives';

function StatusRow({ label, value, good }: { label: string; value: string; good: boolean | null }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-steel-3/70 py-3.5 last:border-b-0">
      <dt className="text-ink-2">{label}</dt>
      <dd className="flex items-center gap-2.5 font-semibold text-ink">
        <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
          {good === true && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-55" />
          )}
          <span
            className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
              good === null ? 'bg-turmeric' : good ? 'bg-leaf' : 'bg-kumkum'
            }`}
          />
        </span>
        {value}
      </dd>
    </div>
  );
}

export function HomePage() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const realtimeConfigured = hasSupabaseClientConfig();

  useEffect(() => {
    const controller = new AbortController();

    async function loadStatus() {
      try {
        const healthData = await fetchHealth(controller.signal);
        if (controller.signal.aborted) return;
        setHealth(healthData);
        if (healthData.supabaseConnected) {
          const items = await fetchMenu(controller.signal);
          if (!controller.signal.aborted) {
            setMenu(items);
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error && err.message !== 'Failed to fetch'
            ? err.message
            : 'The order server is not running. Start it with npm run dev.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadStatus();
    return () => controller.abort();
  }, []);

  const menuByCategory = useMemo(() => {
    const groups = new Map<string, MenuItem[]>();
    for (const item of menu) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return Array.from(groups.entries());
  }, [menu]);

  const offCount = menu.filter((m) => !m.available).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.page}
      className="steel-canvas relative isolate min-h-screen overflow-x-clip text-ink"
    >
      <AmbientAura tone="light" />
      <KolamBackdrop />

      {/* Sticky frosted navigation */}
      <header className="glass-bar sticky top-0 z-30">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-6 py-4 sm:px-10">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ink text-turmeric shadow-sm">
              <AudioWaveform className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-kannada text-[1.5rem] leading-none font-bold" lang="kn">
                ನಮ್ಮ ದರ್ಶಿನಿ
              </span>
              <span className="hidden text-sm font-medium text-ink-2 sm:inline">
                {SMARTDINE_CONFIG.restaurantName} · SmartDine Voice
              </span>
            </div>
          </div>
          <nav className="glass-track flex items-center gap-1 rounded-2xl p-1" aria-label="Views">
            <Link
              to="/waiter"
              className="relative rounded-xl px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-white/60"
            >
              Waiter
            </Link>
            <Link
              to="/chef"
              className="glass-pill-ink relative rounded-xl px-4 py-2 text-sm font-semibold text-steel transition-[filter] hover:brightness-125"
            >
              Kitchen
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-[1240px] px-6 sm:px-10">
        {/* Hero */}
        <section className="pt-10 pb-20 sm:pt-16">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SD_MOTION.card}
            className="mb-6 inline-flex items-center gap-2.5 rounded-full bg-paper/90 px-4 py-1.5 text-sm font-semibold text-ink ring-1 ring-steel-3 shadow-xs"
          >
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-65" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-leaf" />
            </span>
            <span>Voice-first floor POS · Kannada, Hindi &amp; English</span>
          </motion.div>

          <h1 className="font-wide max-w-[16ch] text-[clamp(2.65rem,6.3vw,5.25rem)] leading-[0.98] font-bold tracking-[-0.025em]">
            <TypewriterText
              text="Say the order. The kitchen gets every word."
              speedMs={24}
              delayMs={120}
              cursorClassName="bg-turmeric"
            />
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SD_MOTION.card, delay: 0.35 }}
            className="mt-6 max-w-[58ch] text-xl leading-relaxed text-ink-2"
          >
            Waiters speak naturally in Kannada, Hindi, English, or all three. SmartDine checks every
            line against today&apos;s menu, clarifies ambiguity before cooking starts, and hangs the
            ticket on the kitchen rail with dietary alerts that can&apos;t be missed.
          </motion.p>

          <div className="mt-12">
            <HeroDemo />
          </div>
        </section>

        {/* Scroll-reveal pipeline motion graphics */}
        <section aria-label="How voice reaches the pass" className="pb-24">
          <ScrollPop className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-leaf uppercase">Voice Pipeline</p>
              <h2 className="font-wide mt-1.5 text-[2rem] leading-tight font-bold">
                <TypewriterText
                  text="Built for the noise of a real dining floor"
                  triggerOnView
                  speedMs={22}
                  cursorClassName="bg-leaf"
                />
              </h2>
            </div>
            <p className="max-w-[38ch] text-ink-2">
              Every stage guards against dropped modifiers, guessed quantities, and out-of-stock surprises.
            </p>
          </ScrollPop>

          <div className="grid gap-5 md:grid-cols-3">
            {/* Step 1 */}
            <ScrollPop delay={0.04} className="h-full">
              <div className="glass-paper flex h-full flex-col justify-between rounded-[28px] p-6 ring-1 ring-steel-3/80">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-turmeric-tint px-3 py-1 text-xs font-bold text-[#6B4C00]">
                      01 · CAPTURE
                    </span>
                    <Languages className="h-5 w-5 text-ink-3" aria-hidden="true" />
                  </div>
                  <h3 className="font-wide mt-4 text-xl font-bold">
                    <TypewriterText text="Code-mixed speech" triggerOnView speedMs={25} delayMs={80} />
                  </h3>
                  <p className="mt-2 text-ink-2">
                    Sarvam AI <code className="rounded bg-steel-2 px-1.5 py-0.5 text-sm">saaras:v4</code> biased
                    with live menu terms transcribes messy floor audio accurately.
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between rounded-2xl bg-ink px-4 py-3 text-steel">
                  <div className="flex gap-1.5 text-xs font-bold">
                    <span className="rounded-md bg-white/12 px-2 py-1 text-turmeric">KN</span>
                    <span className="rounded-md bg-white/12 px-2 py-1">HI</span>
                    <span className="rounded-md bg-white/12 px-2 py-1">EN</span>
                  </div>
                  <AcousticMotionGraphic />
                </div>
              </div>
            </ScrollPop>

            {/* Step 2 */}
            <ScrollPop delay={0.14} className="h-full">
              <div className="glass-paper flex h-full flex-col justify-between rounded-[28px] p-6 ring-1 ring-steel-3/80">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-kumkum-tint px-3 py-1 text-xs font-bold text-kumkum-deep">
                      02 · VERIFY
                    </span>
                    <ShieldCheck className="h-5 w-5 text-kumkum" aria-hidden="true" />
                  </div>
                  <h3 className="font-wide mt-4 text-xl font-bold">
                    <TypewriterText
                      text="Dietary & menu shield"
                      triggerOnView
                      speedMs={25}
                      delayMs={140}
                      cursorClassName="bg-kumkum"
                    />
                  </h3>
                  <p className="mt-2 text-ink-2">
                    Self-corrections resolve cleanly, vague items trigger spoken clarifications, and
                    allergies lock into high-visibility flags.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl bg-steel/80 px-4 py-3 ring-1 ring-steel-3/70">
                  <motion.span
                    animate={{ scale: [1, 1.06, 1] }}
                    transition={{ duration: 2.2, repeat: Infinity }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-kumkum px-2.5 py-1 text-xs font-bold text-white"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    no onion
                  </motion.span>
                  <span className="inline-flex items-center rounded-lg bg-paper px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-steel-3">
                    extra crispy
                  </span>
                  <span className="ml-auto text-xs font-bold text-leaf">Grounded</span>
                </div>
              </div>
            </ScrollPop>

            {/* Step 3 */}
            <ScrollPop delay={0.24} className="h-full">
              <div className="glass-paper flex h-full flex-col justify-between rounded-[28px] p-6 ring-1 ring-steel-3/80">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-leaf-tint px-3 py-1 text-xs font-bold text-leaf-deep">
                      03 · RELAY
                    </span>
                    <Radio className="h-5 w-5 text-leaf" aria-hidden="true" />
                  </div>
                  <h3 className="font-wide mt-4 text-xl font-bold">
                    <TypewriterText
                      text="Live revision sync"
                      triggerOnView
                      speedMs={25}
                      delayMs={200}
                      cursorClassName="bg-leaf"
                    />
                  </h3>
                  <p className="mt-2 text-ink-2">
                    Post-send edits bump ticket revisions and warn waiters before altering dishes
                    already cooking on the pass.
                  </p>
                </div>

                <div className="mt-6 rounded-2xl bg-chalk-board px-4 py-3 text-chalk">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold">
                    <span className="text-turmeric">Table 4 · Rev 2</span>
                    <span className="rounded-full bg-leaf/25 px-2 py-0.5 text-[#8FE0AE]">Synced</span>
                  </div>
                  <SignalFlowTrack />
                </div>
              </div>
            </ScrollPop>
          </div>
        </section>

        {/* Two doors: floor and kitchen */}
        <section aria-label="Open a view" className="pb-24">
          <ScrollPop className="mb-8">
            <p className="text-xs font-bold tracking-[0.18em] text-ink-3 uppercase">Stations</p>
            <h2 className="font-wide mt-1.5 text-[2rem] leading-tight font-bold">
              <TypewriterText text="Two views, synchronized in real time" triggerOnView speedMs={22} />
            </h2>
          </ScrollPop>

          <div className="grid gap-6 md:grid-cols-2">
            <ScrollPop delay={0.05}>
              <Link
                to="/waiter"
                className="glass-paper group relative flex min-h-[21rem] flex-col justify-between overflow-hidden rounded-[34px] p-8 ring-1 ring-steel-3 transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <div className="relative z-10">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-turmeric-tint px-3 py-1 text-xs font-bold text-[#6B4C00]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    MOBILE FLOOR POS
                  </span>
                  <h3 className="font-wide mt-4 text-[2.35rem] leading-none font-bold">
                    <TypewriterText text="Waiter" triggerOnView speedMs={35} delayMs={60} />
                  </h3>
                  <p className="mt-3 max-w-[30ch] text-lg text-ink-2">
                    Take each table&apos;s order by voice on your phone, resolve clarifications, and
                    send updates straight to the pass.
                  </p>
                </div>
                <span className="relative z-10 inline-flex items-center gap-2 text-lg font-semibold text-ink">
                  Open the waiter view
                  <ArrowUpRight
                    className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1"
                    aria-hidden="true"
                  />
                </span>
                <div className="absolute right-8 bottom-8" aria-hidden="true">
                  <span className="absolute -inset-3 rounded-full bg-turmeric/25 opacity-0 blur-md transition-all duration-500 group-hover:scale-125 group-hover:opacity-100" />
                  <span className="absolute inset-0 rounded-full bg-turmeric opacity-0 transition-all duration-500 group-hover:scale-150 group-hover:opacity-25" />
                  <span className="steel-brushed relative block h-24 w-24 rounded-full p-[5px] shadow-[0_10px_24px_-10px_rgba(15,42,29,0.6)] transition-transform duration-300 group-hover:scale-105">
                    <span className="flex h-full w-full items-center justify-center rounded-full bg-turmeric text-ink">
                      <Mic className="h-9 w-9" />
                    </span>
                  </span>
                </div>
              </Link>
            </ScrollPop>

            <ScrollPop delay={0.15}>
              <Link
                to="/chef"
                className="chalkboard group relative flex min-h-[21rem] flex-col justify-between overflow-hidden rounded-[34px] p-8 text-chalk ring-1 ring-chalk-line/70 transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <div className="relative z-10">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-turmeric ring-1 ring-white/10">
                    <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                    LANDSCAPE KDS BOARD
                  </span>
                  <h3 className="font-wide mt-4 text-[2.35rem] leading-none font-bold">
                    <TypewriterText
                      text="Kitchen"
                      triggerOnView
                      speedMs={35}
                      delayMs={120}
                      cursorClassName="bg-chalk"
                    />
                  </h3>
                  <p className="mt-3 max-w-[24ch] text-lg text-chalk-muted">
                    Tickets hang on the rail, oldest first. Confirm dietary rules and mark dishes
                    ready as they leave the pass.
                  </p>
                </div>
                <span className="relative z-10 inline-flex items-center gap-2 text-lg font-semibold text-chalk">
                  Open the kitchen board
                  <ArrowUpRight
                    className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1"
                    aria-hidden="true"
                  />
                </span>
                <div className="absolute right-0 bottom-20 hidden w-[45%] sm:block" aria-hidden="true">
                  <div className="steel-brushed h-2.5 rounded-l-full shadow-md" />
                  <div className="flex gap-3 pl-4">
                    {[
                      { t: '4', band: 'bg-turmeric', rows: 3 },
                      { t: '7', band: 'bg-steel-2', rows: 2 },
                    ].map((slip, i) => (
                      <div
                        key={slip.t}
                        className="w-28 origin-top transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-[-4deg]"
                        style={{ transitionDelay: `${i * 70}ms` }}
                      >
                        <div className="perforated -mt-0.5 bg-paper pb-3 text-ink shadow-md">
                          <div className={`px-2.5 pt-3 pb-1.5 font-wide font-bold ${slip.band}`}>
                            Table {slip.t}
                          </div>
                          {Array.from({ length: slip.rows }).map((_, r) => (
                            <div
                              key={r}
                              className="mx-2.5 mt-2 h-2 rounded-full bg-steel-3"
                              style={{ width: `${70 - r * 12}%` }}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Link>
            </ScrollPop>
          </div>
        </section>

        {/* Behind the counter: system status and today's menu (scroll-revealed) */}
        <section className="grid gap-10 border-t border-steel-3/80 py-16 lg:grid-cols-[1fr_2fr]">
          <ScrollPop>
            <div className="glass-paper rounded-[28px] p-6 ring-1 ring-steel-3/80">
              <p className="text-xs font-bold tracking-[0.16em] text-ink-3 uppercase">Diagnostics</p>
              <h2 className="font-wide mt-1 text-2xl font-bold">
                <TypewriterText text="Behind the counter" triggerOnView speedMs={24} />
              </h2>
              {error && (
                <p role="alert" className="mt-4 rounded-2xl bg-kumkum-tint px-4 py-3 text-kumkum-deep">
                  {error}
                </p>
              )}
              {loading ? (
                <div className="mt-4 space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <SkeletonBlock key={i} className="h-8" />
                  ))}
                </div>
              ) : health ? (
                <>
                  <dl className="mt-4">
                    <StatusRow
                      label="Order server"
                      value={health.supabaseConnected ? 'Connected' : 'Not connected'}
                      good={health.supabaseConnected}
                    />
                    <StatusRow
                      label="Live updates"
                      value={realtimeConfigured ? 'Set up' : 'Key missing'}
                      good={realtimeConfigured}
                    />
                    <StatusRow
                      label="Reading orders with"
                      value={
                        health.demoMode
                          ? 'Demo rules'
                          : health.geminiConfigured
                            ? 'Gemini'
                            : 'Gemini (key missing)'
                      }
                      good={health.demoMode ? null : Boolean(health.geminiConfigured)}
                    />
                    <StatusRow
                      label="Speech recognition"
                      value={
                        health.sttProvider === 'sarvam'
                          ? health.sarvamConfigured
                            ? 'Sarvam'
                            : 'Sarvam (key missing)'
                          : health.sttProvider
                      }
                      good={
                        health.sttProvider === 'sarvam'
                          ? health.sarvamConfigured
                            ? true
                            : null
                          : null
                      }
                    />
                  </dl>
                  {health.error && <p className="mt-4 text-sm text-kumkum-deep">{health.error}</p>}
                </>
              ) : null}
            </div>
          </ScrollPop>

          <div>
            <ScrollPop className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.16em] text-leaf uppercase">Live Menu Seed</p>
                <h2 className="font-wide mt-1 text-2xl font-bold">
                  <TypewriterText text="Today's menu" triggerOnView speedMs={24} cursorClassName="bg-leaf" />
                </h2>
              </div>
              {menu.length > 0 && (
                <span className="rounded-full bg-paper px-3.5 py-1 text-sm font-semibold text-ink-2 ring-1 ring-steel-3">
                  {menu.length} dishes{offCount > 0 ? `, ${offCount} off` : ' · all on'}
                </span>
              )}
            </ScrollPop>

            {loading ? (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <SkeletonBlock key={i} className="h-24 rounded-2xl" />
                ))}
              </div>
            ) : menu.length === 0 ? (
              <ScrollPop className="mt-5">
                <p className="max-w-[60ch] rounded-2xl bg-paper/85 p-5 text-ink-2 ring-1 ring-steel-3">
                  No dishes yet. Add your Supabase keys to <code className="rounded bg-steel-2 px-1">.env</code>, run
                  the migration in <code className="rounded bg-steel-2 px-1">supabase/migrations</code>, then{' '}
                  <code className="rounded bg-steel-2 px-1">npm run seed</code>.
                </p>
              </ScrollPop>
            ) : (
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {menuByCategory.map(([category, items], catIndex) => (
                  <ScrollPop key={category} delay={Math.min(catIndex * 0.06, 0.24)}>
                    <div className="glass-paper h-full rounded-[24px] p-5 ring-1 ring-steel-3/80">
                      <h3 className="font-wide mb-3 flex items-center justify-between border-b border-steel-3/70 pb-2 text-lg font-bold text-ink">
                        <TypewriterText text={category} triggerOnView speedMs={26} />
                        <span className="tnum text-xs font-semibold text-ink-3">{items.length}</span>
                      </h3>
                      <ul className="space-y-1">
                        {items.map((item) => (
                          <li key={item.id} className="flex items-center gap-3 py-1">
                            <DishPhoto menuItemId={item.id} name={item.name} size="sm" muted={!item.available} />
                            <span className={item.available ? 'font-medium' : 'text-ink-3 line-through'}>
                              {item.name}
                            </span>
                            <span className="mb-1 flex-1 border-b border-dotted border-steel-3" aria-hidden="true" />
                            {item.available ? (
                              <span className="tnum font-semibold text-ink-2">
                                {SMARTDINE_CONFIG.currencySymbol}
                                {item.price}
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-kumkum">Off today</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </ScrollPop>
                ))}
              </div>
            )}

            <details className="mt-8 text-sm text-ink-3">
              <summary className="cursor-pointer font-semibold text-ink-2 hover:text-ink">
                Dish photo credits
              </summary>
              <p className="mt-3 max-w-[70ch]">
                Photos from Wikimedia Commons, cropped and resized. Each is used under the licence shown.
              </p>
              <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                {Object.entries(DISH_PHOTO_CREDITS).map(([id, c]) => (
                  <li key={id}>
                    <a href={c.page} target="_blank" rel="noreferrer" className="underline decoration-steel-3 underline-offset-2 hover:text-ink">
                      {c.title}
                    </a>{' '}
                    by {c.artist},{' '}
                    {c.licenseUrl ? (
                      <a href={c.licenseUrl} target="_blank" rel="noreferrer license" className="underline decoration-steel-3 underline-offset-2 hover:text-ink">
                        {c.license}
                      </a>
                    ) : (
                      c.license
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </section>
      </div>
    </motion.div>
  );
}
