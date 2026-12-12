import { Check, House, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { RealtimeConnectionStatus } from '../../lib/realtime';
import type { TableOrderState } from '../../types/waiter';

interface TopBarProps {
  tables: Record<number, TableOrderState>;
  activeTable: number;
  onSelectTable: (tableNumber: number) => void;
  connectionStatus: RealtimeConnectionStatus;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenDemoLab: () => void;
}

type TableState = 'free' | 'draft' | 'sent' | 'ready';

function getTableState(table: TableOrderState | undefined): TableState {
  if (!table) return 'free';
  if (table.ticketStatus === 'ready') return 'ready';
  if (table.ticketStatus === 'sent' || table.ticketStatus === 'in_progress') return 'sent';
  return table.lines.some((l) => l.itemStatus !== 'removed') ? 'draft' : 'free';
}

const STATE_LABEL: Record<TableState, string> = {
  free: 'Free',
  draft: 'Draft',
  sent: 'Sent',
  ready: 'Ready',
};

export function ConnectionDot({ status }: { status: RealtimeConnectionStatus }) {
  const meta =
    status === 'offline'
      ? { label: 'Offline', dot: 'bg-kumkum', pulse: false }
      : status === 'connected'
        ? { label: 'Live', dot: 'bg-leaf', pulse: true }
        : { label: 'Syncing', dot: 'bg-turmeric', pulse: true };

  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2">
      <span className="relative flex h-2.5 w-2.5">
        {meta.pulse && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 ${meta.dot}`}
            style={{ animationDuration: '2.4s' }}
          />
        )}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${meta.dot}`} />
      </span>
      {meta.label}
    </span>
  );
}

export function TopBar({
  tables,
  activeTable,
  onSelectTable,
  connectionStatus,
  isMuted,
  onToggleMute,
  onOpenDemoLab,
}: TopBarProps) {
  return (
    <header className="glass-bar sticky top-0 z-20">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <p className="font-kannada text-[1.35rem] leading-none font-bold text-ink" lang="kn">
            ನಮ್ಮ ದರ್ಶಿನಿ
          </p>
          <div className="mt-1.5">
            <ConnectionDot status={connectionStatus} />
          </div>
        </div>

        <div className="flex items-center gap-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SD_MOTION.micro}
            onClick={onOpenDemoLab}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 font-semibold text-ink hover:bg-steel-2"
            aria-label="Open sample orders"
          >
            <Sparkles className="h-4 w-4 text-turmeric-deep" aria-hidden="true" />
            <span>Samples</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={SD_MOTION.micro}
            onClick={onToggleMute}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink hover:bg-steel-2"
            aria-label={isMuted ? 'Unmute spoken questions' : 'Mute spoken questions'}
            aria-pressed={isMuted}
            title={isMuted ? 'Spoken questions are muted' : 'Questions are read aloud'}
          >
            {isMuted ? (
              <VolumeX className="h-5 w-5 text-ink-3" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
          </motion.button>
          <Link
            to="/"
            aria-label="Back to home"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink hover:bg-steel-2"
          >
            <House className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <nav
        aria-label="Table selector"
        className="no-scrollbar flex snap-x scroll-px-5 items-stretch gap-1.5 overflow-x-auto px-5 pt-3 pb-3"
      >
        {SMARTDINE_CONFIG.tableNumbers.map((num) => {
          const state = getTableState(tables[num]);
          const isActive = num === activeTable;

          return (
            <motion.button
              key={num}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SD_MOTION.micro}
              onClick={() => onSelectTable(num)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={`Table ${num}, ${STATE_LABEL[state]}`}
              className="relative flex h-[62px] w-[58px] shrink-0 snap-start flex-col items-center justify-center rounded-2xl"
            >
              {isActive && (
                <motion.span
                  layoutId="sd-active-table"
                  transition={SD_MOTION.spring}
                  className="glass-pill-ink absolute inset-0 rounded-2xl"
                  aria-hidden="true"
                />
              )}
              {!isActive && state !== 'free' && (
                <span
                  className={`absolute inset-0 rounded-2xl ring-1 ring-inset ${
                    state === 'ready'
                      ? 'bg-leaf-tint ring-leaf/40'
                      : state === 'sent'
                        ? 'bg-turmeric-tint ring-turmeric-deep/40'
                        : 'bg-paper ring-steel-3'
                  }`}
                  aria-hidden="true"
                />
              )}
              <span
                className={`font-wide relative text-[1.45rem] leading-none font-bold tnum ${
                  isActive ? 'text-steel' : state === 'free' ? 'text-ink-3' : 'text-ink'
                }`}
              >
                {num}
              </span>
              <span
                className={`relative mt-1 inline-flex items-center gap-1 text-[0.72rem] leading-none font-semibold ${
                  isActive
                    ? state === 'ready'
                      ? 'text-[#8FE0AE]'
                      : state === 'sent'
                        ? 'text-turmeric'
                        : 'text-steel-3'
                    : state === 'ready'
                      ? 'text-leaf-deep'
                      : state === 'sent'
                        ? 'text-[#6B4C00]'
                        : 'text-ink-3'
                }`}
              >
                {state === 'ready' && <Check className="h-3 w-3" aria-hidden="true" />}
                {STATE_LABEL[state]}
              </span>
            </motion.button>
          );
        })}
      </nav>
    </header>
  );
}
