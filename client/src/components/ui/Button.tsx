import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type UiSurface = 'light' | 'dark';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  surface?: UiSurface;
  children: ReactNode;
}

const DARK_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#D97745] text-[#24231F] hover:bg-[#C46433] border border-[#D97745] font-bold shadow-xs',
  secondary:
    'bg-[#3D3A33] text-[#F5F0E7] hover:bg-[#4F4B42] border border-[#5B564C] font-semibold',
  success:
    'bg-[#43866B] text-[#F5F0E7] hover:bg-[#366E57] border border-[#43866B] font-bold shadow-xs',
  danger:
    'bg-[#B94A48] text-[#F5F0E7] hover:bg-[#9B3937] border border-[#B94A48] font-bold shadow-xs',
  ghost:
    'bg-transparent text-[#F5F0E7] hover:bg-[#3D3A33] border border-[#4F4B42] font-semibold',
};

const LIGHT_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#D97745] text-[#24231F] hover:bg-[#C46433] border border-[#D97745] font-bold shadow-xs',
  secondary:
    'bg-[#FDFBF7] text-[#24231F] hover:bg-[#EFE7DA] border border-[#D8CFC0] font-semibold',
  success:
    'bg-[#366E57] text-[#F5F0E7] hover:bg-[#2B5946] border border-[#366E57] font-bold shadow-xs',
  danger:
    'bg-[#B94A48] text-[#FDFBF7] hover:bg-[#9B3937] border border-[#B94A48] font-bold shadow-xs',
  ghost:
    'bg-transparent text-[#24231F] hover:bg-[#EDE5D8] border border-[#D8CFC0] font-semibold',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-12 px-4 py-2.5 text-sm rounded-xl',
  lg: 'min-h-14 px-5 py-3 text-base rounded-2xl',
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
  const variantClasses = surface === 'light' ? LIGHT_VARIANTS[variant] : DARK_VARIANTS[variant];

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={SD_MOTION.micro}
      className={`inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] disabled:cursor-not-allowed disabled:opacity-45 ${SIZE_CLASSES[size]} ${variantClasses} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
