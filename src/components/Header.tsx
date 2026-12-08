import { motion } from 'motion/react';
import type { Theme } from '../hooks/useTheme';
import { MoonIcon, SunIcon } from './Icons';
import { Logo } from './Logo';
import { MotionButton } from './MotionButton';

interface HeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
}

export function Header({ theme, onToggleTheme }: HeaderProps) {
  const isDark = theme === 'dark';

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85"
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo className="h-10 w-10 shrink-0" />
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white">
              Ondoa
            </h1>
            <p className="text-xs text-slate-600 sm:text-sm dark:text-slate-400">
              Remove backgrounds in seconds
            </p>
          </div>
        </div>

        <MotionButton
          variant="secondary"
          size="sm"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {isDark ? (
            <>
              <SunIcon className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <MoonIcon className="h-4 w-4 text-slate-700" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </MotionButton>
      </div>
    </motion.header>
  );
}
