import { House, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { SD_MOTION } from '../../design-system/tokens';
import type { RealtimeConnectionStatus } from '../../lib/realtime';
import type { ChefTab } from '../../types/chef';
import { TypewriterText } from '../ui/MotionPrimitives';

interface ChefHeaderProps {
  activeTab: ChefTab;
  onSelectTab: (tab: ChefTab) => void;
  activeTicketCount: number;
  unavailableMenuCount: number;
  isMuted: boolean;
  onToggleMute: () => void;
  connectionStatus: RealtimeConnectionStatus;
  onRefresh: () => void;
}

export function ChefHeader({
  activeTab,
  onSelectTab,
  activeTicketCount,
  unavailableMenuCount,
  isMuted,
  onToggleMute,
  connectionStatus,
  onRefresh,
}: ChefHeaderProps) {
  const conn =
    connectionStatus === 'connected'
      ? { label: 'Live', dot: 'bg-[#4CC27E]', pulse: true }
      : connectionStatus === 'offline'
        ? { label: 'Offline', dot: 'bg-kumkum', pulse: false }
        : { label: 'Connecting', dot: 'bg-turmeric', pulse: true };

  const tabs: Array<{ id: ChefTab; label: string; meta: string }> = [
    { id: 'tickets', label: 'Tickets', meta: String(activeTicketCount) },
    {
      id: 'menu',
      label: 'Menu',
      meta: unavailableMenuCount > 0 ? `${unavailableMenuCount} off` : 'all on',
    },
  ];

  return (
    <header className="glass-bar-dark sticky top-0 z-30">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
        <div className="flex items-baseline gap-4">
          <h1 className="font-wide text-[2rem] leading-none font-bold text-chalk">
            <TypewriterText text="Kitchen" speedMs={35} cursorClassName="bg-turmeric" />
          </h1>
          <p className="font-kannada text-lg text-chalk-muted" lang="kn">
            ನಮ್ಮ ದರ್ಶಿನಿ
          </p>
          <span className="inline-flex items-center gap-2 text-chalk-muted">
            <span className="relative flex h-2.5 w-2.5">
              {conn.pulse && (
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${conn.dot}`}
                  style={{ animationDuration: '2.4s' }}
                />
              )}
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${conn.dot}`} />
            </span>
            {conn.label}
          </span>
        </div>

        <nav aria-label="Chef workspace tabs" className="glass-track-dark flex items-center gap-1 rounded-2xl p-1">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                aria-current={selected ? 'page' : undefined}
                className={`relative inline-flex min-h-12 items-center gap-2.5 rounded-xl px-5 text-lg font-semibold transition-colors ${
                  selected ? 'text-ink' : 'text-chalk-muted hover:text-chalk'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="sd-chef-tab"
                    transition={SD_MOTION.spring}
                    className="glass-pill absolute inset-0 rounded-xl"
                    aria-hidden="true"
                  />
                )}
                <span className="relative">{tab.label}</span>
                <span className={`relative tnum text-base ${selected ? 'text-ink-3' : 'text-chalk-muted/80'}`}>
                  {tab.meta}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            onClick={onRefresh}
            whileTap={{ rotate: 180, scale: 0.92 }}
            transition={SD_MOTION.spring}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-4 font-medium text-chalk hover:bg-black/20"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
            Sync
          </motion.button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute ticket chime' : 'Mute ticket chime'}
            aria-pressed={isMuted}
            title={isMuted ? 'Chime is muted' : 'Chime plays for new tickets'}
            className="inline-flex h-12 w-12 items-center justify-center rounded-xl text-chalk hover:bg-black/20"
          >
            {isMuted ? (
              <VolumeX className="h-5 w-5 text-chalk-muted" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          <Link
            to="/"
            aria-label="Back to home"
            className="inline-flex h-12 w-12 items-center justify-center rounded-xl text-chalk hover:bg-black/20"
          >
            <House className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
