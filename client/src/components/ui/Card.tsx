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

/** Plain surface. Kept deliberately quiet: hierarchy comes from layout, not chrome. */
export function Card({ children, surface = 'dark', className = '', animateIn = false }: CardProps) {
  const tone =
    surface === 'light'
      ? 'border-steel-3 bg-paper text-ink'
      : 'border-chalk-line bg-chalk-board-2 text-chalk';

  if (animateIn) {
    return (
      <motion.section
        layout
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={SD_MOTION.card}
        className={`rounded-[20px] border ${tone} ${className}`}
      >
        {children}
      </motion.section>
    );
  }

  return <section className={`rounded-[20px] border ${tone} ${className}`}>{children}</section>;
}
