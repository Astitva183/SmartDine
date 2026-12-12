import type { UiSurface } from './Button';

interface SkeletonProps {
  surface?: UiSurface;
  className?: string;
}

/** Shimmering placeholder. The sweep is pure CSS so it costs nothing to render. */
export function SkeletonBlock({ surface = 'light', className = '' }: SkeletonProps) {
  const base = surface === 'light' ? 'bg-steel-2' : 'bg-chalk-board-2';
  const sheen = surface === 'light' ? 'via-white/70' : 'via-chalk/10';

  return (
    <div className={`relative overflow-hidden rounded-xl ${base} ${className}`} aria-hidden="true">
      <div
        className={`absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent ${sheen} to-transparent`}
      />
    </div>
  );
}
