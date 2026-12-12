import type { UiSurface } from './Button';

interface SkeletonProps {
  surface?: UiSurface;
  className?: string;
}

export function SkeletonBlock({ surface = 'light', className = '' }: SkeletonProps) {
  const tone =
    surface === 'light'
      ? 'bg-[#E6DEC9] animate-pulse'
      : 'bg-[#3D3A33] animate-pulse';

  return <div className={`rounded-xl ${tone} ${className}`} aria-hidden="true" />;
}
