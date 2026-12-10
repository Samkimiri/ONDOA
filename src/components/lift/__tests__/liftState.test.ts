import { describe, expect, it } from 'vitest';
import type { ImageItem, ImageStatus } from '../../../types/image';
import {
  canNavigateToStage,
  computeCompletedStages,
  deriveAutoStage,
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
  it('maps image statuses cleanly and never leaves Scan stuck on error or cancel', () => {
    expect(deriveAutoStage(null)).toBe('drop');
    expect(deriveAutoStage(makeItem('queued'))).toBe('scan');
    expect(deriveAutoStage(makeItem('processing'))).toBe('scan');
    expect(deriveAutoStage(makeItem('done'))).toBe('peel');
    expect(deriveAutoStage(makeItem('error'))).toBe('drop');
    expect(deriveAutoStage(makeItem('cancelled'))).toBe('drop');
  });

  it('tracks completed stages and allows returning to Drop after Peel completes', () => {
    const doneItem = makeItem('done');
    const beforePeel = computeCompletedStages(doneItem, false);
    expect(beforePeel.has('drop')).toBe(true);
    expect(beforePeel.has('scan')).toBe(true);
    expect(beforePeel.has('peel')).toBe(false);

    const afterPeel = computeCompletedStages(doneItem, true);
    expect(afterPeel.has('peel')).toBe(true);

    expect(canNavigateToStage('drop', 'peel', afterPeel, doneItem)).toBe(true);
    expect(canNavigateToStage('peel', 'drop', afterPeel, doneItem)).toBe(true);
    // Scan cannot be re-entered once item is done
    expect(canNavigateToStage('scan', 'peel', afterPeel, doneItem)).toBe(false);
    // Step 2 stages remain unavailable in Step 1
    expect(canNavigateToStage('orbit', 'peel', afterPeel, doneItem)).toBe(false);
  });

  it('allows returning to Drop while scanning and keeps unavailable stages locked', () => {
    const processingItem = makeItem('processing');
    const completed = computeCompletedStages(processingItem, false);
    expect(canNavigateToStage('drop', 'scan', completed, processingItem)).toBe(true);
    expect(canNavigateToStage('peel', 'scan', completed, processingItem)).toBe(false);
  });
});
