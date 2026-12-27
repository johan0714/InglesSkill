/**
 * Normalizes curly apostrophes and collapses whitespace for reliable comparison.
 */
export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function normalizeApostrophes(value: string): string {
  return value.replace(/[\u2018\u2019\u201B\u2032]/g, "'");
}

export function normalizeTextKey(value: string): string {
  return normalizeWhitespace(normalizeApostrophes(value)).toLowerCase();
}

export function buildDifficultDedupeKey(palabra: string, oracionOriginal: string): string {
  return `${normalizeTextKey(palabra)}::${normalizeTextKey(oracionOriginal)}`;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
