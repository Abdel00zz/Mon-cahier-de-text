import { dequal } from 'dequal';
import type { Indices, LessonsData } from '../../types';
import { buildLessonRows, indicesKey, type LessonRow } from './lessonRows';

/*
 * Une synchronisation peut remplacer le cahier pendant qu'une fenêtre modifie une ligne.
 * Les coordonnées ne suffisent plus : un chapitre ajouté au-dessus décale tout le plan.
 * On retrouve donc la ligne par ce qu'elle porte, jamais en devinant : dans le doute,
 * `null`, et la fenêtre garde le texte à l'écran au lieu de l'écrire au mauvais endroit.
 */

const OWN_FIELDS = ['title', 'name', 'type', 'number', 'page', 'description', 'content', 'date', 'remark'] as const;

/** Contenu propre de la ligne : ses enfants peuvent avoir changé sans qu'elle soit une autre ligne. */
const signature = (row: LessonRow): string => {
  const node = row.data as unknown as Record<string, unknown>;
  return JSON.stringify([row.elementType, ...OWN_FIELDS.map(field => node[field] ?? '')]);
};
const idOf = (row: LessonRow): string | undefined => (row.data as { _tempId?: string })._tempId;

function relocate(target: LessonRow, before: readonly LessonRow[], after: readonly LessonRow[]): Indices | null {
  const own = signature(target);
  // 1. Rien n'a bougé pour elle.
  const samePlace = after.find(row => row.key === target.key);
  if (samePlace && signature(samePlace) === own) return samePlace.indices;
  // 2. Même identifiant : la ligne a pu être déplacée ou modifiée ailleurs.
  const id = idOf(target);
  const sameId = id ? after.filter(row => idOf(row) === id) : [];
  if (sameId.length === 1) return sameId[0].indices;
  // 3. Même contenu. Des lignes identiques gardent leur rang si aucune n'est apparue ni partie.
  const twinsBefore = before.filter(row => signature(row) === own);
  const twinsAfter = after.filter(row => signature(row) === own);
  return twinsBefore.length === twinsAfter.length ? twinsAfter[twinsBefore.indexOf(target)]?.indices ?? null : null;
}

/** Les mêmes lignes dans la version reçue, dans le même ordre ; `null` si l'une d'elles est introuvable. */
export function relocateTargets(before: LessonsData, after: LessonsData, targets: readonly Indices[]): Indices[] | null {
  if (before === after) return [...targets];
  const rowsBefore = buildLessonRows(before);
  const rowsAfter = buildLessonRows(after);
  const found: Indices[] = [];
  for (const indices of targets) {
    const row = rowsBefore.find(candidate => candidate.key === indicesKey(indices));
    const next = row && relocate(row, rowsBefore, rowsAfter);
    if (!next) return null;
    found.push(next);
  }
  return found;
}

/**
 * Réordonner ou supprimer des chapitres se prépare dans une fenêtre. Si le cahier a changé
 * entre-temps, l'ordre et les suppressions sont réappliqués à la version reçue : un chapitre
 * ajouté ailleurs reste à sa place, et un chapitre complété ailleurs n'est pas supprimé.
 */
export function rebaseOutline(opened: LessonsData, arranged: LessonsData, received: LessonsData): LessonsData {
  if (opened === received) return arranged;
  const counterpart = new Map(opened.map((block, index) =>
    [block, received[relocateTargets(opened, received, [{ chapterIndex: index }])?.[0].chapterIndex ?? -1]] as const));
  const removed = new Set(opened.filter(block => !arranged.includes(block) && dequal(block, counterpart.get(block))).map(block => counterpart.get(block)));
  const next = arranged.map(block => counterpart.get(block)).filter(block => block !== undefined);
  received.forEach((block, index) => {
    if (removed.has(block) || next.includes(block)) return;
    const previous = received.slice(0, index).reverse().find(item => next.includes(item));
    next.splice(previous ? next.indexOf(previous) + 1 : 0, 0, block);
  });
  return next;
}
