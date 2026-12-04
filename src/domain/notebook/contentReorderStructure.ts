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
 *  - un chapitre reste TOUJOURS un chapitre : posé entre deux paragraphes d'un
 *    autre chapitre, il le coupe en deux (X début, Y, X suite — voir
 *    `chapterParts`), comme le professeur qui interrompt X pour traiter Y.
 *
 * Repères de dépôt, dans l'ordre de lecture du tableau :
 *  - avant/après un titre de même niveau : à cette place, dans son parent ;
 *  - juste sous le titre du parent visé (« après ») : premier enfant ;
 *  - au-dessus du titre de parent suivant (« avant ») : dernier enfant du
 *    parent précédent de même niveau.
 */

type StructureList = 'sections' | 'subsections' | 'subsubsections';

export interface StructureTransferPlan {
  source: { anchor: Indices; parent: unknown; start: number; count: number };
  container: Indices;
  list: StructureList;
  index: number;
  selection: Indices[];
}

/** Chapitre intercalé dans un autre : `host` est coupé avant son paragraphe `at`. */
export interface ChapterSplitPlan {
  chapterSplit: true;
  source: { anchor: Indices; parent: unknown; start: number; count: number };
  host: number;
  at: number;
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
): StructureTransferPlan | ChapterSplitPlan | null {
  const sourceLevel = levelOf(source.anchor);
  const targetLevel = levelOf(target.anchor);
  if (!sourceLevel || !targetLevel || target.count !== 1) return null;
  if (sourceLevel === 'chapter' && !isChapterNode(data, source.anchor.chapterIndex)) return null;
  if (targetLevel === 'chapter' && !isChapterNode(data, target.anchor.chapterIndex)) return null;

  // Chapitre contre chapitre : simple réordonnancement (traité ailleurs).
  if (sourceLevel === 'chapter') return planChapterSplit(data, source, target, side, targetLevel);
  const movedLevel = sourceLevel as Exclude<Level, 'chapter'>;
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
  index = Math.min(index, destination.length);
  return {
    source,
    container,
    list,
    index,
    selection: range(source.count).map(offset => ({ ...container, [FIELD_OF[movedLevel]]: index + offset })),
  };
}

/**
 * Chapitre déposé avant/après un paragraphe d'un autre chapitre. Le chapitre
 * d'accueil est coupé à cet endroit ; aux bords (avant son premier paragraphe
 * sans contenu propre, après son dernier), le chapitre se range simplement
 * avant ou après lui, sans suite vide.
 */
function planChapterSplit(
  data: LessonsData,
  source: { anchor: Indices; parent: readonly unknown[]; start: number; count: number },
  target: { anchor: Indices },
  side: 'before' | 'after',
  targetLevel: Level,
): ChapterSplitPlan | null {
  if (source.count !== 1 || targetLevel !== 'section') return null;
  const host = target.anchor.chapterIndex;
  if (host === source.anchor.chapterIndex || !isChapterNode(data, host)) return null;
  const sections = (data[host] as unknown as Node).sections ?? [];
  const at = Math.min(Number(target.anchor.sectionIndex) + (side === 'after' ? 1 : 0), sections.length);
  const hostAfterRemoval = host - (source.anchor.chapterIndex < host ? 1 : 0);
  const hasOwnItems = ((data[host] as unknown as Node).items ?? []).length > 0;
  const chapterIndex = at === 0 && !hasOwnItems ? hostAfterRemoval : hostAfterRemoval + 1;
  return { chapterSplit: true, source, host, at, selection: [{ chapterIndex }] };
}
