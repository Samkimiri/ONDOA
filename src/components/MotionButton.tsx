import { motion, type HTMLMotionProps } from 'motion/react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

interface MotionButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  studio?: boolean;
  children: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-teal-600 text-white shadow-sm hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400',
  secondary:
    'border border-slate-300 bg-white text-slate-800 shadow-xs hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
  ghost:
    'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
  danger:
    'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60',
};

const STUDIO_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-teal-500 text-slate-950 font-semibold shadow-[0_0_20px_rgba(20,184,166,0.28)] hover:bg-teal-400',
  secondary:
    'border border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-teal-500/60 hover:bg-slate-800',
  ghost:
    'text-slate-300 hover:bg-slate-800/80 hover:text-white',
  danger:
    'border border-rose-800/80 bg-rose-950/60 text-rose-300 hover:bg-rose-900/70',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'px-4 py-2 text-sm gap-2 rounded-xl',
};

const STUDIO_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-1.5 text-xs gap-1.5 rounded-full',
  md: 'px-4.5 py-2 text-sm gap-2 rounded-full',
};

export function MotionButton({
  variant = 'secondary',
  size = 'md',
  studio = false,
  className = '',
  disabled = false,
  type = 'button',
  children,
  ...rest
}: MotionButtonProps) {
  const variantClasses = studio
    ? STUDIO_VARIANT_CLASSES[variant]
    : VARIANT_CLASSES[variant];
  const sizeClasses = studio ? STUDIO_SIZE_CLASSES[size] : SIZE_CLASSES[size];

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      className={`inline-flex cursor-pointer items-center justify-center font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
