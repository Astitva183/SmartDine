import {
  ChefHat,
  ClipboardList,
  RefreshCw,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SMARTDINE_CONFIG } from '@smartdine/shared';
import type { RealtimeConnectionStatus } from '../../lib/realtime';
import type { ChefTab } from '../../types/chef';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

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
  const statusBadge = (() => {
    switch (connectionStatus) {
      case 'connected':
        return { tone: 'sage' as const, label: 'Live Sync', Icon: Wifi };
      case 'offline':
        return { tone: 'brick' as const, label: 'Offline', Icon: WifiOff };
      default:
        return { tone: 'terracotta' as const, label: 'Connecting…', Icon: RefreshCw };
    }
  })();

  return (
    <header className="sticky top-0 z-20 border-b border-[#4F4B42] bg-[#24231F]/95 px-6 py-4 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4">
        {/* Brand & Title */}
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D97745] text-[#24231F] shadow-sm">
            <ChefHat className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-extrabold tracking-tight text-[#F5F0E7]">
                {SMARTDINE_CONFIG.restaurantName} · Kitchen
              </h1>
              <Badge tone={statusBadge.tone}>
                <statusBadge.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{statusBadge.label}</span>
              </Badge>
            </div>
            <p className="text-xs font-medium text-[#C8C1B4]">
              Touch / mouse display · Oldest tickets first
            </p>
          </div>
        </div>

        {/* Center Tabs: Tickets | Menu */}
        <nav
          aria-label="Chef workspace tabs"
          className="flex items-center gap-2 rounded-2xl border border-[#4F4B42] bg-[#33312B] p-1.5"
        >
          <button
            type="button"
            onClick={() => onSelectTab('tickets')}
            aria-current={activeTab === 'tickets' ? 'page' : undefined}
            className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
              activeTab === 'tickets'
                ? 'bg-[#D97745] text-[#24231F]'
                : 'text-[#F5F0E7] hover:bg-[#3D3A33]'
            }`}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>Tickets ({activeTicketCount})</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('menu')}
            aria-current={activeTab === 'menu' ? 'page' : undefined}
            className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
              activeTab === 'menu'
                ? 'bg-[#D97745] text-[#24231F]'
                : 'text-[#F5F0E7] hover:bg-[#3D3A33]'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            <span>
              Menu{unavailableMenuCount > 0 ? ` (${unavailableMenuCount} off)` : ''}
            </span>
          </button>
        </nav>

        {/* Right Controls: Refresh, Sound Mute, Home */}
        <div className="flex items-center gap-2.5">
          <Button variant="secondary" onClick={onRefresh}>
            <RefreshCw className="h-4 w-4 text-[#D97745]" aria-hidden="true" />
            <span>Sync</span>
          </Button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute ticket chime' : 'Mute ticket chime'}
            aria-pressed={isMuted}
            title={isMuted ? 'Chime muted' : 'Chime enabled'}
            className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#4F4B42] bg-[#33312B] text-[#F5F0E7] hover:bg-[#3D3A33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
          >
            {isMuted ? (
              <VolumeX className="h-5 w-5 text-[#C8C1B4]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5 text-[#D97745]" aria-hidden="true" />
            )}
          </button>

          <Link
            to="/"
            className="inline-flex min-h-12 items-center rounded-xl border border-[#4F4B42] px-4 text-sm font-semibold text-[#C8C1B4] hover:bg-[#33312B] hover:text-[#F5F0E7]"
          >
            Home
          </Link>
        </div>
      </div>
    </header>
  );
}
