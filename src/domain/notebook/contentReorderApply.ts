import { isDraft, original, produce, type Draft } from 'immer';
import type { Indices, LessonsData } from '../../types';
import { findItem } from './dataUtils';
import type { ContentMovePlan, ContentRelocationPlan, ContentTransferPlan } from './contentReorderModel';
import type { ChapterSplitPlan, StructureTransferPlan } from './contentReorderStructure';
import { resolveContainer } from './contentReorderContainers';
import { mergeAdjacentChapterParts } from './chapterParts';

type DropPlan = ContentMovePlan | ContentTransferPlan | StructureTransferPlan | ChapterSplitPlan;

const applyPlan = (draft: Draft<LessonsData>, plan: DropPlan): boolean =>
  'chapterSplit' in plan ? applyChapterSplit(draft, plan)
    : 'list' in plan ? applyStructureTransfer(draft, plan)
      : 'source' in plan ? applyContentTransfer(draft, plan) : applyContentMove(draft, plan);

/** Both kinds of drop use one atomic undoable editor mutation. Après tout
 *  déplacement, les parties d'un chapitre redevenues voisines (le chapitre
 *  intercalé est parti) se ressoudent dans la même transaction. */
export function applyContentDrop(draft: Draft<LessonsData>, plan: DropPlan): boolean {
  const applied = applyPlan(draft, plan);
  if (applied) mergeAdjacentChapterParts(draft as LessonsData);
  return applied;
}

/**
 * Sélection finale d'un dépôt, recalée si des parties de chapitre se sont
 * ressoudées. Fonction pure (le plan n'est jamais modifié : la mutation peut
 * être rejouée par React) ; la simulation n'a lieu que si un chapitre repris
 * est en jeu.
 */
export function selectionAfterDrop(data: LessonsData, plan: DropPlan): Indices[] {
  if (!('chapterSplit' in plan) && !data.some(node => node?.continues === true)) return plan.selection;
  let merges: ReturnType<typeof mergeAdjacentChapterParts> = [];
  produce(data, draft => { if (applyPlan(draft, plan)) merges = mergeAdjacentChapterParts(draft as LessonsData); });
  return plan.selection.map(indices => merges.reduce<Indices>((next, merge) => {
    if (next.chapterIndex === merge.removed) {
      return { ...next, chapterIndex: merge.into, ...(next.sectionIndex !== undefined ? { sectionIndex: next.sectionIndex + merge.sectionOffset } : {}) };
    }
    return next.chapterIndex > merge.removed ? { ...next, chapterIndex: next.chapterIndex - 1 } : next;
  }, indices));
}

/** Chapitre intercalé : retiré de sa place, puis posé dans le chapitre
 *  d'accueil coupé en deux (début, chapitre déposé, suite). */
function applyChapterSplit(draft: Draft<LessonsData>, plan: ChapterSplitPlan): boolean {
  const resolved = isDraft(draft) ? original(draft) : draft;
  if (resolved !== plan.source.parent) return false;
  const host = draft[plan.host] as Draft<LessonsData[number]> | undefined;
  if (!host || host.type !== 'chapter' || plan.source.count !== 1) return false;
  const sections = host.sections ?? [];
  const at = Math.min(plan.at, sections.length);
  const [moved] = draft.splice(plan.source.start, 1);
  if (!moved) return false;
  const hostIndex = plan.host - (plan.source.start < plan.host ? 1 : 0);
  if (at >= sections.length) {
    draft.splice(hostIndex + 1, 0, moved);
  } else if (at === 0 && (host.items ?? []).length === 0) {
    draft.splice(hostIndex, 0, moved);
  } else {
    const tail = sections.splice(at);
    draft.splice(hostIndex + 1, 0, moved, { type: 'chapter', title: host.title, continues: true, sections: tail });
  }
  return true;
}

/** Titre de plan et tout son bloc vers un autre parent, en une transaction.
 *  Le parent d'arrivée est résolu avant le retrait (coordonnées d'origine). */
function applyStructureTransfer(draft: Draft<LessonsData>, plan: StructureTransferPlan): boolean {
  const sourceParent = findItem(draft, plan.source.anchor).parent;
  const resolvedSource = isDraft(sourceParent) ? original(sourceParent) : sourceParent;
  if (!Array.isArray(sourceParent) || resolvedSource !== plan.source.parent) return false;
  const holder = resolveContainer(draft, plan.container) as Record<string, unknown[] | undefined> | null;
  if (!holder) return false;
  const removed = sourceParent.splice(plan.source.start, plan.source.count);
  const restore = () => { sourceParent.splice(plan.source.start, 0, ...removed); return false; };
  if (removed.length !== plan.source.count) return restore();
  try {
    const list = (holder[plan.list] ??= []);
    list.splice(Math.min(plan.index, list.length), 0, ...removed);
    return true;
  } catch {
    return restore();
  }
}

/** Exécute la relocalisation en une seule transaction, avec retour arrière si
 *  la cible a disparu entre-temps (aucune donnée ne doit bouger à moitié).
 *
 *  Le repère de destination est résolu AVANT le retrait : les coordonnées sont
 *  exprimées dans l'arbre d'origine, et c'est le calcul d'insertion qui tient
 *  compte du décalage lorsque les deux listes sont identiques. */
export function applyContentRelocation(draft: Draft<LessonsData>, plan: ContentRelocationPlan): boolean {
  const source = findItem(draft, plan.source.anchor);
  const sourceParent = source.parent;
  const resolvedSource = isDraft(sourceParent) ? original(sourceParent) : sourceParent;
  if (!Array.isArray(sourceParent) || resolvedSource !== plan.source.parent) return false;

  const destination = findItem(draft, plan.neighbour);
  const container = plan.side === 'inside' ? destination.item as { items?: unknown[] } | undefined : undefined;
  const targetParent = plan.side === 'inside' ? null : destination.parent;
  if (plan.side === 'inside') {
    if (!container || typeof container !== 'object') return false;
  } else if (!Array.isArray(targetParent) || typeof destination.targetIndex !== 'number') {
    return false;
  }

  const rawIndex = plan.side === 'inside'
    ? 0
    : Number(destination.targetIndex) + (plan.side === 'after' ? 1 : 0);
  const index = targetParent === sourceParent && rawIndex > plan.source.start
    ? Math.max(plan.source.start, rawIndex - plan.source.count)
    : rawIndex;

  const removed = sourceParent.splice(plan.source.start, plan.source.count);
  if (removed.length !== plan.source.count) return false;

  const restore = () => { sourceParent.splice(plan.source.start, 0, ...removed); return false; };

  try {
    if (container) {
      const items = (container.items ??= []);
      items.unshift(...removed);
      return true;
    }
    (targetParent as unknown[]).splice(index, 0, ...removed);
    return true;
  } catch {
    return restore();
  }
}

/** 
 * Exécute de manière atomique la permutation dans l'état Immer.
 */
export function applyContentMove(draft: Draft<LessonsData>, plan: ContentMovePlan): boolean {
  const { parent } = findItem(draft, plan.anchor);
  
  // Vérification de sécurité : on s'assure qu'on manipule le bon parent
  const resolvedParent = isDraft(parent) ? original(parent) : parent;
  if (!Array.isArray(parent) || resolvedParent !== plan.parent) return false;
  
  // Transaction atomique : Extraction puis réinsertion
  const movedElements = parent.splice(plan.start, plan.count);
  parent.splice(plan.destination, 0, ...movedElements);
  
  return true;
}

/** Retire le bloc de sa liste et l'insère dans le conteneur d'arrivée (ou à la racine), en une seule transaction.
 *  La cible est résolue AVANT le retrait, et le bloc revient à sa place au moindre incident. */
export function applyContentTransfer(draft: Draft<LessonsData>, plan: ContentTransferPlan): boolean {
  const sourceParent = findItem(draft, plan.source.anchor).parent;
  const resolvedSource = isDraft(sourceParent) ? original(sourceParent) : sourceParent;
  if (!Array.isArray(sourceParent) || resolvedSource !== plan.source.parent) return false;
  const holder = plan.container ? resolveContainer(draft, plan.container) : null;
  if (plan.container && !holder) return false;

  const removed = sourceParent.splice(plan.source.start, plan.source.count);
  const restore = () => { sourceParent.splice(plan.source.start, 0, ...removed); return false; };
  if (removed.length !== plan.source.count) return restore();
  try {
    const list = holder ? (holder.items ??= []) : (draft as unknown[]);
    list.splice(Math.min(plan.index, list.length), 0, ...removed);
    return true;
  } catch {
    return restore();
  }
}
