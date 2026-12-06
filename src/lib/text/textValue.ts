const DISPLAY_TEXT_KEYS = ['title', 'text', 'label', 'name', 'value', 'content'] as const;

export function toDisplayText(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return '';
  if (depth >= 4) return '';

  if (Array.isArray(value)) {
    return value
      .map(entry => toDisplayText(entry, depth + 1).trim())
      .filter(Boolean)
      .join(' ');
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of DISPLAY_TEXT_KEYS) {
      if (key in record) {
        const extracted = toDisplayText(record[key], depth + 1);
        if (extracted) return extracted;
      }
    }
  }

  return '';
}
