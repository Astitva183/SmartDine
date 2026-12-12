import {
  CheckCircle2,
  Clock,
  FileEdit,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { RealtimeConnectionStatus } from '../../lib/realtime';
import type { TableOrderState } from '../../types/waiter';
import { Badge } from '../ui/Badge';

interface TopBarProps {
  tables: Record<number, TableOrderState>;
  activeTable: number;
  onSelectTable: (tableNumber: number) => void;
  connectionStatus: RealtimeConnectionStatus;
  isMuted: boolean;
  onToggleMute: () => void;
  processedSeconds: number | null;
  onOpenDemoLab: () => void;
}

function getTableStatusMeta(table: TableOrderState) {
  const activeCount = table.lines.filter((l) => l.itemStatus !== 'removed').length;
  if (table.ticketStatus === 'ready') {
    return {
      label: 'Ready',
      dotClass: 'bg-[#43866B]',
      pillClass: 'border-[#43866B] bg-[#E6F1EC] text-[#1F4233]',
      Icon: CheckCircle2,
    };
  }
  if (table.ticketStatus === 'sent' || table.ticketStatus === 'in_progress') {
    return {
      label: 'Sent',
      dotClass: 'bg-[#D97745]',
      pillClass: 'border-[#D97745] bg-[#F7E8DF] text-[#5C2B12]',
      Icon: Send,
    };
  }
  if (activeCount > 0) {
    return {
      label: 'Draft',
      dotClass: 'bg-[#33312B]',
      pillClass: 'border-[#CFC6B7] bg-[#FDFBF7] text-[#24231F]',
      Icon: FileEdit,
    };
  }
  return null;
}

export function TopBar({
  tables,
  activeTable,
  onSelectTable,
  connectionStatus,
  isMuted,
  onToggleMute,
  processedSeconds,
  onOpenDemoLab,
}: TopBarProps) {
  const isOffline = connectionStatus === 'offline';
  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  return (
    <header className="sticky top-0 z-20 border-b border-[#E2DACD] bg-[#FDFBF7]">
      {/* Row 1: Brand + Connection + Parse timer + Controls */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-extrabold tracking-tight text-[#24231F]">
              {SMARTDINE_CONFIG.restaurantName}
            </h1>
            <Badge
              surface="light"
              tone={isOffline ? 'brick' : isReconnecting ? 'terracotta' : 'sage'}
              className="px-2.5 py-0.5"
            >
              {isOffline ? (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  <span>Offline</span>
                </>
              ) : isReconnecting ? (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>Syncing</span>
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  <span>Live</span>
                </>
              )}
            </Badge>
          </div>

          {processedSeconds !== null && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#5E5A50]">
              <Clock className="h-3 w-3 text-[#D97745]" aria-hidden="true" />
              <span>Processed in {processedSeconds.toFixed(1)}s</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SD_MOTION.micro}
            onClick={onOpenDemoLab}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#D8CFC0] bg-[#F5F0E7] px-3 text-xs font-bold text-[#24231F] hover:bg-[#EDE5D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
            aria-label="Open sample utterances and input state tester"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#D97745]" aria-hidden="true" />
            <span>Demo</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            transition={SD_MOTION.micro}
            onClick={onToggleMute}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D8CFC0] bg-[#F5F0E7] text-[#24231F] hover:bg-[#EDE5D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
            aria-label={isMuted ? 'Unmute voice prompts' : 'Mute voice prompts'}
            aria-pressed={isMuted}
            title={isMuted ? 'Voice prompts muted' : 'Voice prompts unmuted'}
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4 text-[#5E5A50]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#24231F]" aria-hidden="true" />
            )}
          </motion.button>
        </div>
      </div>

      {/* Row 2: Symmetrical table switcher chips */}
      <nav
        aria-label="Table selector"
        className="flex items-center gap-2 overflow-x-auto px-4 pt-1 pb-3 no-scrollbar"
      >
        {SMARTDINE_CONFIG.tableNumbers.map((num) => {
          const table = tables[num];
          const isActive = num === activeTable;
          const statusMeta = getTableStatusMeta(table);

          return (
            <motion.button
              key={num}
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SD_MOTION.micro}
              onClick={() => onSelectTable(num)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                isActive
                  ? 'border-[#24231F] bg-[#24231F] text-[#F5F0E7] shadow-xs'
                  : statusMeta
                  ? `${statusMeta.pillClass} hover:opacity-90`
                  : 'border-[#E2DACD] bg-[#F5F0E7] text-[#24231F] hover:bg-[#EDE5D8]'
              }`}
            >
              <span className="sd-heading text-base font-extrabold tabular-nums">T{num}</span>
              {statusMeta && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    isActive
                      ? 'bg-[#33312B] text-[#F5F0E7]'
                      : 'bg-white/85 text-[#24231F]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{statusMeta.label}</span>
                </span>
              )}
            </motion.button>
          );
        })}
      </nav>
    </header>
  );
}
