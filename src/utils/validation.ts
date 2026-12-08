export const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_BATCH_SIZE = 10;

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
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSupportedImageType(file: File): boolean {
  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime !== '') {
    return (ACCEPTED_MIME_TYPES as readonly string[]).includes(normalizedMime);
  }
  const ext = getFileExtension(file.name);
  return (ACCEPTED_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateSingleFile(file: File): ValidationResult {
  const displayName = file.name || 'Unnamed file';

  if (file.size <= 0) {
    return {
      valid: false,
      reason: `"${displayName}" is empty (0 B) and cannot be processed.`,
    };
  }

  if (!isSupportedImageType(file)) {
    return {
      valid: false,
      reason: `"${displayName}" is not a supported format. Please use JPG, PNG, or WebP.`,
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      reason: `"${displayName}" is ${formatFileSize(file.size)}, which exceeds the 15 MB per-file limit.`,
    };
  }

  return { valid: true };
}

export function validateBackgroundImageFile(file: File): ValidationResult {
  return validateSingleFile(file);
}

export function validateBatchFiles(
  incoming: readonly File[],
  existingCount: number,
): BatchValidationResult {
  const accepted: File[] = [];
  const errors: string[] = [];
  const safeExistingCount = Math.max(0, existingCount);
  let overflowCount = 0;

  for (const file of incoming) {
    const check = validateSingleFile(file);
    if (!check.valid) {
      errors.push(check.reason);
      continue;
    }

    if (safeExistingCount + accepted.length >= MAX_BATCH_SIZE) {
      overflowCount += 1;
      continue;
    }

    accepted.push(file);
  }

  if (overflowCount > 0) {
    const noun = overflowCount === 1 ? 'image was' : 'images were';
    errors.push(
      `Batch limit is ${MAX_BATCH_SIZE} images. ${overflowCount} extra ${noun} skipped.`,
    );
  }

  return { accepted, errors };
}
