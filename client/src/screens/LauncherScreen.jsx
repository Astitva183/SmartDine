import React, { useEffect, useState } from 'react';
import {
  QrCode,
  ChefHat,
  ExternalLink,
  UtensilsCrossed,
  Mic,
  Languages,
  Sparkles,
  ArrowRight,
  Store,
  Cpu,
} from 'lucide-react';
import QrCodeGraphic from '../components/QrCodeGraphic.jsx';
import { fetchHealth } from '../utils/api.js';
import {
  RESTAURANT_INFO,
  TABLES,
  LANGUAGE_PICKER_OPTIONS,
} from '../utils/localize.js';
import { navigateTo } from '../utils/router.js';

export default function LauncherScreen() {
  const [selectedRestaurant, setSelectedRestaurant] = useState(RESTAURANT_INFO.name);
  const [selectedTable, setSelectedTable] = useState('1');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchHealth()
      .then((data) => {
        if (!cancelled && data) {
          setHealth(data);
        }
      })
      .catch(() => {
        // Ignore gracefully if backend is offline during static preview
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasCloudKey = Boolean(
    health?.keysConfigured?.gemini || health?.keysConfigured?.sarvam
  );

  return (
    <div className="min-h-screen bg-[#FAF5EE] text-[#1E1612]">
      {/* Warm Espresso Hero Header */}
      <header className="border-b border-[#D97706]/30 bg-[#1E1612] text-[#FAF5EE]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F59E0B] to-[#C2410C] text-[#1E1612] shadow-lg">
              <UtensilsCrossed className="h-6 w-6 stroke-[2.3]" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAF5EE] sm:text-3xl">
                {RESTAURANT_INFO.name}
              </h1>
              <p className="text-sm font-medium text-[#FCD34D]">
                {RESTAURANT_INFO.tagline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTo('/dashboard')}
              className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-[#D97706]/50 bg-[#2A1F1A] px-4 py-2.5 text-sm font-bold text-[#FAF5EE] transition hover:border-[#F59E0B] hover:bg-[#3A2B24]"
            >
              <ChefHat className="h-4 w-4 text-[#FBBF24]" />
              <span>Restaurant Dashboard</span>
            </button>
            <a
              href="/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Restaurant Dashboard in new tab"
              title="Open Restaurant Dashboard in new tab"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-3 text-[#FAF5EE] transition hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:py-8">
        <section className="welcome-banner lg:col-span-12" aria-label="Welcome to Namma Mane Tiffins">
          <div className="welcome-banner__copy">
            <p className="welcome-banner__eyebrow">NAMASKARA · WELCOME</p>
            <h2 className="font-display">A little taste of home,<br />in your language.</h2>
            <p>Discover Karnataka’s favourite dishes, ask us anything, and order at your own pace.</p>
          </div>
          <div className="welcome-banner__image" role="img" aria-label="A freshly prepared masala dosa" />
        </section>
        {/* Left column: Restaurant + Table Selector + Simulated QR */}
        <section className="entrance-card space-y-5 rounded-3xl border border-[#1E1612]/10 bg-[#FFFDF9] p-5 shadow-lg lg:col-span-7 sm:p-6">
          {/* Runtime AI / Voice Capability Status Banner */}
          {health && (
            <details className="connection-details">
              <summary>Connection details</summary>
            <div
              role="status"
              className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
                hasCloudKey
                  ? 'border-[#15803D]/30 bg-[#DCFCE7]/70 text-[#14532D]'
                  : 'border-[#D97706]/35 bg-[#FEF3C7]/80 text-[#78350F]'
              }`}
            >
              <Cpu className="h-4 w-4 shrink-0" />
              <span>
                {hasCloudKey
                  ? 'Cloud AI & Voice active (Gemini / Sarvam)'
                  : 'Cloud AI/Voice key not set — running Built-in Multilingual NLU & Browser Voice'}
              </span>
            </div>
            </details>
          )}

          {/* Restaurant selector */}
          <div>
            <label
              htmlFor="restaurant-select"
              className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6B574B]"
            >
              <Store className="h-4 w-4 text-[#C2410C]" />
              Restaurant Location
            </label>
            <div className="mt-2">
              <select
                id="restaurant-select"
                value={selectedRestaurant}
                onChange={(e) => setSelectedRestaurant(e.target.value)}
                className="min-h-12 w-full rounded-2xl border-2 border-[#1E1612]/15 bg-[#FAF5EE] px-4 text-base font-bold text-[#1E1612] focus:border-[#D97706] focus:outline-none"
              >
                <option value={RESTAURANT_INFO.name}>
                  {RESTAURANT_INFO.name} — Bengaluru Heritage Kitchen
                </option>
              </select>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {LANGUAGE_PICKER_OPTIONS.map((lang) => (
                <span
                  key={lang.code}
                  className="rounded-full border border-[#D97706]/30 bg-[#FAF5EE] px-2.5 py-0.5 text-xs font-semibold text-[#4A3B32]"
                >
                  {lang.nativeName}
                </span>
              ))}
            </div>
          </div>

          {/* Table Selector 1-8 */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#6B574B]">
                Select Table (1–8)
              </span>
              <span className="rounded-full bg-[#1E1612] px-2.5 py-0.5 text-xs font-bold text-[#FBBF24]">
                Table {selectedTable} Selected
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-2.5">
              {TABLES.map((num) => {
                const str = String(num);
                const active = selectedTable === str;
                return (
                  <button
                    key={str}
                    type="button"
                    onClick={() => setSelectedTable(str)}
                    className={`flex min-h-13 flex-col items-center justify-center rounded-2xl border-2 text-sm font-extrabold transition ${
                      active
                        ? 'border-[#C2410C] bg-[#1E1612] text-[#FBBF24] shadow-md'
                        : 'border-[#1E1612]/15 bg-[#FAF5EE] text-[#1E1612] hover:border-[#D97706] hover:bg-[#F3E9DA]'
                    }`}
                  >
                    <span className="text-[11px] font-semibold opacity-75">Table</span>
                    <span className="text-base leading-tight">{str}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Simulated QR + Primary CTA */}
          <div className="flex flex-col items-center gap-5 rounded-3xl border border-[#D97706]/30 bg-[#F3E9DA]/65 p-5 sm:flex-row">
            <div className="shrink-0">
              <QrCodeGraphic tableId={selectedTable} size={136} />
            </div>

            <div className="flex flex-1 flex-col gap-3 text-center sm:text-left">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#15803D]/15 px-2.5 py-1 text-xs font-bold text-[#15803D]">
                  <QrCode className="h-3.5 w-3.5" />
                  Table {selectedTable} QR Ready
                </div>
                <h2 className="font-display mt-2 text-xl font-bold text-[#1E1612]">
                  Start Ordering at Table {selectedTable}
                </h2>
                <p className="mt-1 text-sm text-[#4A3B32]">
                  Speak, explore the menu, and enjoy something delicious.
                </p>
              </div>

              <button
                type="button"
                onClick={() => navigateTo(`/table/${selectedTable}`)}
                className="inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#D97706] to-[#C2410C] px-5 py-3 text-base font-extrabold text-white shadow-lg transition hover:brightness-105 active:scale-[0.99]"
              >
                <Mic className="h-5 w-5" />
                <span>Scan QR &amp; start ordering</span>
                <ArrowRight className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => navigateTo(`/table/${selectedTable}/menu`)}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#1E1612]/20 bg-white px-4 py-2.5 text-sm font-bold text-[#1E1612] transition hover:border-[#D97706] hover:bg-[#FAF5EE]"
              >
                <UtensilsCrossed className="h-4 w-4 text-[#C2410C]" />
                <span>Browse Visual Menu for Table {selectedTable}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right column: Concise Quick-Demo Guide */}
        <aside className="entrance-card flex flex-col justify-between gap-5 rounded-3xl border border-[#D97706]/30 bg-[#1E1612] p-5 text-[#FAF5EE] shadow-xl lg:col-span-5 sm:p-6">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D97706]/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#FCD34D]">
              <Sparkles className="h-3.5 w-3.5" />
              Quick Demo Guide
            </div>
            <h2 className="font-display mt-3 text-2xl font-bold text-[#FAF5EE]">
              See the full dining loop in 60 seconds
            </h2>

            <ol className="mt-4 space-y-3.5 text-sm">
              <li className="flex gap-3 rounded-2xl bg-[#2A1F1A] p-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D97706] text-xs font-extrabold text-[#1E1612]">
                  1
                </span>
                <div>
                  <p className="font-bold text-[#FDE68A]">Speak or tap in Hindi, Kannada, or English</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#D7C4B2]">
                    Try <em>“Mujhe 200 rupaye ke andar ek vegetarian meal batao”</em> — the
                    language picker syncs automatically.
                  </p>
                </div>
              </li>

              <li className="flex gap-3 rounded-2xl bg-[#2A1F1A] p-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D97706] text-xs font-extrabold text-[#1E1612]">
                  2
                </span>
                <div>
                  <p className="font-bold text-[#FDE68A]">Switch languages &amp; check ingredients</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#D7C4B2]">
                    Ask <em>“What is Bisi Bele Bath? Is it spicy?”</em> or request sold-out
                    <em> Donne Biryani</em> to see menu-grounded alternatives.
                  </p>
                </div>
              </li>

              <li className="flex gap-3 rounded-2xl bg-[#2A1F1A] p-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D97706] text-xs font-extrabold text-[#1E1612]">
                  3
                </span>
                <div>
                  <p className="font-bold text-[#FDE68A]">Two-step server-priced checkout</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#D7C4B2]">
                    Add items by voice or card, review the Confirm Order sheet, and tap{' '}
                    <strong>Confirm Order</strong> to send to the kitchen.
                  </p>
                </div>
              </li>

              <li className="flex gap-3 rounded-2xl bg-[#2A1F1A] p-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#15803D] text-xs font-extrabold text-white">
                  4
                </span>
                <div>
                  <p className="font-bold text-[#86EFAC]">Real-time Kitchen &amp; Waiter SSE</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#D7C4B2]">
                    Open the <strong>Restaurant Dashboard</strong> in another tab to advance
                    orders (<em>New → Preparing → Ready → Served</em>) and toggle dishes Sold Out
                    live.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#140E0B] px-4 py-3 text-xs text-[#D7C4B2]">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Languages className="h-4 w-4 text-[#FBBF24]" />
              5 Languages · Strict Menu Grounding
            </span>
            <span className="font-bold text-[#FBBF24]">20 Dishes</span>
          </div>
        </aside>
      </main>
    </div>
  );
}
