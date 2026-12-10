import { motion } from 'motion/react';
import type { ViewMode } from '../hooks/useLiftPreferences';
import type { Theme } from '../hooks/useTheme';
import type { ExecutionMode, QualityMode } from '../types/image';
import { MoonIcon, SunIcon, ZapIcon } from './Icons';
import { Logo } from './Logo';
import { MotionButton } from './MotionButton';

interface HeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  qualityMode: QualityMode;
  onQualityModeChange: (mode: QualityMode) => void;
  activeMode: ExecutionMode | null;
  offlineReady: boolean;
  warmupPercent: number | null;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

function formatExecutionMode(mode: ExecutionMode | null): string {
  switch (mode) {
    case 'webgpu':
      return 'WebGPU';
    case 'wasm-mt':
      return 'WASM · Multi-thread';
    case 'wasm-st':
      return 'WASM · Single-thread';
    default:
      return 'Initializing...';
  }
}

export function Header({
  theme,
  onToggleTheme,
  qualityMode,
  onQualityModeChange,
  activeMode,
  offlineReady,
  warmupPercent,
  viewMode,
  onViewModeChange,
}: HeaderProps) {
  const isDark = theme === 'dark';
  const isLift = viewMode === 'lift';

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className={
        isLift
          ? 'border-b border-slate-800/90 bg-[#0a0b0d]/95 backdrop-blur-md'
          : 'border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85'
      }
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo className="h-10 w-10 shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className={
                  isLift
                    ? 'text-lg font-bold tracking-tight text-white sm:text-xl'
                    : 'text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white'
                }
              >
                Ondoa
              </h1>
              <span
                data-testid="execution-mode-badge"
                className={
                  isLift
                    ? 'inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300'
                    : 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }
                title="Active local inference engine"
              >
                <ZapIcon
                  className={
                    isLift
                      ? 'h-3 w-3 text-teal-400'
                      : 'h-3 w-3 text-teal-600 dark:text-teal-400'
                  }
                />
                <span>{formatExecutionMode(activeMode)}</span>
              </span>
              {offlineReady ? (
                <span
                  data-testid="offline-ready-badge"
                  className={
                    isLift
                      ? 'hidden items-center gap-1 rounded-full bg-teal-950/70 px-2 py-0.5 text-[11px] font-medium text-teal-300 sm:inline-flex'
                      : 'hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-950/60 dark:text-emerald-300'
                  }
                  title="Model cached locally for offline use"
                >
                  <span
                    className={
                      isLift
                        ? 'h-1.5 w-1.5 rounded-full bg-teal-400'
                        : 'h-1.5 w-1.5 rounded-full bg-emerald-500'
                    }
                  />
                  <span>Offline ready</span>
                </span>
              ) : warmupPercent !== null ? (
                <span
                  className={
                    isLift
                      ? 'hidden items-center gap-1 rounded-full bg-teal-950/70 px-2 py-0.5 text-[11px] font-medium text-teal-300 sm:inline-flex'
                      : 'hidden items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 sm:inline-flex dark:bg-teal-950/60 dark:text-teal-300'
                  }
                >
                  <span>Caching model {warmupPercent}%</span>
                </span>
              ) : null}
            </div>
            <p
              className={
                isLift
                  ? 'text-xs text-slate-400 sm:text-sm'
                  : 'text-xs text-slate-600 sm:text-sm dark:text-slate-400'
              }
            >
              Remove backgrounds in seconds
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Workspace view mode"
            className={
              isLift
                ? 'inline-flex rounded-full border border-slate-800 bg-slate-900/90 p-0.5'
                : 'inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800'
            }
          >
            <button
              type="button"
              data-testid="view-toggle-classic"
              onClick={() => onViewModeChange('classic')}
              aria-pressed={!isLift}
              className={`cursor-pointer px-2.5 py-1 text-xs font-medium transition-colors ${
                isLift
                  ? 'rounded-full text-slate-400 hover:text-white'
                  : 'rounded-lg bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
              }`}
            >
              Classic view
            </button>
            <button
              type="button"
              data-testid="view-toggle-lift"
              onClick={() => onViewModeChange('lift')}
              aria-pressed={isLift}
              className={`cursor-pointer px-2.5 py-1 text-xs font-medium transition-colors ${
                isLift
                  ? 'rounded-full bg-teal-500 text-slate-950 shadow-[0_0_12px_rgba(20,184,166,0.35)]'
                  : 'rounded-lg text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              The Lift 3D
            </button>
          </div>

          <div
            role="group"
            aria-label="Processing quality mode"
            className={
              isLift
                ? 'inline-flex rounded-full border border-slate-800 bg-slate-900/90 p-0.5'
                : 'inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800'
            }
          >
            <button
              type="button"
              onClick={() => onQualityModeChange('fast')}
              aria-pressed={qualityMode === 'fast'}
              className={`cursor-pointer px-2.5 py-1 text-xs font-medium transition-colors ${
                isLift ? 'rounded-full' : 'rounded-lg'
              } ${
                qualityMode === 'fast'
                  ? isLift
                    ? 'bg-slate-800 text-teal-300'
                    : 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : isLift
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Fast
            </button>
            <button
              type="button"
              onClick={() => onQualityModeChange('best')}
              aria-pressed={qualityMode === 'best'}
              className={`cursor-pointer px-2.5 py-1 text-xs font-medium transition-colors ${
                isLift ? 'rounded-full' : 'rounded-lg'
              } ${
                qualityMode === 'best'
                  ? isLift
                    ? 'bg-slate-800 text-teal-300'
                    : 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : isLift
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Best quality
            </button>
          </div>

          {!isLift && (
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
          )}
        </div>
      </div>
    </motion.header>
  );
}
