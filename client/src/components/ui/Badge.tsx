import type { ReactNode } from 'react';
import type { UiSurface } from './Button';

export type BadgeTone = 'neutral' | 'terracotta' | 'sage' | 'brick' | 'muted';

interface BadgeProps {
  tone?: BadgeTone;
  surface?: UiSurface;
  children: ReactNode;
  className?: string;
}

const DARK_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-[#3D3A33] text-[#F5F0E7] border-[#5B564C]',
  terracotta: 'bg-[#D97745]/20 text-[#F5B08C] border-[#D97745]',
  sage: 'bg-[#43866B]/25 text-[#AEE3CC] border-[#43866B]',
  brick: 'bg-[#B94A48]/25 text-[#F6B8B7] border-[#B94A48]',
  muted: 'bg-[#2E2C27] text-[#C8C1B4] border-[#4F4B42]',
};

const LIGHT_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-[#F5F0E7] text-[#24231F] border-[#D8CFC0]',
  terracotta: 'bg-[#F7E8DF] text-[#7D3A18] border-[#D97745]',
  sage: 'bg-[#E6F1EC] text-[#255240] border-[#43866B]',
  brick: 'bg-[#F9E8E8] text-[#7D2B29] border-[#B94A48]',
  muted: 'bg-[#EDE6DA] text-[#4C483F] border-[#CFC6B7]',
};

export function Badge({
  tone = 'neutral',
  surface = 'dark',
  children,
  className = '',
}: BadgeProps) {
  const toneClasses = surface === 'light' ? LIGHT_TONES[tone] : DARK_TONES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
}
