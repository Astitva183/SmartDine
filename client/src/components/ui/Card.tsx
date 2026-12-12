import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import type { UiSurface } from './Button';

interface CardProps {
  children: ReactNode;
  surface?: UiSurface;
  className?: string;
  animateIn?: boolean;
}

export function Card({
  children,
  surface = 'dark',
  className = '',
  animateIn = false,
}: CardProps) {
  const surfaceClasses =
    surface === 'light'
      ? 'border-[#E2DACD] bg-[#FDFBF7] text-[#24231F] shadow-sm'
      : 'border-[#4F4B42] bg-[#33312B] text-[#F5F0E7] shadow-lg';

  if (animateIn) {
    return (
      <motion.section
        layout
        initial={{ opacity: 0, y: 10, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={SD_MOTION.card}
        className={`rounded-2xl border ${surfaceClasses} ${className}`}
      >
        {children}
      </motion.section>
    );
  }

  return (
    <section className={`rounded-2xl border ${surfaceClasses} ${className}`}>
      {children}
    </section>
  );
}
