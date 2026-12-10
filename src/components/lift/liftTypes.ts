import type { ImageItem } from '../../types/image';

export type LiftStage = 'drop' | 'scan' | 'peel' | 'orbit' | 'stage' | 'export';

export interface LiftStageMeta {
  id: LiftStage;
  index: number;
  label: string;
  description: string;
  available: boolean;
}

export const LIFT_STAGES: readonly LiftStageMeta[] = [
  {
    id: 'drop',
    index: 1,
    label: 'Drop',
    description: 'Floating photo slab',
    available: true,
  },
  {
    id: 'scan',
    index: 2,
    label: 'Scan',
    description: 'Local AI pass',
    available: true,
  },
  {
    id: 'peel',
    index: 3,
    label: 'Peel',
    description: 'Subject lifts free',
    available: true,
  },
  {
    id: 'orbit',
    index: 4,
    label: 'Orbit',
    description: 'Step 2 · Inspect depth',
    available: false,
  },
  {
    id: 'stage',
    index: 5,
    label: 'Stage',
    description: 'Step 2 · 3D backdrops',
    available: false,
  },
  {
    id: 'export',
    index: 6,
    label: 'Export',
    description: 'Step 2 · Flatten & fly',
    available: false,
  },
] as const;

export function getStageMeta(stage: LiftStage): LiftStageMeta {
  return LIFT_STAGES.find((entry) => entry.id === stage) ?? LIFT_STAGES[0];
}

/**
 * Determines the automatic stage for the active image item.
 * Guarantees Scan never persists after completion, failure, or cancellation.
 */
export function deriveAutoStage(item: ImageItem | null): LiftStage {
  if (!item) {
    return 'drop';
  }
  switch (item.status) {
    case 'queued':
    case 'processing':
      return 'scan';
    case 'done':
      return 'peel';
    case 'error':
    case 'cancelled':
      return 'drop';
  }
}

/**
 * Computes which stages have been completed for the active image item.
 */
export function computeCompletedStages(
  item: ImageItem | null,
  peelComplete: boolean,
): Set<LiftStage> {
  if (!item) {
    return new Set();
  }
  if (item.status === 'done') {
    const completed = new Set<LiftStage>(['drop', 'scan']);
    if (peelComplete) {
      completed.add('peel');
    }
    return completed;
  }
  return new Set<LiftStage>(['drop']);
}

/**
 * Returns whether the user can jump back to a clicked stage cube.
 */
export function canNavigateToStage(
  target: LiftStage,
  activeStage: LiftStage,
  completedStages: ReadonlySet<LiftStage>,
  item: ImageItem | null,
): boolean {
  const meta = getStageMeta(target);
  if (!meta.available) {
    return false;
  }
  if (target === activeStage) {
    return true;
  }
  if (!completedStages.has(target)) {
    return false;
  }
  // Never re-enter a looping scan ring once the item is no longer queued/processing
  if (
    target === 'scan' &&
    item !== null &&
    item.status !== 'queued' &&
    item.status !== 'processing'
  ) {
    return false;
  }
  return true;
}
