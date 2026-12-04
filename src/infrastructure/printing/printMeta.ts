import { pickBy, uniq } from 'es-toolkit';
import { decodePrinted, encodePrinted, mergePrintRecord, normalizePrintPrefs, sanitizePrintRecord, type PrintPrefs, type SyncedPrintRecord } from '../../domain/notebook/printHistory.js';
import type { AbsenceSession } from '../../domain/notebook/absenceSessions';
import { LessonsData } from '../../types.js';
import { addDaysIso } from '../../domain/notebook/dataUtils.js';
import { sessionDateKey, visibleNotebookRows } from '../../domain/evaluations/homeworkPlacement.js';
import { buildContentNumbers, romanNumber } from '../../domain/notebook/contentNumbering.js';
import { buildLessonRows } from '../../domain/notebook/lessonRows.js';

/**
 * Mémoire d'impression par classe : quelles dates de séances ont déjà été
 * imprimées ? Permet de proposer intelligemment de n'imprimer que les
 * nouveautés (économie de papier, gain de temps).
 */

/**
 * Mémoire d'impression par classe : quelles séances ont déjà été imprimées,
 * avec quel contenu ? Permet de proposer de n'imprimer que les nouveautés.
 */
const key = (classId: string) => `printMeta_v1_${classId}`;

/**
 * Clé de séance d'une cellule date : la première date reconnue (« 14/09/2026 »,
 * « 2026-09-14 et 2026-09-21 », « Du … au … »), sinon le texte tel quel. Même
 * clé pour la liste de la modale, les signatures et le filtrage du tirage.
 */
export const printDateKey = (raw: unknown): string => {
    if (typeof raw !== 'string' || !raw.trim()) return '';
    return sessionDateKey(raw) || addDaysIso(raw, 0) || raw.trim();
};

export type { PrintPrefs } from '../../domain/notebook/printHistory.js';

export interface PrintMeta {
    version: 2;
    lastPrintedAt: string | null;
    printedDates: string[];
    confirmedContent: Record<string, string>;
    /** instant de confirmation par séance (fusion entre appareils) */
    confirmedAt?: Record<string, string>;
    /** préférences d'impression mémorisées (taille, aération, pagination) */
    prefs?: PrintPrefs;
    prefsAt?: string;
}

const EMPTY_META: PrintMeta = { version: 2, lastPrintedAt: null, printedDates: [], confirmedContent: {} };

const normalizeDateKeys = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    return uniq(
        value
            .filter((date): date is string => typeof date === 'string')
            .map(date => date.trim())
            .filter(Boolean)
    ).sort();
};

/** Forme compacte, synchronisée avec les réglages du compte. */
export const toSyncedPrintRecord = (meta: PrintMeta): SyncedPrintRecord | undefined => sanitizePrintRecord({
    printed: Object.fromEntries(Object.entries(meta.confirmedContent).map(([date, signature]) =>
        [date, encodePrinted(signature, meta.confirmedAt?.[date] ?? meta.lastPrintedAt ?? 0)])),
    lastPrintedAt: meta.lastPrintedAt ?? undefined,
    prefs: meta.prefs,
    prefsAt: meta.prefsAt,
});

const fromSyncedPrintRecord = (record: SyncedPrintRecord | undefined): PrintMeta => {
    if (!record) return { ...EMPTY_META, confirmedContent: {} };
    const confirmedContent: Record<string, string> = {};
    const confirmedAt: Record<string, string> = {};
    for (const [date, entry] of Object.entries(record.printed)) {
        const decoded = decodePrinted(entry);
        if (!decoded) continue;
        confirmedContent[date] = decoded.signature;
        if (decoded.at > 0) confirmedAt[date] = new Date(decoded.at).toISOString();
    }
    return {
        version: 2,
        lastPrintedAt: record.lastPrintedAt ?? null,
        printedDates: normalizeDateKeys(Object.keys(confirmedContent)),
        confirmedContent,
        confirmedAt,
        ...(record.prefs ? { prefs: record.prefs } : {}),
        ...(record.prefsAt ? { prefsAt: record.prefsAt } : {}),
    };
};

const readLocalPrintMeta = (classId: string): PrintMeta => {
    try {
        const raw = localStorage.getItem(key(classId));
        if (raw) {
            const parsed = JSON.parse(raw) as PrintMeta;
            // v1 recorded opening the preview, including cancelled jobs. Keep
            // layout preferences, but never treat those launches as a print.
            const confirmedContent: Record<string, string> = parsed.version === 2 && parsed.confirmedContent && typeof parsed.confirmedContent === 'object'
                ? pickBy(parsed.confirmedContent, (signature, date) => Boolean(date.trim()) && typeof signature === 'string' && /^[a-f0-9]{16}$/.test(signature)) as Record<string, string>
                : {};
            const printedDates = normalizeDateKeys(Object.keys(confirmedContent));
            const lastPrintedAt = parsed.version === 2 && typeof parsed.lastPrintedAt === 'string' && !Number.isNaN(Date.parse(parsed.lastPrintedAt))
                ? parsed.lastPrintedAt
                : null;
            const confirmedAt = parsed.confirmedAt && typeof parsed.confirmedAt === 'object'
                ? pickBy(parsed.confirmedAt, (at, date) => date in confirmedContent && typeof at === 'string' && !Number.isNaN(Date.parse(at))) as Record<string, string>
                : undefined;
            const prefsAt = typeof parsed.prefsAt === 'string' && !Number.isNaN(Date.parse(parsed.prefsAt)) ? parsed.prefsAt : undefined;
            return { version: 2, lastPrintedAt, printedDates, confirmedContent, prefs: normalizePrintPrefs(parsed.prefs),
                ...(confirmedAt ? { confirmedAt } : {}), ...(prefsAt ? { prefsAt } : {}) };
        }
    } catch {
        // corrompu : on repart de zéro
    }
    return { ...EMPTY_META, confirmedContent: {} };
};

/**
 * Mémoire d'impression de la classe : celle de l'appareil, enrichie de
 * l'historique synchronisé (`synced`, issu de `config.printHistory`).
 */
export const readPrintMeta = (classId: string, synced?: SyncedPrintRecord): PrintMeta => {
    const local = readLocalPrintMeta(classId);
    if (!synced) return local;
    const merged = fromSyncedPrintRecord(mergePrintRecord(toSyncedPrintRecord(local), synced));
    // Les préférences sans horodatage restent celles de l'appareil.
    if (!merged.prefs && local.prefs) merged.prefs = local.prefs;
    return merged;
};

const writeMeta = (classId: string, meta: PrintMeta): boolean => {
    try {
        localStorage.setItem(key(classId), JSON.stringify(meta satisfies PrintMeta));
        return true;
    } catch {
        // stockage plein : l'impression fonctionne quand même
        return false;
    }
};

/** Call only after a completed native job or explicit confirmation on the web. */
export const recordPrint = (classId: string, signatures: Record<string, string>, synced?: SyncedPrintRecord, now = new Date().toISOString()): boolean => {
    const existing = readPrintMeta(classId, synced);
    const confirmedContent = { ...existing.confirmedContent, ...signatures };
    const confirmedAt = { ...(existing.confirmedAt ?? {}), ...Object.fromEntries(Object.keys(signatures).map(date => [date, now])) };
    // préserve les préférences déjà mémorisées
    return writeMeta(classId, { ...existing, version: 2, lastPrintedAt: now, printedDates: normalizeDateKeys(Object.keys(confirmedContent)), confirmedContent, confirmedAt });
};

/** Mémorise les préférences d'impression sans toucher à l'historique des dates imprimées. */
export const savePrintPrefs = (classId: string, prefs: PrintPrefs, synced?: SyncedPrintRecord, now = new Date().toISOString()): void => {
    writeMeta(classId, { ...readPrintMeta(classId, synced), prefs, prefsAt: now });
};

/** Toutes les dates de séances distinctes présentes dans le cahier. */
export const collectSessionDates = (lessonsData: LessonsData, absences: readonly AbsenceSession[] = []): string[] => {
    const dates = new Set<string>(absences.map(session => session.date));
    for (const entry of visibleNotebookRows(lessonsData)) {
        const date = printDateKey(entry.data.date);
        if (date) dates.add(date);
    }
    return Array.from(dates).sort();
};

/** A content revision on the same date is new too. One traversal, bounded depth. */
export const sessionPrintSignatures = (lessonsData: LessonsData, absences: readonly AbsenceSession[] = [], annotations?: ReadonlyMap<string, string>): Record<string, string> => {
    const contextByKey = new Map<string, string>();
    const contentByDate = new Map<string, string[]>();
    for (const row of visibleNotebookRows(lessonsData)) {
        const scalarFields = Object.entries(row.data)
            .filter(([key, value]) => !key.startsWith('_') && key !== 'id' && key !== 'separatorAfter' && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'))
            .sort(([a], [b]) => a.localeCompare(b));
        const own = JSON.stringify(scalarFields);
        contextByKey.set(row.key, own);
        const date = printDateKey(row.data.date);
        if (!date) continue;
        const content = JSON.stringify([...row.ancestorKeys.map(key => contextByKey.get(key)), own]);
        const pieces = contentByDate.get(date) ?? [];
        pieces.push(content); contentByDate.set(date, pieces);
    }
    for (const [date, pieces] of contentByDate) {
        const annotation = annotations?.get(date);
        if (annotation) pieces.push(JSON.stringify(['activity', annotation]));
    }
    for (const session of absences) {
        const pieces = contentByDate.get(session.date) ?? [];
        pieces.push(JSON.stringify(['absence', session.reasons]));
        contentByDate.set(session.date, pieces);
    }
    return Object.fromEntries([...contentByDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, pieces]) => {
        const content = JSON.stringify(pieces);
        let a = 2166136261, b = 3339675911;
        for (let index = 0; index < content.length; index++) {
            const value = content.charCodeAt(index);
            a = Math.imul(a ^ value, 16777619);
            b = Math.imul(b ^ value, 2246822519);
        }
        return [date, (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')];
    }));
};

export const getNewDates = (lessonsData: LessonsData, classId: string, meta = readPrintMeta(classId), absences: readonly AbsenceSession[] = [], annotations?: ReadonlyMap<string, string>): string[] =>
    Object.entries(sessionPrintSignatures(lessonsData, absences, annotations)).filter(([date, signature]) => meta.confirmedContent[date] !== signature).map(([date]) => date);

const CHILD_KEYS = ['sections', 'subsections', 'subsubsections', 'items'] as const;
const ownDateOf = (node: any): string => printDateKey(node?.date);

/**
 * Une branche est retenue si elle porte une séance choisie, ou si elle est un
 * contenu NON daté placé sous une séance choisie (même rangée de papier dans
 * le cahier complet : un exercice non daté sous une section datée l'accompagne).
 */
const nodeHasKeptContent = (node: any, keep: Set<string>, inherited = false): boolean => {
    if (typeof node !== 'object' || node === null) return false;
    const date = ownDateOf(node);
    if (date && keep.has(date)) return true;
    if (!date && inherited) return true;
    const childInherited = !date && inherited;
    return CHILD_KEYS.some(childKey => Array.isArray(node[childKey]) && node[childKey].some((child: any) => nodeHasKeptContent(child, keep, childInherited)));
};

const pruneNode = <T extends Record<string, any>>(node: T, keep: Set<string>, inherited = false): T => {
    const clone: any = { ...node };
    const ownDate = ownDateOf(clone);
    const ownKept = ownDate ? keep.has(ownDate) : inherited;
    // Un parent peut rester pour donner le contexte d'une séance retenue,
    // mais sa propre date ne doit jamais réapparaître dans un tirage filtré.
    if (ownDate && !keep.has(ownDate)) delete clone.date;
    // Gardé seulement pour ses descendants : il n'imprime que son titre,
    // ou rien du tout si ce titre est déjà dans le classeur (voir headingOwners).
    if (ownKept) delete clone._printContext;
    else clone._printContext = true;
    if (!ownKept && clone._printHeadingShown === false) clone._printHidden = true;
    else delete clone._printHidden;
    delete clone._printHeadingShown;
    for (const childKey of CHILD_KEYS) {
        const children = clone[childKey];
        if (Array.isArray(children)) {
            clone[childKey] = children
                .filter((child: any) => nodeHasKeptContent(child, keep, ownKept))
                .map((child: any) => pruneNode(child, keep, ownKept));
        }
    }
    if (clone.separatorAfter) {
        delete clone.separatorAfter;
    }
    return clone as T;
};

/**
 * Ne garde que les branches contenant au moins une séance dont la date fait
 * partie de `dates` (les titres de chapitres/sections parents sont conservés
 * pour le contexte).
 */
export const filterLessonsByDates = (lessonsData: LessonsData, dates: string[]): LessonsData => {
    const keep = new Set(dates.map(printDateKey).filter(Boolean));
    return lessonsData
        .filter(chapter => nodeHasKeptContent(chapter, keep))
        .map(chapter => pruneNode(chapter, keep));
};

const structuralLabel = (elementType: string, indices: { sectionIndex?: number; subsectionIndex?: number; subsubsectionIndex?: number }): string => {
    if (elementType === 'section' && indices.sectionIndex !== undefined) return String.fromCharCode(65 + indices.sectionIndex);
    if (elementType === 'subsection' && indices.subsectionIndex !== undefined) return String(indices.subsectionIndex + 1);
    if (elementType === 'subsubsection' && indices.subsubsectionIndex !== undefined) return romanNumber(indices.subsubsectionIndex + 1).toLowerCase();
    return '';
};

const HEADING_TYPES = new Set(['chapter', 'section', 'subsection', 'subsubsection']);

/**
 * Séance « propriétaire » de chaque titre de plan, dans l'ordre de lecture du
 * cahier complet : sa propre date (ou celle héritée d'un parent daté), sinon
 * celle de la première ligne datée qui le suit — le titre tombe sur la même
 * feuille que cette séance et a été imprimé avec elle.
 */
export const headingOwners = (lessons: LessonsData): Map<object, string> => {
    const rows = buildLessonRows(lessons);
    const effective = new Map<string, string>();
    const dates = rows.map(row => {
        const parent = row.ancestorKeys[row.ancestorKeys.length - 1];
        const date = printDateKey((row.data as { date?: string }).date) || (parent ? effective.get(parent) ?? '' : '');
        effective.set(row.key, date);
        return date;
    });
    const owners = new Map<object, string>();
    let next = '';
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (dates[index]) next = dates[index];
        if (HEADING_TYPES.has(rows[index].elementType)) owners.set(rows[index].data, dates[index] || next);
    }
    return owners;
};

export interface PrintSelectionOptions {
    /** Séances déjà imprimées (historique connu) ; absent = historique inconnu. */
    printedDates?: Iterable<string>;
}

/**
 * Freeze displayed numbers before filtering/reindexing, without modifying the notebook.
 *
 * Esprit « classeur continu » : un tirage partiel rejoint des feuilles déjà
 * imprimées. Un titre de chapitre ou de paragraphe n'y est réimprimé que s'il
 * ouvre une séance du tirage, ou si la séance qu'il ouvre n'a jamais été
 * imprimée (le classeur ne le contient pas encore). Sinon il est déjà dans le
 * classeur : il est tu, et ses sous-titres gardent leur numérotation d'origine.
 */
export const createPrintSelection = (
    lessons: LessonsData,
    dates: string[],
    numberingEnabled: boolean | import('../../types').ContentNumbering = true,
    options: PrintSelectionOptions = {},
): LessonsData => {
    const keep = new Set(dates.map(printDateKey).filter(Boolean));
    const printed = options.printedDates ? new Set([...options.printedDates].map(printDateKey)) : null;
    const owners = headingOwners(lessons);
    const headingShown = (owner: string) => Boolean(owner) && (keep.has(owner) || (printed !== null && !printed.has(owner)));
    const numbers = buildContentNumbers(lessons, numberingEnabled);
    const byNode = new Map<object, string>();
    const labels = new Map<object, string>();
    for (const row of buildLessonRows(lessons)) {
        const number = numbers.get(row.key);
        if (number) byNode.set(row.data, number);
        // Repères de plan (A, B… / 1, 2… / i, ii…) : ils dérivent de la position
        // dans le cahier complet et ne doivent pas repartir de « A » une fois filtrés.
        const label = structuralLabel(row.elementType, row.indices);
        if (label) labels.set(row.data, label);
    }
    const clone = (node: any): any => {
        const next = { ...node };
        const number = byNode.get(node);
        if (number) next.number = number;
        const label = labels.get(node);
        if (label) next._printLabel = label;
        const owner = owners.get(node);
        if (owner !== undefined) next._printHeadingShown = headingShown(owner);
        for (const key of ['sections', 'subsections', 'subsubsections', 'items']) {
            if (Array.isArray(node[key])) next[key] = node[key].map(clone);
        }
        return next;
    };
    return filterLessonsByDates(lessons.map(clone), dates);
};
