export const ACCEPTED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/gif',
] as const;

export const ACCEPTED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.bmp',
  '.gif',
] as const;

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export interface BatchValidationResult {
  accepted: File[];
  errors: string[];
}

function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0) {
    return '';
  }
  return filename.slice(lastDot).toLowerCase();
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isSupportedImageType(file: File): boolean {
  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime !== '') {
    if (normalizedMime.startsWith('image/')) {
      return true;
    }
    return (ACCEPTED_MIME_TYPES as readonly string[]).includes(normalizedMime);
  }
  const ext = getFileExtension(file.name);
  if (ext === '') {
    return true;
  }
  return (ACCEPTED_EXTENSIONS as readonly string[]).includes(ext);
}

/**
 * Validates an incoming image without imposing any file size or dimension limits.
 * Only zero-byte empty files and obvious non-image files are flagged upfront;
 * any browser-decodable image (including JPG, PNG, WebP, AVIF, BMP, GIF) is accepted.
 */
export function validateSingleFile(file: File): ValidationResult {
  const displayName = file.name || 'Unnamed file';

  if (file.size <= 0) {
    return {
      valid: false,
      reason: `"${displayName}" is empty (0 B) and cannot be decoded.`,
    };
  }

  if (!isSupportedImageType(file)) {
    return {
      valid: false,
      reason: `"${displayName}" (${file.type}) is not an image file. Supported formats include JPG, PNG, WebP, AVIF, BMP, and GIF.`,
    };
  }

  return { valid: true };
}

export function validateBackgroundImageFile(file: File): ValidationResult {
  return validateSingleFile(file);
}

export function validateBatchFiles(
  incoming: readonly File[],
  _existingCount: number = 0,
): BatchValidationResult {
  const accepted: File[] = [];
  const errors: string[] = [];

  for (const file of incoming) {
    const check = validateSingleFile(file);
    if (!check.valid) {
      errors.push(check.reason);
      continue;
    }
    accepted.push(file);
  }

  return { accepted, errors };
}
