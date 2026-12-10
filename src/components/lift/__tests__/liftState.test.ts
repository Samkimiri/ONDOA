import { describe, expect, it } from 'vitest';
import type { ImageItem, ImageStatus } from '../../../types/image';
import {
  LIFT_STAGES,
  canNavigateToStage,
  computeCompletedStages,
  deriveAutoStage,
  type LiftStage,
} from '../liftTypes';

function makeItem(status: ImageStatus): ImageItem {
  return {
    id: 'img-1',
    file: new File(['abc'], 'photo.png', { type: 'image/png' }),
    name: 'photo.png',
    size: 3,
    originalUrl: null,
    thumbnailUrl: null,
    resultBlob: null,
    resultUrl: null,
    resultStorageKey: null,
    width: null,
    height: null,
    status,
    progress: null,
    error: status === 'error' ? 'Failed to decode' : null,
    background: { type: 'transparent' },
    executionMode: null,
    fallbackLabel: null,
    processingMs: null,
  };
}

describe('liftTypes stage state helpers', () => {
  it('marks all 6 Lift stages available in Step 2', () => {
    expect(LIFT_STAGES).toHaveLength(6);
    expect(LIFT_STAGES.every((stage) => stage.available)).toBe(true);
  });

  it('maps image statuses cleanly and never leaves Scan stuck on error or cancel', () => {
    expect(deriveAutoStage(null)).toBe('drop');
    expect(deriveAutoStage(makeItem('queued'))).toBe('scan');
    expect(deriveAutoStage(makeItem('processing'))).toBe('scan');
    expect(deriveAutoStage(makeItem('done'))).toBe('peel');
    expect(deriveAutoStage(makeItem('error'))).toBe('drop');
    expect(deriveAutoStage(makeItem('cancelled'))).toBe('drop');
  });

  it('tracks completed stages across Peel, Orbit, Stage, and Export', () => {
    const doneItem = makeItem('done');
    const beforePeel = computeCompletedStages(doneItem, false);
    expect(beforePeel.has('drop')).toBe(true);
    expect(beforePeel.has('scan')).toBe(true);
    expect(beforePeel.has('peel')).toBe(false);

    const afterPeel = computeCompletedStages(doneItem, true);
    expect(afterPeel.has('peel')).toBe(true);
    expect(afterPeel.has('orbit')).toBe(false);

    const afterStage = computeCompletedStages(
      doneItem,
      true,
      new Set<LiftStage>(['stage']),
      false,
    );
    expect(afterStage.has('orbit')).toBe(true);
    expect(afterStage.has('stage')).toBe(true);
    expect(afterStage.has('export')).toBe(false);

    const afterExport = computeCompletedStages(
      doneItem,
      true,
      new Set<LiftStage>(['export']),
      true,
    );
    expect(afterExport.has('export')).toBe(true);
  });

  it('allows jumping freely across completed & unlocked stages while locking Scan after completion', () => {
    const doneItem = makeItem('done');
    const completed = computeCompletedStages(doneItem, true);

    expect(canNavigateToStage('drop', 'peel', completed, doneItem)).toBe(true);
    expect(canNavigateToStage('orbit', 'peel', completed, doneItem)).toBe(true);
    expect(canNavigateToStage('stage', 'peel', completed, doneItem)).toBe(true);
    expect(canNavigateToStage('export', 'peel', completed, doneItem)).toBe(true);
    expect(canNavigateToStage('peel', 'export', completed, doneItem)).toBe(true);
    // Scan cannot be re-entered once item is done
    expect(canNavigateToStage('scan', 'peel', completed, doneItem)).toBe(false);
  });

  it('keeps Orbit, Stage, and Export locked while scanning', () => {
    const processingItem = makeItem('processing');
    const completed = computeCompletedStages(processingItem, false);
    expect(canNavigateToStage('drop', 'scan', completed, processingItem)).toBe(true);
    expect(canNavigateToStage('peel', 'scan', completed, processingItem)).toBe(false);
    expect(canNavigateToStage('orbit', 'scan', completed, processingItem)).toBe(false);
    expect(canNavigateToStage('stage', 'scan', completed, processingItem)).toBe(false);
    expect(canNavigateToStage('export', 'scan', completed, processingItem)).toBe(false);
  });
});
