import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { UiSurface } from './Button';

export type NotificationTone = 'sage' | 'terracotta' | 'brick' | 'neutral';

interface NotificationProps {
  tone?: NotificationTone;
  surface?: UiSurface;
  title: string;
  description?: string;
  onDismiss?: () => void;
}

const DARK_TONES: Record<NotificationTone, { classes: string; Icon: typeof Info }> = {
  sage: {
    classes: 'border-[#43866B] bg-[#43866B]/20 text-[#F5F0E7]',
    Icon: CheckCircle2,
  },
  terracotta: {
    classes: 'border-[#D97745] bg-[#D97745]/20 text-[#F5F0E7]',
    Icon: Info,
  },
  brick: {
    classes: 'border-[#B94A48] bg-[#B94A48]/25 text-[#F5F0E7]',
    Icon: AlertTriangle,
  },
  neutral: {
    classes: 'border-[#5B564C] bg-[#3D3A33] text-[#F5F0E7]',
    Icon: Info,
  },
};

const LIGHT_TONES: Record<NotificationTone, { classes: string; Icon: typeof Info }> = {
  sage: {
    classes: 'border-[#43866B] bg-[#E6F1EC] text-[#1F4233]',
    Icon: CheckCircle2,
  },
  terracotta: {
    classes: 'border-[#D97745] bg-[#F7E8DF] text-[#5C2B12]',
    Icon: Info,
  },
  brick: {
    classes: 'border-[#B94A48] bg-[#F9E8E8] text-[#6B2321]',
    Icon: AlertTriangle,
  },
  neutral: {
    classes: 'border-[#D8CFC0] bg-[#FDFBF7] text-[#24231F]',
    Icon: Info,
  },
};

export function Notification({
  tone = 'neutral',
  surface = 'dark',
  title,
  description,
  onDismiss,
}: NotificationProps) {
  const { classes, Icon } = surface === 'light' ? LIGHT_TONES[tone] : DARK_TONES[tone];
  const subtextClass = surface === 'light' ? 'text-[#4C483F]' : 'text-[#C8C1B4]';

  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={SD_MOTION.card}
      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-xs ${classes}`}
    >
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">{title}</p>
          {description && <p className={`text-xs ${subtextClass}`}>{description}</p>}
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/10"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
}
