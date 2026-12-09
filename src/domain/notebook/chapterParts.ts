import type { LessonsData } from '../../types/index.js';

/**
 * Chapitre repris : un professeur commence le chapitre X, passe au chapitre Y
 * avant d'avoir fini X, puis revient à X. Le cahier garde l'ordre réel des
 * séances — X (début), Y, X (suite) — et la suite reste LE MÊME chapitre :
 * même numéro, paragraphes qui continuent (A, B puis C, D…), compteurs de
 * contenus qui poursuivent (Exercice 3 après Exercice 2).
 *
 * Une suite est un chapitre marqué `continues: true` ; elle se rattache au
 * dernier chapitre précédent de même titre. Sans tel chapitre (première partie
 * supprimée, titre changé à la main), elle redevient un chapitre ordinaire :
 * aucune donnée n'est jamais perdue.
 */
export interface ChapterPart {
  /** Index (racine du cahier) de la première partie du chapitre. */
  root: number;
  /** Nombre de paragraphes des parties précédentes : la suite repart après eux. */
  sectionOffset: number;
}

const titleKey = (title: unknown): string =>
  String(title ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

const isChapter = (node: unknown): node is { type: 'chapter'; title?: unknown; continues?: unknown; sections?: unknown[] } =>
  typeof node === 'object' && node !== null && (node as { type?: unknown }).type === 'chapter';

/** Partie de chaque chapitre du cahier, indexée par sa position racine. */
export function chapterParts(lessons: LessonsData): Map<number, ChapterPart> {
  const parts = new Map<number, ChapterPart>();
  const rootByTitle = new Map<string, number>();
  const sectionsSoFar = new Map<number, number>();
  lessons.forEach((node, index) => {
    if (!isChapter(node)) return;
    const key = titleKey(node.title);
    const known = key ? rootByTitle.get(key) : undefined;
    const root = node.continues === true && known !== undefined ? known : index;
    if (root === index && key) rootByTitle.set(key, index);
    const sectionOffset = sectionsSoFar.get(root) ?? 0;
    parts.set(index, { root, sectionOffset });
    sectionsSoFar.set(root, sectionOffset + (Array.isArray(node.sections) ? node.sections.length : 0));
  });
  return parts;
}

export const isContinuedChapter = (part: ChapterPart | undefined, index: number): boolean =>
  part !== undefined && part.root !== index;

/** Lettre de paragraphe dans le chapitre ENTIER (A, B… puis la suite continue). */
export const sectionLetter = (sectionIndex: number, part?: ChapterPart): string =>
  String.fromCharCode(65 + sectionIndex + (part?.sectionOffset ?? 0));

/**
 * Ressoude les parties d'un chapitre devenues voisines (le chapitre intercalé a
 * été déplacé ailleurs ou supprimé). La suite ne se fond que si elle ne porte
 * rien d'autre que ses paragraphes : un contenu propre resterait sinon déplacé
 * derrière ceux de la partie précédente.
 *
 * Retourne les fusions effectuées (index retiré, index d'accueil, décalage de
 * paragraphes) pour que l'appelant recale sa sélection.
 */
export function mergeAdjacentChapterParts(lessons: LessonsData): Array<{ removed: number; into: number; sectionOffset: number }> {
  const merges: Array<{ removed: number; into: number; sectionOffset: number }> = [];
  for (let index = lessons.length - 1; index > 0; index -= 1) {
    const node = lessons[index] as unknown as Record<string, unknown>;
    const previous = lessons[index - 1] as unknown as Record<string, unknown>;
    if (!isChapter(node) || !isChapter(previous) || node.continues !== true) continue;
    if (!titleKey(node.title) || titleKey(node.title) !== titleKey(previous.title)) continue;
    const ownContent = Object.entries(node).some(([key, value]) =>
      !['type', 'title', 'continues', 'sections', '_tempId'].includes(key)
      && value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0));
    if (ownContent) continue;
    if (!Array.isArray(previous.sections)) previous.sections = [];
    const sections = previous.sections as unknown[];
    const sectionOffset = sections.length;
    sections.push(...((node.sections as unknown[] | undefined) ?? []));
    lessons.splice(index, 1);
    merges.push({ removed: index, into: index - 1, sectionOffset });
  }
  return merges;
}

/** Indices des parties du chapitre dont `chapterIndex` fait partie (lui compris). */
export function partsOfChapter(lessons: LessonsData, chapterIndex: number): number[] {
  const parts = chapterParts(lessons);
  const root = parts.get(chapterIndex)?.root;
  if (root === undefined) return [];
  return [...parts].filter(([, part]) => part.root === root).map(([index]) => index);
}
