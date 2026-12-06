export const KEEP_TONES = [
  'sand',
  'coral',
  'lime',
  'mint',
  'sky',
  'indigo',
  'lavender',
  'rose',
] as const;

export type KeepTone = (typeof KEEP_TONES)[number];

export function keepToneForClass(id: string): KeepTone {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  }
  return KEEP_TONES[hash % KEEP_TONES.length];
}
