import { range } from 'es-toolkit';
import type { Indices, LessonsData } from '../../types';
import { resolveContainer } from './contentReorderContainers';

/**
 * Déplacement d'un TITRE de plan avec tout son contenu vers un autre parent.
 *
 * La permutation entre frères (même chapitre) est gérée par `planContentDrop`.
 * Ici, glisser le titre suffit à emporter le bloc complet ailleurs :
 *  - une section (paragraphe principal) rejoint un autre chapitre ;
 *  - une sous-section rejoint une autre section, une sous-sous-section une
 *    autre sous-section ;
 *  - un chapitre entier se pose dans un autre chapitre et devient l'une de ses
 *    sections, uniquement si la conversion ne perd rien (profondeur, texte).
 *
 * Repères de dépôt, dans l'ordre de lecture du tableau :
 *  - avant/après un titre de même niveau : à cette place, dans son parent ;
 *  - juste sous le titre du parent visé (« après ») : premier enfant ;
 *  - au-dessus du titre de parent suivant (« avant ») : dernier enfant du
 *    parent précédent de même niveau.
 */

export type StructureList = 'sections' | 'subsections' | 'subsubsections';

export interface StructureTransferPlan {
  source: { anchor: Indices; parent: unknown; start: number; count: number };
  container: Indices;
  list: StructureList;
  index: number;
  /** Chapitre converti en section avant insertion. */
  demoteChapter?: boolean;
  selection: Indices[];
}

type Level = 'chapter' | 'section' | 'subsection' | 'subsubsection';
type Node = Record<string, unknown> & { items?: unknown[]; sections?: Node[]; subsections?: Node[]; subsubsections?: Node[] };

const levelOf = (indices: Indices): Level | null => {
  if (indices.itemIndex !== undefined) return null;
  if (indices.subsubsectionIndex !== undefined) return 'subsubsection';
  if (indices.subsectionIndex !== undefined) return 'subsection';
  if (indices.sectionIndex !== undefined) return 'section';
  return 'chapter';
};

const LIST_OF: Record<Exclude<Level, 'chapter'>, StructureList> = { section: 'sections', subsection: 'subsections', subsubsection: 'subsubsections' };
const PARENT_LEVEL: Record<Exclude<Level, 'chapter'>, Level> = { section: 'chapter', subsection: 'section', subsubsection: 'subsection' };
const FIELD_OF: Record<Level, keyof Indices> = { chapter: 'chapterIndex', section: 'sectionIndex', subsection: 'subsectionIndex', subsubsection: 'subsubsectionIndex' };

const parentPath = (indices: Indices, level: Exclude<Level, 'chapter'>): Indices => {
  const copy: Indices = { ...indices };
  delete copy[FIELD_OF[level]];
  return copy;
};

const isChapterNode = (data: LessonsData, chapterIndex: number) => data[chapterIndex]?.type === 'chapter';

/** Champs d'un chapitre qu'une section sait porter ; tout autre contenu bloque la conversion. */
const DEMOTABLE_CHAPTER_KEYS = new Set(['type', 'title', 'items', 'sections', 'date', 'remark', '_tempId', 'id', 'number', 'separatorAfter']);

/** Conversion chapitre → section, ou `null` si elle perdrait de l'information. */
export function demoteChapter(chapter: Node): Node | null {
  for (const [key, value] of Object.entries(chapter)) {
    if (DEMOTABLE_CHAPTER_KEYS.has(key)) continue;
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    return null;
  }
  const sections = chapter.sections ?? [];
  // Les sous-sections deviendraient des sous-sous-sections : leurs propres
  // subdivisions n'auraient plus de niveau pour les accueillir.
  if (sections.some(section => (section.subsections ?? []).some(sub => (sub.subsubsections ?? []).length > 0))) return null;
  const pick = (node: Node) => Object.fromEntries(['items', 'date', 'remark', '_tempId'].filter(key => node[key] !== undefined).map(key => [key, node[key]]));
  return {
    name: String(chapter.title ?? ''),
    ...pick(chapter),
    ...(sections.length > 0 ? {
      subsections: sections.map(section => ({
        name: section.name,
        ...pick(section),
        ...((section.subsections ?? []).length > 0 ? {
          subsubsections: section.subsections!.map(sub => ({ name: sub.name, ...pick(sub) })),
        } : {}),
      })),
    } : {}),
  };
}

/** Parent précédent de même niveau que `path` dans l'ordre de lecture (pour un dépôt « avant » un titre). */
function previousHolder(data: LessonsData, path: Indices, level: Level): Indices | null {
  if (level === 'chapter') {
    for (let index = path.chapterIndex - 1; index >= 0; index -= 1) if (isChapterNode(data, index)) return { chapterIndex: index };
    return null;
  }
  const field = FIELD_OF[level];
  const position = Number(path[field]);
  if (position > 0) return { ...path, [field]: position - 1 };
  const up = previousHolder(data, parentPath(path, level), PARENT_LEVEL[level]);
  if (!up) return null;
  const holder = resolveContainer(data, up) as Node | null;
  const list = holder?.[LIST_OF[level]] as Node[] | undefined;
  return list && list.length > 0 ? { ...up, [field]: list.length - 1 } : null;
}

export function planStructureDrop(
  data: LessonsData,
  source: { anchor: Indices; parent: readonly unknown[]; start: number; count: number },
  target: { anchor: Indices; parent: readonly unknown[]; start: number; count: number },
  side: 'before' | 'after',
): StructureTransferPlan | null {
  const sourceLevel = levelOf(source.anchor);
  const targetLevel = levelOf(target.anchor);
  if (!sourceLevel || !targetLevel || target.count !== 1) return null;
  if (sourceLevel === 'chapter' && !isChapterNode(data, source.anchor.chapterIndex)) return null;
  if (targetLevel === 'chapter' && !isChapterNode(data, target.anchor.chapterIndex)) return null;

  // Un chapitre se pose comme section ; les autres titres gardent leur niveau.
  const demote = sourceLevel === 'chapter';
  // Chapitre contre chapitre : simple réordonnancement, jamais une conversion.
  if (demote && (source.count !== 1 || targetLevel !== 'section')) return null;
  const movedLevel: Exclude<Level, 'chapter'> = demote ? 'section' : sourceLevel as Exclude<Level, 'chapter'>;
  const holderLevel = PARENT_LEVEL[movedLevel];

  let container: Indices | null = null;
  let index = 0;
  if (targetLevel === movedLevel) {
    // Avant/après un titre de même niveau, dans un autre parent.
    container = parentPath(target.anchor, movedLevel);
    index = Number(target.anchor[FIELD_OF[movedLevel]]) + (side === 'after' ? 1 : 0);
  } else if (targetLevel === holderLevel) {
    if (side === 'after') {
      // Juste sous le titre du parent visé : premier enfant.
      container = target.anchor;
      index = 0;
    } else {
      // Au-dessus du titre suivant : fin du parent précédent de même niveau.
      container = previousHolder(data, target.anchor, holderLevel);
      const holder = container ? resolveContainer(data, container) as Node | null : null;
      index = (holder?.[LIST_OF[movedLevel]] as unknown[] | undefined)?.length ?? 0;
    }
  }
  if (!container) return null;
  if (holderLevel === 'chapter' && !isChapterNode(data, container.chapterIndex)) return null;

  // Jamais dans son propre bloc (un titre ne peut pas devenir son descendant).
  const sourceRoot = source.anchor;
  const inside = (path: Indices) => (Object.keys(FIELD_OF) as Level[])
    .filter(level => sourceRoot[FIELD_OF[level]] !== undefined)
    .every(level => path[FIELD_OF[level]] === sourceRoot[FIELD_OF[level]]);
  if (inside(container)) return null;

  const holder = resolveContainer(data, container) as Node | null;
  if (!holder) return null;
  const list = LIST_OF[movedLevel];
  const destination = (holder[list] as unknown[] | undefined) ?? [];
  // Même liste : c'est une simple permutation, déjà traitée ailleurs.
  if (destination === source.parent) return null;
  if (demote && !demoteChapter(data[source.anchor.chapterIndex] as unknown as Node)) return null;
  index = Math.min(index, destination.length);

  // Coordonnées finales : retirer un chapitre décale les chapitres suivants.
  const shifted = demote && container.chapterIndex > source.anchor.chapterIndex
    ? { ...container, chapterIndex: container.chapterIndex - 1 }
    : container;
  return {
    source,
    container,
    list,
    index,
    ...(demote ? { demoteChapter: true } : {}),
    selection: range(source.count).map(offset => ({ ...shifted, [FIELD_OF[movedLevel]]: index + offset })),
  };
}
