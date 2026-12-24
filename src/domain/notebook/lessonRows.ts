import type { ElementType, Indices, LessonsData, LessonItem, Section, SubSection, SubSubSection, TopLevelItem } from '../../types';
import { FREE_TYPE } from './freeLineType.js';

type LessonNode = TopLevelItem | Section | SubSection | SubSubSection | LessonItem;
export interface LessonRow {
  data: LessonNode;
  indices: Indices;
  elementType: ElementType;
  key: string;
  /** Original preorder position: filtering must not join unrelated sessions. */
  position: number;
  ancestorKeys: string[];
}

export const indicesKey = (idx: Indices): string =>
  `${idx.chapterIndex}|${idx.sectionIndex ?? ''}|${idx.subsectionIndex ?? ''}|${idx.subsubsectionIndex ?? ''}|${idx.itemIndex ?? ''}`;

/** Point d'insertion après la sélection dans l'ordre source, jamais l'ordre
 * des clics ou celui d'une recherche. Réutilise la projection mémoïsée du
 * cahier ; une sélection périmée ne doit pas viser une autre ligne par défaut. */
export function resolveAddAfterTarget(rows: readonly LessonRow[], selectedKeys: ReadonlySet<string>): Indices | null {
  if (selectedKeys.size === 0) return null;
  let matched = 0;
  let target: Indices | null = null;
  for (const row of rows) {
    if (!selectedKeys.has(row.key)) continue;
    matched += 1;
    target = row.indices;
    if (matched === selectedKeys.size) return target;
  }
  return null;
}

const blockTypes = new Set<string>(['chapter', 'evaluation_diagnostic', 'devoir_maison', 'controle_continu', 'controle_court', 'controle_global', 'oral', 'correction_devoir_maison', 'correction_controle_continu', 'examen_blanc', 'olympiade', 'concours', 'colle']);

/*
 * Le plan est relu par une vingtaine de consommateurs (numérotation, ordre
 * chronologique, réconciliation, impression, recherche…). Les cahiers sont
 * immuables — Immer remplace le tableau à chaque écriture — donc l'identité du
 * tableau est une clé de cache fiable : la projection est calculée une fois par
 * version du cahier au lieu d'une fois par lecteur. Cache faible : le tableau
 * et ses lignes partent ensemble au ramasse-miettes.
 */
const rowsCache = new WeakMap<LessonsData, LessonRow[]>();

/** Shared screen/print traversal. Coordinates always address the source tree. */
export function buildLessonRows(data: LessonsData): LessonRow[] {
  const cached = rowsCache.get(data);
  if (cached) return cached;
  const rows = buildRows(data);
  rowsCache.set(data, rows);
  return rows;
}

function buildRows(data: LessonsData): LessonRow[] {
  const rows: LessonRow[] = [];
  const visit = (node: LessonNode, indices: Indices, elementType: ElementType, ancestorKeys: string[]) => {
    const key = indicesKey(indices);
    rows.push({ data: node, indices, elementType, key, position: rows.length, ancestorKeys });
    const ancestors = [...ancestorKeys, key];
    if ('items' in node) node.items?.forEach((item, itemIndex) =>
      visit(item, { ...indices, itemIndex }, blockTypes.has(item.type) ? item.type as ElementType : 'item', ancestors));
    if ('sections' in node) node.sections?.forEach((section, sectionIndex) =>
      visit(section, { ...indices, sectionIndex }, 'section', ancestors));
    if ('subsections' in node) node.subsections?.forEach((section, subsectionIndex) =>
      visit(section, { ...indices, subsectionIndex }, 'subsection', ancestors));
    if ('subsubsections' in node) node.subsubsections?.forEach((section, subsubsectionIndex) =>
      visit(section, { ...indices, subsubsectionIndex }, 'subsubsection', ancestors));
  };
  // Une ligne libre vit hors du plan : on la projette comme une ligne de
  // contenu, jamais comme un chapitre ou une section du cours. Le type du nœud
  // reste la source de vérité ; la position dans l'arbre ne décide de rien.
  const elementTypeOf = (node: TopLevelItem): ElementType => (node as { type?: unknown }).type === FREE_TYPE
    ? 'item'
    : (node.type as ElementType);
  data.forEach((node, chapterIndex) => visit(node, { chapterIndex }, elementTypeOf(node), []));
  return rows;
}

const searchFields = ['title', 'description', 'remark', 'number', 'page', 'name', 'content', 'date'] as const;

export function filterLessonRows(rows: LessonRow[], searchQuery: string): LessonRow[] {
  const query = searchQuery.trim().toLocaleLowerCase();
  if (!query) return rows;
  const visible = new Set<string>();
  for (const row of rows) {
    const record = row.data as unknown as Record<string, unknown>;
    if (searchFields.some(field => {
      const value = record[field];
      return (typeof value === 'string' || typeof value === 'number') && String(value).toLocaleLowerCase().includes(query);
    })) {
      visible.add(row.key);
      row.ancestorKeys.forEach(key => visible.add(key));
    }
  }
  return rows.filter(row => visible.has(row.key));
}
