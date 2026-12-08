import { describe, expect, it } from 'vitest';
import {
  buildDownloadFilename,
  buildUniqueDownloadNames,
  buildZipFilename,
} from '../downloadNaming';

describe('buildDownloadFilename', () => {
  it('strips the source extension and appends -ondoa.png', () => {
    expect(buildDownloadFilename('portrait.jpg')).toBe('portrait-ondoa.png');
    expect(buildDownloadFilename('PRODUCT_SHOT.WEBP')).toBe('PRODUCT_SHOT-ondoa.png');
    expect(buildDownloadFilename('my.vacation.photo.jpeg')).toBe('my.vacation.photo-ondoa.png');
  });

  it('handles filenames without an extension', () => {
    expect(buildDownloadFilename('clipboard-image')).toBe('clipboard-image-ondoa.png');
  });

  it('sanitizes whitespace, paths, and unsafe filename characters', () => {
    expect(buildDownloadFilename('folder/sub\\my "cool" photo?.png')).toBe(
      'my-cool-photo-ondoa.png',
    );
    expect(buildDownloadFilename('  hello   world  .jpg ')).toBe('hello-world-ondoa.png');
  });

  it('falls back to image-ondoa.png when the stem is empty or only punctuation', () => {
    expect(buildDownloadFilename('')).toBe('image-ondoa.png');
    expect(buildDownloadFilename('...png')).toBe('image-ondoa.png');
    expect(buildDownloadFilename('***?.jpg')).toBe('image-ondoa.png');
  });
});

describe('buildUniqueDownloadNames', () => {
  it('deduplicates colliding output filenames case-insensitively', () => {
    const names = buildUniqueDownloadNames([
      'avatar.jpg',
      'avatar.png',
      'AVATAR.WEBP',
      'hero.jpg',
    ]);

    expect(names).toEqual([
      'avatar-ondoa.png',
      'avatar-ondoa-2.png',
      'AVATAR-ondoa-3.png',
      'hero-ondoa.png',
    ]);
  });
});

describe('buildZipFilename', () => {
  it('formats a timestamped ZIP archive filename', () => {
    const sampleDate = new Date(2026, 11, 8, 9, 5, 3);
    expect(buildZipFilename(sampleDate)).toBe('ondoa-results-20261208-090503.zip');
  });
});
