/**
 * Fusion à trois voies des données d'un même compte modifiées sur plusieurs
 * machines : la version de cet appareil, celle du cloud et leur ancêtre
 * commun (la dernière version synchronisée par cet appareil).
 *
 * Principe (celui de git) : une modification faite d'un seul côté depuis
 * l'ancêtre est toujours reprise ; seule une même donnée changée des deux
 * côtés, différemment, demande un arbitrage. Les cahiers sont comparés ligne
 * à ligne par l'algorithme diff3 (Khanna, Kunal et Pierce, « A Formal
 * Investigation of Diff3 », FSTTCS 2007), puis champ par champ.
 */
import { diff3Merge } from 'node-diff3';
import type { LessonsData } from '../../types';

/** Côté retenu quand une même donnée a été changée des deux côtés. */
export type MergePreference = 'local' | 'remote';

export interface MergeOutcome<T> {
  merged: T;
  /** Données changées des deux côtés : la version de `prefer` a été retenue. */
  conflicts: number;
}

/* ── Sérialisation stable ─────────────────────────────────────────────── */

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** JSON à clés triées : deux contenus égaux donnent toujours la même chaîne. */
export const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(item => stableJson(item ?? null)).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).filter(key => value[key] !== undefined).sort()
      .map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};

const sameValue = (a: unknown, b: unknown): boolean => stableJson(a) === stableJson(b);

/** Fusion d'une valeur : objets fusionnés clé par clé, le reste d'un bloc. */
const mergeValue = (
  base: unknown, local: unknown, remote: unknown, prefer: MergePreference, depth: number,
): { value: unknown; conflicts: number } => {
  if (sameValue(local, base)) return { value: remote, conflicts: 0 };
  if (sameValue(remote, base) || sameValue(local, remote)) return { value: local, conflicts: 0 };
  if (depth > 0 && isPlainObject(local) && isPlainObject(remote) && (base === undefined || isPlainObject(base))) {
    const merged = mergeRecords(base ?? {}, local, remote, prefer, depth - 1);
    return { value: merged.merged, conflicts: merged.conflicts };
  }
  return { value: prefer === 'local' ? local : remote, conflicts: 1 };
};

/**
 * Fusion d'enregistrements (réglages du professeur) : chaque clé suit sa propre
 * histoire, sur `depth` niveaux (ex. dates de devoirs → classe → devoir).
 * Une clé supprimée d'un côté et inchangée de l'autre reste supprimée.
 */
export function mergeRecords<T extends Record<string, unknown>>(
  base: Record<string, unknown>, local: T, remote: Record<string, unknown>, prefer: MergePreference, depth = 2,
): MergeOutcome<T> {
  const merged: Record<string, unknown> = {};
  let conflicts = 0;
  for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
    const result = mergeValue(base[key], local[key], remote[key], prefer, depth);
    conflicts += result.conflicts;
    if (result.value !== undefined) merged[key] = result.value;
  }
  return { merged: merged as T, conflicts };
}

/* ── Cahier ↔ suite de lignes ─────────────────────────────────────────── */

type Level = 0 | 1 | 2 | 3;
/** Tableau des enfants de chaque niveau (le niveau 3 ne porte que des éléments). */
const CHILDREN: readonly string[] = ['sections', 'subsections', 'subsubsections'];

/**
 * Une ligne = un nœud du plan sans ses enfants :
 * - `c` : niveau d'un conteneur (0 chapitre ou élément de tête, 1 section,
 *   2 sous-section, 3 sous-sous-section), `s` : tableaux présents (i, c) ;
 * - `i` : niveau du conteneur d'un élément (activité, exercice…).
 */
interface Line {
  c?: Level;
  i?: Level;
  s?: string;
  f: Record<string, unknown>;
}

type Node = Record<string, unknown>;

/** Aplatit le plan en ordre de lecture : éléments d'un conteneur, puis ses enfants. */
export function notebookLines(data: LessonsData): string[] {
  const lines: string[] = [];
  const visit = (node: Node, level: Level) => {
    const childKey = level < 3 ? CHILDREN[level] : undefined;
    const { items, ...rest } = node;
    const children = childKey ? rest[childKey] : undefined;
    if (childKey) delete rest[childKey];
    const shape = `${Array.isArray(items) ? 'i' : ''}${Array.isArray(children) ? 'c' : ''}`;
    lines.push(stableJson({ c: level, s: shape, f: rest } satisfies Line));
    for (const item of Array.isArray(items) ? items : []) lines.push(stableJson({ i: level, f: item as Node } satisfies Line));
    for (const child of Array.isArray(children) ? children : []) visit(child as Node, (level + 1) as Level);
  };
  for (const top of data) visit(top as unknown as Node, 0);
  return lines;
}

/**
 * Reconstruit le plan. Après une fusion, un nœud peut avoir perdu son parent
 * (chapitre supprimé d'un côté, section ajoutée dedans de l'autre) : il est
 * rattaché au conteneur ouvert le plus proche, jamais abandonné.
 */
export function notebookFromLines(lines: readonly string[]): LessonsData {
  const result: Node[] = [];
  const open: Array<Node | undefined> = [];
  const ensure = (level: number): Node => {
    const existing = open[level];
    if (existing) return existing;
    const node: Node = level === 0 ? { type: 'chapter', title: '' } : { name: '' };
    attach(node, level);
    return node;
  };
  const attach = (node: Node, level: number) => {
    if (level === 0) result.push(node);
    else {
      const parent = ensure(level - 1);
      const key = CHILDREN[level - 1];
      ((parent[key] as Node[] | undefined) ?? (parent[key] = [] as Node[]) as Node[]).push(node);
    }
    open.length = level;
    open[level] = node;
  };
  for (const raw of lines) {
    const line = JSON.parse(raw) as Line;
    if (line.c !== undefined) {
      const node: Node = { ...line.f };
      if (line.s?.includes('i')) node.items = [];
      if (line.s?.includes('c') && line.c < 3) node[CHILDREN[line.c]] = [];
      attach(node, line.c);
    } else {
      let level = line.i ?? 0;
      while (level > 0 && !open[level]) level -= 1;
      const parent = ensure(level);
      ((parent.items as Node[] | undefined) ?? (parent.items = [] as Node[]) as Node[]).push({ ...line.f });
    }
  }
  return result as unknown as LessonsData;
}

/* ── Fusion d'un cahier ───────────────────────────────────────────────── */

const kindOf = (line: Line): string => (line.c !== undefined ? `c${line.c}` : `i${line.i ?? 0}`);

/** Même ligne modifiée des deux côtés : fusion champ par champ. */
const mergeLine = (base: string, local: string, remote: string, prefer: MergePreference): { line: string; conflicts: number } => {
  const o = JSON.parse(base) as Line;
  const a = JSON.parse(local) as Line;
  const b = JSON.parse(remote) as Line;
  const fields = mergeRecords(o.f, a.f, b.f, prefer, 0);
  const shape = mergeValue(o.s, a.s, b.s, prefer, 0);
  const line: Line = a.c !== undefined ? { c: a.c, s: shape.value as string | undefined, f: fields.merged } : { i: a.i, f: fields.merged };
  return { line: stableJson(line), conflicts: fields.conflicts + shape.conflicts };
};

/**
 * Découpe un ajout en unités : un élément rattaché au conteneur ouvert, ou un
 * conteneur avec tout ce qu'il contient. Un conteneur de niveau j remplace le
 * conteneur ouvert de niveau j : ce qui vient après lui à ce niveau lui
 * appartient. Pour réunir deux ajouts faits au même endroit sans changer le
 * parent de personne, on place d'abord les éléments, puis les conteneurs du
 * plus profond au moins profond (ordre déjà respecté à l'intérieur d'un ajout).
 */
const insertionUnits = (lines: readonly string[]): Array<{ depth: number; lines: string[] }> => {
  const units: Array<{ depth: number; lines: string[] }> = [];
  for (const raw of lines) {
    const line = JSON.parse(raw) as Line;
    const current = units[units.length - 1];
    const level = line.c ?? line.i ?? 0;
    if (current && current.depth !== Infinity && (line.c !== undefined ? level > current.depth : level >= current.depth)) current.lines.push(raw);
    else units.push({ depth: line.c !== undefined ? level : Infinity, lines: [raw] });
  }
  return units;
};

const unionInsertions = (a: readonly string[], b: readonly string[]): string[] => {
  const ownUnits = insertionUnits(a);
  const seen = new Set(ownUnits.map(unit => unit.lines.join('\n')));
  return [...ownUnits, ...insertionUnits(b).filter(unit => !seen.has(unit.lines.join('\n')))]
    .sort((x, y) => (x.depth === y.depth ? 0 : x.depth > y.depth ? -1 : 1))
    .flatMap(unit => unit.lines);
};

/** Zone modifiée des deux côtés depuis l'ancêtre. */
const resolveRegion = (
  a: readonly string[], o: readonly string[], b: readonly string[], prefer: MergePreference,
): { lines: string[]; conflicts: number } => {
  // Deux ajouts au même endroit : les deux sont gardés, sans doublon.
  if (o.length === 0) return { lines: unionInsertions(a, b), conflicts: 0 };
  // Mêmes nœuds modifiés de part et d'autre : fusion ligne à ligne, champ par champ.
  if (a.length === o.length && b.length === o.length) {
    const kinds = (lines: readonly string[]) => lines.map(line => kindOf(JSON.parse(line) as Line)).join();
    if (kinds(a) === kinds(o) && kinds(b) === kinds(o)) {
      let conflicts = 0;
      const lines = o.map((line, index) => {
        const merged = mergeLine(line, a[index], b[index], prefer);
        conflicts += merged.conflicts;
        return merged.line;
      });
      return { lines, conflicts };
    }
  }
  // Suppression d'un côté, ajout dans le même passage de l'autre : l'ajout
  // l'emporte (sémantique « add-wins ») et le passage est conservé.
  const [kept, other] = prefer === 'local' ? [a, b] : [b, a];
  const original = new Set(o);
  const adds = (lines: readonly string[]) => lines.some(line => !original.has(line));
  if (!adds(kept) && adds(other)) return { lines: [...other], conflicts: 1 };
  // Restructuration concurrente du même passage : une version est retenue,
  // l'autre est conservée en copie de récupération par l'appelant.
  return { lines: [...kept], conflicts: 1 };
};

/**
 * Fusionne deux versions d'un cahier issues du même ancêtre. Sans
 * modification d'un côté, l'autre version est rendue telle quelle.
 */
export function mergeNotebooks(
  base: LessonsData, local: LessonsData, remote: LessonsData, prefer: MergePreference,
): MergeOutcome<LessonsData> {
  const o = notebookLines(base);
  const a = notebookLines(local);
  const b = notebookLines(remote);
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((line, index) => line === y[index]);
  if (same(a, o) || same(a, b)) return { merged: remote, conflicts: 0 };
  if (same(b, o)) return { merged: local, conflicts: 0 };
  const lines: string[] = [];
  let conflicts = 0;
  for (const region of diff3Merge(a, o, b, { excludeFalseConflicts: true })) {
    if (region.ok) lines.push(...region.ok);
    else {
      const resolved = resolveRegion(region.conflict.a, region.conflict.o, region.conflict.b, prefer);
      lines.push(...resolved.lines);
      conflicts += resolved.conflicts;
    }
  }
  return { merged: notebookFromLines(lines), conflicts };
}
