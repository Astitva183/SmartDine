import type { ReactNode } from 'react';
import type { UiSurface } from './Button';

export type BadgeTone = 'neutral' | 'leaf' | 'turmeric' | 'kumkum' | 'muted';

interface BadgeProps {
  tone?: BadgeTone;
  surface?: UiSurface;
  children: ReactNode;
  className?: string;
}

const LIGHT: Record<BadgeTone, string> = {
  neutral: 'bg-paper text-ink ring-steel-3',
  leaf: 'bg-leaf-tint text-leaf-deep ring-leaf/30',
  turmeric: 'bg-turmeric-tint text-[#6B4C00] ring-turmeric-deep/40',
  kumkum: 'bg-kumkum-tint text-kumkum-deep ring-kumkum/30',
  muted: 'bg-steel-2 text-ink-2 ring-steel-3',
};

const DARK: Record<BadgeTone, string> = {
  neutral: 'bg-chalk-board-2 text-chalk ring-chalk-line',
  leaf: 'bg-leaf/30 text-[#B9E8C9] ring-leaf',
  turmeric: 'bg-turmeric/20 text-turmeric ring-turmeric/60',
  kumkum: 'bg-kumkum/25 text-[#FFC3CB] ring-kumkum',
  muted: 'bg-black/15 text-chalk-muted ring-chalk-line',
};

/** Small status marker. Sentence case, never tracked-out caps. */
export function Badge({ tone = 'neutral', surface = 'dark', children, className = '' }: BadgeProps) {
  const toneClasses = surface === 'light' ? LIGHT[tone] : DARK[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-semibold leading-none ring-1 ring-inset ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
}
