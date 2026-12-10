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
    description: 'Inspect layer depth',
    available: true,
  },
  {
    id: 'stage',
    index: 5,
    label: 'Stage',
    description: '3D backdrop panels',
    available: true,
  },
  {
    id: 'export',
    index: 6,
    label: 'Export',
    description: 'Flatten & download PNG',
    available: true,
  },
] as const;

export const LIFT_STAGE_PRESET_COLORS = [
  { label: 'Pure White', value: '#ffffff' },
  { label: 'Obsidian', value: '#09090b' },
  { label: 'Soft Zinc', value: '#e4e4e7' },
  { label: 'Petrol Teal', value: '#0f766e' },
  { label: 'Sky Blue', value: '#0284c7' },
  { label: 'Coral', value: '#f43f5e' },
  { label: 'Warm Amber', value: '#f59e0b' },
  { label: 'Emerald', value: '#10b981' },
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
  visitedStages?: ReadonlySet<LiftStage>,
  exported?: boolean,
): Set<LiftStage> {
  if (!item) {
    return new Set();
  }
  if (item.status !== 'done') {
    return new Set<LiftStage>(['drop']);
  }

  const completed = new Set<LiftStage>(['drop', 'scan']);
  if (peelComplete) {
    completed.add('peel');
  }
  if (
    visitedStages?.has('orbit') ||
    visitedStages?.has('stage') ||
    visitedStages?.has('export')
  ) {
    completed.add('orbit');
  }
  if (visitedStages?.has('stage') || visitedStages?.has('export')) {
    completed.add('stage');
  }
  if (exported) {
    completed.add('export');
  }
  return completed;
}

/**
 * Returns whether the user can jump to a clicked stage cube.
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
  // Never re-enter a looping scan ring once the item is no longer queued/processing
  if (
    target === 'scan' &&
    item !== null &&
    item.status !== 'queued' &&
    item.status !== 'processing'
  ) {
    return false;
  }
  if (target === activeStage || completedStages.has(target)) {
    return true;
  }
  if (
    item?.status === 'done' &&
    completedStages.has('peel') &&
    (target === 'orbit' || target === 'stage' || target === 'export')
  ) {
    return true;
  }
  return false;
}
