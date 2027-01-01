import { QUERY_FILLER } from './companionIntent';
import { bareWord, plainQuery } from './queryWords';

/** Distance d'édition bornée : lettre ajoutée, oubliée, changée, ou deux lettres inversées. */
export function typoDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return limit + 1;
    beforeLast = last;
    last = row;
  }
  return last[b.length];
}

/**
 * Rapproche chaque mot inconnu du mot connu le plus voisin. `dictionaries` va du
 * plus au moins probable : à distance égale, un mot que le robot comprend passe
 * avant un titre de cahier. Les nombres ne sont jamais devinés : un groupe
 * n'est pas un autre. `undefined` quand il n'y a rien à corriger.
 */
export function correctQuery(query: string, dictionaries: readonly Iterable<string>[]): string | undefined {
  const known = [...new Set(dictionaries.flatMap(words => [...words]))].filter(word => /^\p{L}{4,}$/u.test(word));
  let corrected = false;
  const text = plainQuery(query).replace(/[\p{L}\p{N}]+/gu, raw => {
    const word = bareWord(raw);
    if (!/^\p{L}{4,}$/u.test(word) || QUERY_FILLER.has(word) || known.includes(word)) return raw;
    // Un mot commencé est achevé : « devo » demande les devoirs.
    const started = known.find(candidate => candidate.startsWith(word));
    const limit = word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0;
    let best = started, distance = started ? 0 : limit + 1;
    for (const candidate of started || !limit ? [] : known) {
      const gap = typoDistance(word, candidate, limit);
      if (gap < distance) { best = candidate; distance = gap; }
    }
    if (!best) return raw;
    corrected = true;
    return best;
  });
  return corrected ? text : undefined;
}
