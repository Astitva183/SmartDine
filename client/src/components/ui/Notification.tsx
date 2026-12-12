import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { UiSurface } from './Button';

export type NotificationTone = 'leaf' | 'turmeric' | 'kumkum' | 'neutral';

interface NotificationProps {
  tone?: NotificationTone;
  surface?: UiSurface;
  title: string;
  description?: string;
  onDismiss?: () => void;
}

const ICONS: Record<NotificationTone, typeof Info> = {
  leaf: CheckCircle2,
  turmeric: Info,
  kumkum: AlertTriangle,
  neutral: Info,
};

/** Bar color on the leading edge carries the tone; the body stays calm. */
const BAR: Record<NotificationTone, string> = {
  leaf: 'bg-leaf',
  turmeric: 'bg-turmeric',
  kumkum: 'bg-kumkum',
  neutral: 'bg-ink-3',
};

const ICON_COLOR_LIGHT: Record<NotificationTone, string> = {
  leaf: 'text-leaf',
  turmeric: 'text-turmeric-deep',
  kumkum: 'text-kumkum',
  neutral: 'text-ink-2',
};

const ICON_COLOR_DARK: Record<NotificationTone, string> = {
  leaf: 'text-[#7FD3A0]',
  turmeric: 'text-turmeric',
  kumkum: 'text-[#FF8F9E]',
  neutral: 'text-chalk-muted',
};

export function Notification({
  tone = 'neutral',
  surface = 'dark',
  title,
  description,
  onDismiss,
}: NotificationProps) {
  const Icon = ICONS[tone];
  const isLight = surface === 'light';

  return (
    <motion.div
      role="status"
      aria-live="polite"
      layout
      initial={{ opacity: 0, y: -10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.98 }}
      transition={SD_MOTION.dialog}
      className={`relative flex items-center gap-3 overflow-hidden rounded-2xl py-3 pr-2 pl-5 ${
        isLight
          ? 'bg-paper text-ink ring-1 ring-steel-3'
          : 'bg-chalk-board-2 text-chalk ring-1 ring-chalk-line'
      }`}
    >
      <span className={`absolute inset-y-0 left-0 w-1.5 ${BAR[tone]}`} aria-hidden="true" />
      <Icon
        className={`h-5 w-5 shrink-0 ${isLight ? ICON_COLOR_LIGHT[tone] : ICON_COLOR_DARK[tone]}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-snug">{title}</p>
        {description && (
          <p className={`text-sm leading-snug ${isLight ? 'text-ink-2' : 'text-chalk-muted'}`}>
            {description}
          </p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isLight ? 'hover:bg-steel-2' : 'hover:bg-black/20'
          }`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
}
