import { useRef } from 'react';
import type { ImageItem } from '../../types/image';
import {
  LIFT_STAGES,
  canNavigateToStage,
  type LiftStage,
} from './liftTypes';

interface StageTrackProps {
  activeStage: LiftStage;
  completedStages: ReadonlySet<LiftStage>;
  activeItem: ImageItem | null;
  onSelectStage: (stage: LiftStage) => void;
  onUnavailableSelect?: (label: string) => void;
}

export function StageTrack({
  activeStage,
  completedStages,
  activeItem,
  onSelectStage,
  onUnavailableSelect,
}: StageTrackProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = buttonRefs.current[(idx + 1) % LIFT_STAGES.length];
      next?.focus();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev =
        buttonRefs.current[(idx - 1 + LIFT_STAGES.length) % LIFT_STAGES.length];
      prev?.focus();
    }
  };

  return (
    <nav
      aria-label="The Lift 6-stage workflow track"
      className="rounded-2xl border border-slate-800/90 bg-[#0d1014]/90 px-3 py-3 sm:px-5 sm:py-3.5"
    >
      <div className="relative grid grid-cols-6 items-start gap-1 sm:gap-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[19px] right-[8%] left-[8%] h-px bg-slate-800"
        />

        {LIFT_STAGES.map((stageMeta, idx) => {
          const isActive = activeStage === stageMeta.id;
          const isCompleted = completedStages.has(stageMeta.id);
          const isClickable = canNavigateToStage(
            stageMeta.id,
            activeStage,
            completedStages,
            activeItem,
          );

          const cubeStyles = !stageMeta.available
            ? 'border-slate-800 bg-slate-950/80 text-slate-600'
            : isActive
              ? 'border-teal-400 bg-teal-500/20 text-teal-300 shadow-[0_0_18px_rgba(20,184,166,0.55)]'
              : isCompleted
                ? 'border-teal-500/70 bg-teal-950/80 text-teal-300 shadow-[0_0_10px_rgba(20,184,166,0.22)] hover:border-teal-400'
                : 'border-slate-700/80 bg-slate-900 text-slate-400';

          return (
            <button
              key={stageMeta.id}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              data-testid={`stage-cube-${stageMeta.id}`}
              aria-current={isActive ? 'step' : undefined}
              aria-disabled={!isClickable}
              onKeyDown={(event) => handleKeyDown(event, idx)}
              onClick={() => {
                if (!stageMeta.available) {
                  onUnavailableSelect?.(stageMeta.label);
                  return;
                }
                if (isClickable) {
                  onSelectStage(stageMeta.id);
                }
              }}
              title={
                !stageMeta.available
                  ? `${stageMeta.label}: coming in Step 2`
                  : isClickable
                    ? `Stage ${stageMeta.index}: ${stageMeta.label} — ${stageMeta.description}`
                    : `Stage ${stageMeta.index}: ${stageMeta.label}`
              }
              className={`group relative z-10 flex flex-col items-center gap-1.5 rounded-xl px-1 py-1 text-center transition-transform ${
                isClickable
                  ? 'cursor-pointer hover:-translate-y-0.5'
                  : 'cursor-default opacity-75'
              }`}
            >
              <span
                className={`relative flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-semibold transition-all sm:h-9 sm:w-9 ${cubeStyles}`}
              >
                {/* Subtle top-right cube bevel highlight */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0.5 rounded-[5px] border ${
                    isActive
                      ? 'border-teal-300/40'
                      : isCompleted
                        ? 'border-teal-400/20'
                        : 'border-white/5'
                  }`}
                />
                <span className="relative tabular-nums">{stageMeta.index}</span>
              </span>

              <span
                className={`lift-heading text-[11px] font-medium tracking-tight sm:text-xs ${
                  isActive
                    ? 'text-teal-300'
                    : isCompleted
                      ? 'text-slate-200'
                      : 'text-slate-500'
                }`}
              >
                {stageMeta.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
