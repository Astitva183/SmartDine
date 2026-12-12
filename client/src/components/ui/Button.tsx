import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';
/** light = steel floor surfaces, dark = chalkboard kitchen wall */
export type UiSurface = 'light' | 'dark';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  surface?: UiSurface;
  children: ReactNode;
}

const LIGHT: Record<ButtonVariant, string> = {
  primary:
    'bg-turmeric text-ink border-turmeric-deep/40 hover:bg-[#FFC21A] shadow-[inset_0_-2px_0_rgba(15,42,29,0.18)]',
  secondary: 'bg-paper text-ink border-steel-3 hover:border-ink-3 hover:bg-white',
  success:
    'bg-leaf text-white border-leaf-deep hover:bg-leaf-deep shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)]',
  danger:
    'bg-kumkum text-white border-kumkum-deep hover:bg-kumkum-deep shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)]',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-steel-2',
};

const DARK: Record<ButtonVariant, string> = {
  primary:
    'bg-turmeric text-ink border-turmeric hover:bg-[#FFC21A] shadow-[inset_0_-2px_0_rgba(15,42,29,0.25)]',
  secondary: 'bg-chalk-board-2 text-chalk border-chalk-line hover:border-chalk-muted',
  success: 'bg-leaf text-white border-[#2C9A5B] hover:bg-[#23894F]',
  danger: 'bg-kumkum text-white border-[#E0485C] hover:bg-kumkum-deep',
  ghost: 'bg-transparent text-chalk border-chalk-line hover:bg-chalk-board-2',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3.5 text-sm rounded-xl',
  md: 'min-h-12 px-4 text-[0.95rem] rounded-[14px]',
  lg: 'min-h-14 px-5 text-lg rounded-2xl',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  surface = 'dark',
  className = '',
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const tone = surface === 'light' ? LIGHT[variant] : DARK[variant];

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.965, y: 1 }}
      transition={SD_MOTION.micro}
      className={`inline-flex items-center justify-center gap-2 border font-semibold leading-none transition-[background-color,border-color,color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${SIZE[size]} ${tone} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
