/* ── Mappings de types de contenu ────────────────────────────────────────── */

// Les maps « pures » (sans React) vivent dans type-keys.ts pour être partagées
// avec le pipeline d'import JSON (navigateur + fonctions cloud). On les
// ré-exporte ici pour préserver l'API historique de `@/constants`.
export {
  TYPE_MAP,
  BADGE_TEXT_MAP,
  BADGE_TOOLTIP_MAP,
  contentBadgeClass,
  SUBJECT_ABBREV_MAP,
} from './type-keys';

/* ── Config du niveau de contenu ─────────────────────────────────────────── */

import type { ComponentType } from 'react';
import { Book, ListChecks, CalendarCheck, Home, FileSignature, CheckCheck, Clock, FileText, Users, AwardIcon, GraduationCap } from '../components/ui/icons';
import { ClipboardCheck, Presentation } from 'lucide-react';
import type { TopLevelType } from '../types';
import { TOP_LEVEL_CONTENT_META } from './top-level-types';

export const TOP_LEVEL_TYPE_CONFIG: Record<TopLevelType, {
  name: string;
  icon: ComponentType<{ className?: string }>;
  color: string;
  /**
   * Teinte de la pastille dans le tableau : la MÊME que la carte de la page
   * Évaluations (`kindCatalog.ts`), lue dans la palette partagée
   * `.evaluation-tone[data-tone]`. Aucune couleur n'est inventée ici.
   */
  tone?: 'blue' | 'violet' | 'pink' | 'amber' | 'green' | 'teal' | 'rose' | 'slate';
  rowColor?: string;
  autoNumber?: boolean;
}> = {
  'chapter': { ...TOP_LEVEL_CONTENT_META.chapter, icon: Book, color: 'text-red-700 dark:text-red-400', rowColor: 'bg-slate-50' },
  'evaluation_diagnostic': { ...TOP_LEVEL_CONTENT_META.evaluation_diagnostic, icon: ListChecks, color: 'text-rose-600 dark:text-rose-400', tone: 'blue', rowColor: 'bg-rose-50/40' },
  'devoir_maison': { ...TOP_LEVEL_CONTENT_META.devoir_maison, icon: Home, color: 'text-blue-600 dark:text-blue-400', tone: 'teal', rowColor: 'bg-blue-50/40' },
  'controle_continu': { ...TOP_LEVEL_CONTENT_META.controle_continu, icon: CalendarCheck, color: 'text-indigo-600 dark:text-indigo-400', tone: 'blue', rowColor: 'bg-indigo-50/40' },
  'controle_court': { ...TOP_LEVEL_CONTENT_META.controle_court, icon: Clock, color: 'text-violet-600 dark:text-violet-400', tone: 'violet', rowColor: 'bg-violet-50/40' },
  'controle_global': { ...TOP_LEVEL_CONTENT_META.controle_global, icon: FileText, color: 'text-emerald-600 dark:text-emerald-400', tone: 'green', rowColor: 'bg-emerald-50/40' },
  'oral': { ...TOP_LEVEL_CONTENT_META.oral, icon: Users, color: 'text-pink-600 dark:text-pink-400', tone: 'rose', rowColor: 'bg-pink-50/40' },
  'correction_devoir_maison': { ...TOP_LEVEL_CONTENT_META.correction_devoir_maison, icon: CheckCheck, color: 'text-cyan-600 dark:text-cyan-400', tone: 'slate', rowColor: 'bg-cyan-50/40' },
  'correction_controle_continu': { ...TOP_LEVEL_CONTENT_META.correction_controle_continu, icon: ClipboardCheck, color: 'text-emerald-600 dark:text-emerald-400', tone: 'slate', rowColor: 'bg-emerald-50/40' },
  'examen_blanc': { ...TOP_LEVEL_CONTENT_META.examen_blanc, icon: FileSignature, color: 'text-rose-600 dark:text-rose-400', tone: 'rose', rowColor: 'bg-rose-50/40' },
  'olympiade': { ...TOP_LEVEL_CONTENT_META.olympiade, icon: AwardIcon, color: 'text-amber-600 dark:text-amber-400', tone: 'amber', rowColor: 'bg-amber-50/40' },
  'concours': { ...TOP_LEVEL_CONTENT_META.concours, icon: GraduationCap, color: 'text-violet-600 dark:text-violet-400', tone: 'violet', rowColor: 'bg-violet-50/40' },
  'colle': { ...TOP_LEVEL_CONTENT_META.colle, icon: Presentation, color: 'text-rose-600 dark:text-rose-400', tone: 'rose', rowColor: 'bg-rose-50/40' },
};
