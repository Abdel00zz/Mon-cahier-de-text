import type { AppConfig, ClassInfo, ContentDirection, ElementType, Indices, LessonItem, LessonsData, Section, SubSection, SubSubSection, TopLevelItem } from '@/types';
import type { AbsenceSession } from '@/domain/notebook/absenceSessions';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { schoolYearLabelFromDate } from '@/domain/calendar/calendar';
import { normalizeActivityText } from '@/domain/evaluations/pedagogicalActivities';
import { sessionDateKeys } from '@/domain/evaluations/homeworkPlacement';
import { printDateKey } from '@/infrastructure/printing/printMeta';
import type { PrintHeaderMode } from './modals/PrintModal';

export interface PrintViewProps {
    lessonsData: LessonsData;
    annotationLessons?: LessonsData;
    sessionAnnotations?: ReadonlyMap<string, string>;
    absenceSessions?: readonly AbsenceSession[];
    classInfo: ClassInfo;
    config: AppConfig;
    /** Même direction que le tableau d'édition, pour une impression fidèle. */
    contentDirection: ContentDirection;
    newlyAddedIds: string[];
    /** numéroter les pages en bas (moteurs compatibles avec les boîtes de marge CSS) */
    pageNumbers?: boolean;
    colorContent?: boolean;
    /** Development/preview surface using the exact same print composition. */
    preview?: boolean;
    /** en-tête administratif : première page (défaut), toutes les pages ou masqué */
    headerMode?: PrintHeaderMode;
    /** taille du texte imprimé (modale d'impression) */
    textSize?: 's' | 'm' | 'l' | 'xl';
    /** aération des lignes (modale d'impression) */
    lineSpacing?: 'compact' | 'normal' | 'aere';
    /** composition virtuelle hors écran, jamais imprimée (calcul des pages précédentes) */
    measure?: boolean;
    /** numéro de la première page : > 1 pour un tirage partiel qui rejoint le classeur */
    pageNumberStart?: number;
}

/** Marqueur `data-print-dates` d'une ligne : toutes les clés de séance qu'elle porte. */
export const printRowDates = (raw: unknown): string =>
    [...new Set([printDateKey(raw), ...(typeof raw === 'string' ? sessionDateKeys(raw) : [])].filter(Boolean))].join(',');

/** Titres de plan : ils ouvrent une séance et l'accompagnent dans un tirage partiel. */
export const STRUCTURAL_TYPES: ReadonlySet<string> = new Set(['chapter', 'section', 'subsection', 'subsubsection']);

/** Ligne gardée uniquement pour situer une séance choisie (voir createPrintSelection). */
export const isPrintContext = (item: { data: object }): boolean =>
    (item.data as { _printContext?: unknown })._printContext === true;

/** Titre de plan déjà imprimé avec une séance antérieure : absent du tirage partiel. */
export const isPrintHidden = (item: { data: object }): boolean =>
    (item.data as { _printHidden?: unknown })._printHidden === true;

/**
 * Règle de page du document imprimé. Un tirage partiel reprend la numérotation
 * du cahier complet : la première feuille porte le numéro calculé virtuellement
 * et le total (qui serait celui du seul tirage) est alors omis.
 */
export const printPageRule = (pageNumbers: boolean, rtl: boolean, start = 1): string => {
    const first = Math.max(1, Math.floor(start));
    const label = rtl ? '"الصفحة "' : '"Page "';
    // « Page n » seul : chaque tirage prolonge la numérotation du classeur,
    // un total propre au lot (« / 2 ») serait faux une fois les parties réunies.
    const content = pageNumbers ? `${label} counter(page)` : 'none';
    // counter-increment remplace l'incrément implicite de la première page :
    // la feuille 1 du tirage affiche donc exactement « first ».
    const offset = pageNumbers && first > 1 ? ` @page cahier:first { counter-increment: page ${first}; }` : '';
    return `@media print { @page cahier { @bottom-center { content: ${content}; font-family: 'JetBrains Mono Print', 'JetBrains Mono', 'IBM Plex Sans Arabic', monospace; font-size: 8pt; color: #515a63; } }${offset} }`;
};

export const getSchoolYearLabel = (schoolYearStart: string | undefined, fallbackDate: string | undefined): string => {
    const source = schoolYearStart ?? fallbackDate ?? new Date().toISOString().slice(0, 10);
    return schoolYearLabelFromDate(source).replace('-', ' – ');
};

export const formatPrintDate = (rawDate: string | undefined, isRtl: boolean): string => {
    if (!rawDate) return '';
    const trimmed = rawDate.trim();

    // 1. Plage "Du ... au ..." ou "من ... إلى ..."
    const rangeMatch = trimmed.match(
        /(?:Du|du|De|de|From|from|من)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+(?:au|à|a|to|إلى)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)/i
    );
    if (rangeMatch) {
        const f1 = formatDateDDMMYYYY(rangeMatch[1]) || rangeMatch[1];
        const f2 = formatDateDDMMYYYY(rangeMatch[2]) || rangeMatch[2];
        return isRtl ? `${f1} و ${f2}` : `${f1} et ${f2}`;
    }

    // 2. Deux jours avec connecteur 'et' / 'و'
    const pairMatch = trimmed.match(
        /(?:^|\s)(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+(?:et|and|و)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)(?:\s|$)/i
    );
    if (pairMatch) {
        const f1 = formatDateDDMMYYYY(pairMatch[1]) || pairMatch[1];
        const f2 = formatDateDDMMYYYY(pairMatch[2]) || pairMatch[2];
        return isRtl ? `${f1} و ${f2}` : `${f1} et ${f2}`;
    }

    // 3. Plusieurs dates dans la cellule (ex: 3 dates et plus)
    const allMatches = trimmed.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/g);
    if (allMatches && allMatches.length > 2) {
        const formatted = allMatches.map(d => formatDateDDMMYYYY(d) || d);
        if (isRtl) {
            return formatted.join(' و ');
        }
        return `${formatted.slice(0, -1).join(', ')} et ${formatted[formatted.length - 1]}`;
    }

    return formatDateDDMMYYYY(trimmed) || trimmed;
};

export interface FlatDataItem {
    data: TopLevelItem | Section | SubSection | SubSubSection | LessonItem;
    indices: Indices;
    elementType: ElementType;
}

export type PrintRow =
    | { kind: 'single'; item: FlatDataItem }
    | { kind: 'session'; date: string; items: FlatDataItem[] };

/** Découpe une date imprimée (« 14/09/2026 et 21/09/2026 ») en dates distinctes à empiler. */
export const splitPrintDates = (formatted: string): string[] => {
    const parts = formatted.split(/\s*(?:,|\bet\b|\band\b|\s\u0648\s)\s*/u).map(part => part.trim()).filter(Boolean);
    return parts.length > 1 ? parts : [formatted];
};

/** Ajoute les lignes d'annotations d'activités sans répéter celles déjà présentes dans les remarques. */
export const appendUniqueActivityAnnotations = (remarks: string[], activityRemark?: string): void => {
    if (!activityRemark) return;
    const existing = new Set(remarks.flatMap(r => r.split('\n')).map(normalizeActivityText).filter(Boolean));
    for (const raw of activityRemark.split('\n')) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const norm = normalizeActivityText(trimmed);
        if (!existing.has(norm) && !remarks.some(r => r.includes(trimmed))) {
            existing.add(norm);
            remarks.push(trimmed);
        }
    }
};
