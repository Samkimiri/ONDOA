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
    'bg-teal-700 text-white shadow-xs hover:bg-teal-800 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300',
  secondary:
    'border border-zinc-200 bg-white text-zinc-800 shadow-xs hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800',
  ghost:
    'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100',
  danger:
    'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60',
};

const STUDIO_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-teal-400 text-zinc-950 font-semibold shadow-[0_0_20px_rgba(45,212,191,0.22)] hover:bg-teal-300',
  secondary:
    'border border-zinc-800 bg-zinc-900/90 text-zinc-100 hover:border-teal-400/50 hover:bg-zinc-800/90',
  ghost:
    'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100',
  danger:
    'border border-rose-900/80 bg-rose-950/60 text-rose-300 hover:bg-rose-900/70',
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
