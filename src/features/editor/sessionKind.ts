import { TOP_LEVEL_CONTENT_META } from '@/constants/top-level-types';

/** Nature d'une séance, lue dans la frise de la colonne Date. */
export type SessionKind = 'course' | 'assessment' | 'contest' | 'correction';

const CONTESTS = new Set(['concours', 'olympiade']);

/**
 * Nature d'une séance d'après les types de ses lignes. La correction l'emporte
 * (elle se tient souvent le jour d'un cours), puis le concours, puis toute
 * autre épreuve ; un chapitre ou un élément de leçon reste un cours.
 */
export function sessionKind(types: readonly string[]): SessionKind {
  if (types.some(type => type.startsWith('correction_'))) return 'correction';
  if (types.some(type => CONTESTS.has(type))) return 'contest';
  if (types.some(type => type !== 'chapter' && type in TOP_LEVEL_CONTENT_META)) return 'assessment';
  return 'course';
}

/** Teinte de la palette partagée `.evaluation-tone[data-tone]` ; un cours garde le primaire. */
export const SESSION_KIND_TONE: Record<SessionKind, string | undefined> = {
  course: undefined,
  assessment: 'blue',
  contest: 'amber',
  correction: 'slate',
};
