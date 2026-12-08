import { describe, expect, it } from 'vitest';
import {
  MAX_BATCH_SIZE,
  MAX_FILE_SIZE_BYTES,
  formatFileSize,
  validateBackgroundImageFile,
  validateBatchFiles,
  validateSingleFile,
} from '../validation';

function makeMockFile(name: string, size: number, type: string): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('formatFileSize', () => {
  it('formats bytes, kilobytes, and megabytes cleanly', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('validateSingleFile', () => {
  it('accepts valid JPG, PNG, and WebP files within the size limit', () => {
    expect(validateSingleFile(makeMockFile('photo.jpg', 1024, 'image/jpeg'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('PORTRAIT.PNG', 2048, 'image/png'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('product.webp', 4096, 'image/webp'))).toEqual({
      valid: true,
    });
  });

  it('falls back to file extension when MIME type is empty', () => {
    expect(validateSingleFile(makeMockFile('camera.jpeg', 1024, ''))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('GRAPHIC.WEBP', 1024, ''))).toEqual({
      valid: true,
    });
  });

  it('rejects unsupported formats with a clear message', () => {
    const gifResult = validateSingleFile(makeMockFile('anim.gif', 1024, 'image/gif'));
    expect(gifResult.valid).toBe(false);
    if (!gifResult.valid) {
      expect(gifResult.reason).toContain('JPG, PNG, or WebP');
    }

    const svgResult = validateSingleFile(makeMockFile('vector.svg', 1024, 'image/svg+xml'));
    expect(svgResult.valid).toBe(false);

    const unknownResult = validateSingleFile(makeMockFile('document.pdf', 1024, ''));
    expect(unknownResult.valid).toBe(false);
  });

  it('rejects 0-byte files', () => {
    const emptyResult = validateSingleFile(makeMockFile('empty.png', 0, 'image/png'));
    expect(emptyResult.valid).toBe(false);
    if (!emptyResult.valid) {
      expect(emptyResult.reason).toContain('empty');
    }
  });

  it('accepts exactly 15 MB and rejects 15 MB + 1 byte', () => {
    expect(
      validateSingleFile(makeMockFile('exact.jpg', MAX_FILE_SIZE_BYTES, 'image/jpeg')),
    ).toEqual({ valid: true });

    const oversized = validateSingleFile(
      makeMockFile('huge.png', MAX_FILE_SIZE_BYTES + 1, 'image/png'),
    );
    expect(oversized.valid).toBe(false);
    if (!oversized.valid) {
      expect(oversized.reason).toContain('15 MB');
    }
  });
});

describe('validateBackgroundImageFile', () => {
  it('applies the same image validation rules for custom background images', () => {
    expect(
      validateBackgroundImageFile(makeMockFile('backdrop.jpg', 5000, 'image/jpeg')),
    ).toEqual({ valid: true });

    const invalid = validateBackgroundImageFile(makeMockFile('notes.txt', 100, 'text/plain'));
    expect(invalid.valid).toBe(false);
  });
});

describe('validateBatchFiles', () => {
  it('enforces the 10-image batch limit alongside existing items and per-file errors', () => {
    const incoming = [
      makeMockFile('one.jpg', 1024, 'image/jpeg'),
      makeMockFile('bad.gif', 1024, 'image/gif'),
      makeMockFile('two.png', 1024, 'image/png'),
      makeMockFile('three.webp', 1024, 'image/webp'),
      makeMockFile('four.jpg', 1024, 'image/jpeg'),
    ];

    const result = validateBatchFiles(incoming, MAX_BATCH_SIZE - 2);
    expect(result.accepted.map((file) => file.name)).toEqual(['one.jpg', 'two.png']);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toContain('bad.gif');
    expect(result.errors[1]).toContain('2 extra images were skipped');
  });

  it('uses singular wording when exactly 1 valid file overflows the batch limit', () => {
    const incoming = [
      makeMockFile('a.png', 512, 'image/png'),
      makeMockFile('b.png', 512, 'image/png'),
    ];
    const result = validateBatchFiles(incoming, MAX_BATCH_SIZE - 1);
    expect(result.accepted).toHaveLength(1);
    expect(result.errors).toEqual([
      `Batch limit is ${MAX_BATCH_SIZE} images. 1 extra image was skipped.`,
    ]);
  });
});
