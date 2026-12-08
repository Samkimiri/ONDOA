function stripControlAndInvalidChars(value: string): string {
  const invalidChars = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
  let out = '';
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code < 32 || invalidChars.has(ch)) {
      continue;
    }
    out += ch;
  }
  return out;
}

function extractStem(filename: string): string {
  const trimmed = filename.trim();
  if (trimmed === '') {
    return '';
  }

  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;

  const lastDot = base.lastIndexOf('.');
  const rawStem = lastDot > 0 ? base.slice(0, lastDot) : base;

  const cleaned = stripControlAndInvalidChars(rawStem)
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  return cleaned;
}

export function buildDownloadFilename(originalName: string): string {
  const stem = extractStem(originalName);
  const safeStem = stem !== '' ? stem : 'image';
  return `${safeStem}-ondoa.png`;
}

export function buildUniqueDownloadNames(originalNames: readonly string[]): string[] {
  const usedNames = new Set<string>();
  const results: string[] = [];

  for (const originalName of originalNames) {
    const baseFilename = buildDownloadFilename(originalName);
    const stem = baseFilename.slice(0, -'-ondoa.png'.length);

    let candidate = baseFilename;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${stem}-ondoa-${suffix}.png`;
      suffix += 1;
    }

    usedNames.add(candidate.toLowerCase());
    results.push(candidate);
  }

  return results;
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

export function buildZipFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = padTwo(date.getMonth() + 1);
  const day = padTwo(date.getDate());
  const hours = padTwo(date.getHours());
  const minutes = padTwo(date.getMinutes());
  const seconds = padTwo(date.getSeconds());

  return `ondoa-results-${year}${month}${day}-${hours}${minutes}${seconds}.zip`;
}
