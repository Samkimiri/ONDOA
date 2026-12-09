import { describe, expect, it } from 'vitest';
import {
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
  it('formats bytes, kilobytes, megabytes, and gigabytes cleanly', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatFileSize(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');
  });
});

describe('validateSingleFile (unlimited)', () => {
  it('accepts JPG, PNG, WebP, AVIF, BMP, and GIF files', () => {
    expect(validateSingleFile(makeMockFile('photo.jpg', 1024, 'image/jpeg'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('PORTRAIT.PNG', 2048, 'image/png'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('product.webp', 4096, 'image/webp'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('modern.avif', 4096, 'image/avif'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('raw.bmp', 4096, 'image/bmp'))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('clip.gif', 4096, 'image/gif'))).toEqual({
      valid: true,
    });
  });

  it('accepts files of any size including 100 MB+ and 500 MB+', () => {
    expect(
      validateSingleFile(makeMockFile('huge.bmp', 120 * 1024 * 1024, 'image/bmp')),
    ).toEqual({ valid: true });
    expect(
      validateSingleFile(makeMockFile('massive.png', 500 * 1024 * 1024, 'image/png')),
    ).toEqual({ valid: true });
  });

  it('falls back to extension when MIME type is empty', () => {
    expect(validateSingleFile(makeMockFile('camera.avif', 1024, ''))).toEqual({
      valid: true,
    });
    expect(validateSingleFile(makeMockFile('scan.bmp', 1024, ''))).toEqual({
      valid: true,
    });
  });

  it('rejects 0-byte empty files and obvious non-image files', () => {
    const emptyResult = validateSingleFile(makeMockFile('empty.png', 0, 'image/png'));
    expect(emptyResult.valid).toBe(false);

    const textResult = validateSingleFile(makeMockFile('notes.txt', 100, 'text/plain'));
    expect(textResult.valid).toBe(false);
  });
});

describe('validateBackgroundImageFile', () => {
  it('accepts valid image files of any size for custom backgrounds', () => {
    expect(
      validateBackgroundImageFile(
        makeMockFile('backdrop.avif', 25 * 1024 * 1024, 'image/avif'),
      ),
    ).toEqual({ valid: true });
  });
});

describe('validateBatchFiles (unlimited batch)', () => {
  it('accepts batches of 200+ images without artificial count limits', () => {
    const incoming = Array.from({ length: 220 }, (_, i) =>
      makeMockFile(`img-${i + 1}.png`, 2048, 'image/png'),
    );

    const result = validateBatchFiles(incoming, 50);
    expect(result.accepted).toHaveLength(220);
    expect(result.errors).toEqual([]);
  });

  it('filters out empty/non-image entries while keeping valid images', () => {
    const incoming = [
      makeMockFile('ok.jpg', 1024, 'image/jpeg'),
      makeMockFile('empty.png', 0, 'image/png'),
      makeMockFile('readme.txt', 500, 'text/plain'),
      makeMockFile('good.gif', 1024, 'image/gif'),
    ];

    const result = validateBatchFiles(incoming, 0);
    expect(result.accepted.map((f) => f.name)).toEqual(['ok.jpg', 'good.gif']);
    expect(result.errors).toHaveLength(2);
  });
});
