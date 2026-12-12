import { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CheckCircle2, ChefHat, Smartphone, UtensilsCrossed, XCircle } from 'lucide-react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from './design-system/tokens';
import { hasSupabaseClientConfig } from './lib/supabase';
import { Badge } from './components/ui/Badge';
import { Card } from './components/ui/Card';
import { SkeletonBlock } from './components/ui/Skeleton';
import { WaiterPage } from './pages/WaiterPage';
import { ChefPage } from './pages/ChefPage';

interface HealthPayload {
  ok: boolean;
  restaurant: string;
  demoMode: boolean;
  sttProvider: string;
  supabaseConnected: boolean;
  menuCount: number;
  error?: string;
}

function SystemOverviewHome() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const realtimeConfigured = hasSupabaseClientConfig();

  useEffect(() => {
    async function loadStatus() {
      try {
        const healthRes = await fetch('/api/health');
        const healthData = (await healthRes.json()) as HealthPayload;
        setHealth(healthData);

        if (healthData.supabaseConnected) {
          const menuRes = await fetch('/api/menu');
          if (!menuRes.ok) {
            const errBody = (await menuRes.json()) as { error?: string };
            throw new Error(errBody.error || 'Failed to load menu');
          }
          const menuData = (await menuRes.json()) as { items: MenuItem[] };
          setMenu(menuData.items);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load backend');
      } finally {
        setLoading(false);
      }
    }

    void loadStatus();
  }, []);

  return (
    <motion.main
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SD_MOTION.page}
      className="sd-light-theme mx-auto max-w-4xl p-4 sm:p-6 space-y-6"
    >
      {/* Hero Launch Card */}
      <Card surface="light" className="p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge surface="light" tone="terracotta">
            SmartDine Voice POS
          </Badge>
          {health && (
            <Badge surface="light" tone={health.supabaseConnected ? 'sage' : 'brick'}>
              {health.supabaseConnected ? 'Supabase Live' : 'DB Disconnected'}
            </Badge>
          )}
        </div>

        <h1 className="sd-heading mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#24231F]">
          {SMARTDINE_CONFIG.restaurantName} — Kitchen &amp; Floor Sync
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5E5A50]">
          Voice-first order capture for floor waiters paired with a live charcoal kitchen display
          synchronized through Supabase PostgreSQL and Supabase Realtime.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link
            to="/waiter"
            className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-[#D97745] bg-[#D97745] px-5 py-3.5 text-[#24231F] shadow-xs transition-colors hover:bg-[#C46433] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#24231F]/12">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="sd-heading text-base font-extrabold leading-tight">Open Waiter POS</p>
                <p className="text-xs font-semibold text-[#24231F]/80">
                  Mobile voice &amp; table ordering
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold uppercase tracking-wider">Floor →</span>
          </Link>

          <Link
            to="/chef"
            className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-[#24231F] bg-[#24231F] px-5 py-3.5 text-[#F5F0E7] shadow-xs transition-colors hover:bg-[#33312B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#3D3A33]">
                <ChefHat className="h-5 w-5 text-[#D97745]" aria-hidden="true" />
              </span>
              <div>
                <p className="sd-heading text-base font-extrabold leading-tight">Open Chef KDS</p>
                <p className="text-xs font-medium text-[#C8C1B4]">
                  Landscape kitchen command board
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#D97745]">
              Kitchen →
            </span>
          </Link>
        </div>
      </Card>

      {/* System Status Grid */}
      <Card surface="light" className="p-6">
        <h2 className="sd-heading text-base font-extrabold text-[#24231F]">
          Backend &amp; Realtime Status
        </h2>
        {error && (
          <p className="mt-3 rounded-xl border border-[#B94A48] bg-[#F9E8E8] p-3 text-sm font-semibold text-[#6B2321]">
            Error: {error}
          </p>
        )}

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonBlock key={i} surface="light" className="h-18" />
            ))}
          </div>
        ) : health ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div className="rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-3.5">
                <dt className="text-xs font-semibold text-[#5E5A50]">Supabase DB</dt>
                <dd
                  className={`sd-heading mt-1 font-extrabold ${
                    health.supabaseConnected ? 'text-[#255240]' : 'text-[#7D2B29]'
                  }`}
                >
                  {health.supabaseConnected ? 'Connected' : 'Not Connected'}
                </dd>
              </div>
              <div className="rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-3.5">
                <dt className="text-xs font-semibold text-[#5E5A50]">Realtime Key</dt>
                <dd
                  className={`sd-heading mt-1 font-extrabold ${
                    realtimeConfigured ? 'text-[#255240]' : 'text-[#7D3A18]'
                  }`}
                >
                  {realtimeConfigured ? 'Configured' : 'Missing'}
                </dd>
              </div>
              <div className="rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-3.5">
                <dt className="text-xs font-semibold text-[#5E5A50]">Demo Mode</dt>
                <dd className="sd-heading mt-1 font-extrabold text-[#24231F]">
                  {health.demoMode ? 'ON' : 'OFF'}
                </dd>
              </div>
              <div className="rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-3.5">
                <dt className="text-xs font-semibold text-[#5E5A50]">Menu Items</dt>
                <dd className="sd-heading mt-1 font-extrabold tabular-nums text-[#24231F]">
                  {health.menuCount}
                </dd>
              </div>
            </dl>
            {health.error && (
              <p className="mt-3 rounded-xl border border-[#D97745] bg-[#F7E8DF] p-3 text-xs font-medium text-[#5C2B12]">
                {health.error}
              </p>
            )}
          </>
        ) : null}
      </Card>

      {/* Seeded Menu Grid */}
      <Card surface="light" className="p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="h-4 w-4 text-[#D97745]" aria-hidden="true" />
            <h2 className="sd-heading text-base font-extrabold text-[#24231F]">
              Live Menu ({menu.length} items)
            </h2>
          </div>
          <span className="text-xs font-medium text-[#5E5A50]">
            Synced from Supabase PostgreSQL
          </span>
        </div>

        {loading ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonBlock key={i} surface="light" className="h-20" />
            ))}
          </div>
        ) : menu.length === 0 ? (
          <p className="mt-3 text-sm text-[#5E5A50]">
            No menu items loaded yet. Configure Supabase in <code>.env</code>, apply{' '}
            <code>supabase/migrations/001_initial_schema.sql</code>, and run{' '}
            <code>npm run seed</code>.
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {menu.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-3.5"
              >
                <div className="min-w-0">
                  <p className="sd-heading truncate text-sm font-extrabold text-[#24231F]">
                    {item.name}
                  </p>
                  <p className="text-xs font-medium text-[#5E5A50]">
                    {item.category} · {SMARTDINE_CONFIG.currencySymbol}
                    {item.price}
                  </p>
                </div>

                <Badge surface="light" tone={item.available ? 'sage' : 'brick'}>
                  {item.available ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>Available</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3 w-3" aria-hidden="true" />
                      <span>Off</span>
                    </>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </motion.main>
  );
}

export function App() {
  const location = useLocation();

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<SystemOverviewHome />} />
          <Route path="/waiter" element={<WaiterPage />} />
          <Route path="/chef" element={<ChefPage />} />
        </Routes>
      </AnimatePresence>
    </MotionConfig>
  );
}
