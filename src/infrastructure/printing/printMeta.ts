import type {
    LessonItem,
    LessonsData,
    PrintHistoryRecord,
    PrintPrefs,
    Section,
    SubSection,
    SubSubSection,
    TopLevelItem,
} from '../../types';
import type { AbsenceSession } from '../../domain/notebook/absenceSessions';
import { normalizeDateForMerge } from '../../domain/notebook/classSessionDates';
import { sessionDateKeys } from '../../domain/evaluations/homeworkPlacement';
import { readStorageItem, writeStorageItem } from '../storage/safeStorage';

export type { PrintPrefs };

export interface PrintMeta {
    lastPrintedAt: string | null;
    signatures: Record<string, string>;
    prefs?: PrintPrefs;
}

const PRINT_META_PREFIX = 'printMeta_v1_';

export function printDateKey(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const normalized = normalizeDateForMerge(trimmed);
    return normalized || '';
}

function extractDatesFromRaw(raw: unknown): string[] {
    if (typeof raw !== 'string' || !raw.trim()) return [];
    const keys = sessionDateKeys(raw);
    if (keys.length > 0) return keys;
    const single = printDateKey(raw);
    return single ? [single] : [];
}

function walkLessonItems(
    lessonsData: LessonsData,
    visitor: (item: Record<string, unknown>) => void,
): void {
    for (const top of lessonsData) {
        if (!top || typeof top !== 'object') continue;
        visitor(top as unknown as Record<string, unknown>);
        if ('sections' in top && Array.isArray(top.sections)) {
            for (const sec of top.sections) {
                visitor(sec as unknown as Record<string, unknown>);
                if (Array.isArray(sec.subsections)) {
                    for (const sub of sec.subsections) {
                        visitor(sub as unknown as Record<string, unknown>);
                        if (Array.isArray(sub.subsubsections)) {
                            for (const subsub of sub.subsubsections) {
                                visitor(subsub as unknown as Record<string, unknown>);
                                if (Array.isArray(subsub.items)) {
                                    for (const item of subsub.items) visitor(item as unknown as Record<string, unknown>);
                                }
                            }
                        }
                        if (Array.isArray(sub.items)) {
                            for (const item of sub.items) visitor(item as unknown as Record<string, unknown>);
                        }
                    }
                }
                if (Array.isArray(sec.items)) {
                    for (const item of sec.items) visitor(item as unknown as Record<string, unknown>);
                }
            }
        }
        if ('items' in top && Array.isArray(top.items)) {
            for (const item of top.items) visitor(item as unknown as Record<string, unknown>);
        }
    }
}

export function collectSessionDates(
    lessonsData: LessonsData,
    absenceSessions?: readonly AbsenceSession[],
): string[] {
    const dates = new Set<string>();
    walkLessonItems(lessonsData, item => {
        for (const key of extractDatesFromRaw(item.date)) {
            dates.add(key);
        }
    });
    if (absenceSessions) {
        for (const absence of absenceSessions) {
            const key = printDateKey(absence.date);
            if (key) dates.add(key);
        }
    }
    return Array.from(dates).sort();
}

function stableHash(input: string): string {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

export function sessionPrintSignatures(
    lessonsData: LessonsData,
    absenceSessions?: readonly AbsenceSession[],
    sessionAnnotationTexts?: ReadonlyMap<string, string>,
): Record<string, string> {
    const buckets = new Map<string, string[]>();
    const addPart = (date: string, part: string) => {
        const list = buckets.get(date);
        if (list) list.push(part);
        else buckets.set(date, [part]);
    };

    walkLessonItems(lessonsData, item => {
        const dates = extractDatesFromRaw(item.date);
        if (dates.length === 0) return;
        const payload = JSON.stringify({
            type: item.type ?? '',
            title: item.title ?? '',
            description: item.description ?? '',
            remark: item.remark ?? '',
            date: item.date ?? '',
        });
        for (const d of dates) addPart(d, payload);
    });

    if (absenceSessions) {
        for (const absence of absenceSessions) {
            const key = printDateKey(absence.date);
            if (key) {
                addPart(key, `absence:${(absence.reasons ?? []).join('|')}`);
            }
        }
    }

    if (sessionAnnotationTexts) {
        for (const [date, text] of sessionAnnotationTexts.entries()) {
            const key = printDateKey(date);
            if (key && buckets.has(key)) {
                addPart(key, `annotation:${text}`);
            }
        }
    }

    const result: Record<string, string> = {};
    for (const [date, parts] of buckets.entries()) {
        result[date] = stableHash(parts.join('|'));
    }
    return result;
}

export function readPrintMeta(classId: string, syncedRecord?: PrintHistoryRecord): PrintMeta {
    let local: PrintMeta = { lastPrintedAt: null, signatures: {} };
    const raw = readStorageItem(`${PRINT_META_PREFIX}${classId}`);
    if (raw) {
        try {
            const parsed = JSON.parse(raw) as Partial<PrintMeta>;
            local = {
                lastPrintedAt: typeof parsed.lastPrintedAt === 'string' ? parsed.lastPrintedAt : null,
                signatures: parsed.signatures && typeof parsed.signatures === 'object' ? parsed.signatures : {},
                prefs: parsed.prefs,
            };
        } catch {
            // Fall back to empty meta
        }
    }

    if (!syncedRecord) return local;

    const localTime = local.lastPrintedAt ?? '';
    const syncedTime = syncedRecord.lastPrintedAt ?? '';
    const primary = syncedTime > localTime ? syncedRecord : local;
    const secondary = syncedTime > localTime ? local : syncedRecord;

    return {
        lastPrintedAt: primary.lastPrintedAt ?? secondary.lastPrintedAt ?? null,
        signatures: {
            ...(secondary.signatures ?? {}),
            ...(primary.signatures ?? {}),
        },
        prefs: primary.prefs ?? secondary.prefs,
    };
}

export function getNewDates(
    lessonsData: LessonsData,
    _classId: string,
    meta: PrintMeta,
    absenceSessions?: readonly AbsenceSession[],
    sessionAnnotationTexts?: ReadonlyMap<string, string>,
): string[] {
    const allDates = collectSessionDates(lessonsData, absenceSessions);
    const currentSignatures = sessionPrintSignatures(lessonsData, absenceSessions, sessionAnnotationTexts);
    return allDates.filter(date => meta.signatures[date] !== currentSignatures[date]);
}

export function savePrintPrefs(
    classId: string,
    prefs: PrintPrefs,
    syncedRecord?: PrintHistoryRecord,
): void {
    const current = readPrintMeta(classId, syncedRecord);
    const next: PrintMeta = {
        ...current,
        prefs: { ...prefs },
    };
    writeStorageItem(`${PRINT_META_PREFIX}${classId}`, JSON.stringify(next));
}

export function recordPrint(
    classId: string,
    signatures: Record<string, string>,
    syncedRecord?: PrintHistoryRecord,
): boolean {
    const current = readPrintMeta(classId, syncedRecord);
    const next: PrintMeta = {
        ...current,
        lastPrintedAt: new Date().toISOString(),
        signatures: {
            ...current.signatures,
            ...signatures,
        },
    };
    return writeStorageItem(`${PRINT_META_PREFIX}${classId}`, JSON.stringify(next));
}

export function toSyncedPrintRecord(meta: PrintMeta): PrintHistoryRecord | null {
    if (!meta.lastPrintedAt && Object.keys(meta.signatures).length === 0 && !meta.prefs) {
        return null;
    }
    return {
        lastPrintedAt: meta.lastPrintedAt,
        signatures: { ...meta.signatures },
        ...(meta.prefs ? { prefs: { ...meta.prefs } } : {}),
    };
}

function itemMatchesSelected(item: { date?: string }, selected: ReadonlySet<string>): boolean {
    return extractDatesFromRaw(item.date).some(d => selected.has(d));
}

function filterItems(items: LessonItem[] | undefined, selected: ReadonlySet<string>): LessonItem[] {
    if (!Array.isArray(items)) return [];
    return items.filter(item => itemMatchesSelected(item, selected));
}

function filterSubSubSections(
    list: SubSubSection[] | undefined,
    selected: ReadonlySet<string>,
): SubSubSection[] {
    if (!Array.isArray(list)) return [];
    const out: SubSubSection[] = [];
    for (const subsub of list) {
        const selfMatch = itemMatchesSelected(subsub, selected);
        const items = filterItems(subsub.items, selected);
        if (selfMatch || items.length > 0) {
            out.push({
                ...subsub,
                ...(selfMatch ? {} : { _printContext: true, date: undefined }),
                items,
            } as SubSubSection);
        }
    }
    return out;
}

function filterSubSections(
    list: SubSection[] | undefined,
    selected: ReadonlySet<string>,
): SubSection[] {
    if (!Array.isArray(list)) return [];
    const out: SubSection[] = [];
    for (const sub of list) {
        const selfMatch = itemMatchesSelected(sub, selected);
        const items = filterItems(sub.items, selected);
        const subsubsections = filterSubSubSections(sub.subsubsections, selected);
        if (selfMatch || items.length > 0 || subsubsections.length > 0) {
            out.push({
                ...sub,
                ...(selfMatch ? {} : { _printContext: true, date: undefined }),
                items,
                subsubsections,
            } as SubSection);
        }
    }
    return out;
}

function filterSections(
    list: Section[] | undefined,
    selected: ReadonlySet<string>,
): Section[] {
    if (!Array.isArray(list)) return [];
    const out: Section[] = [];
    for (const sec of list) {
        const selfMatch = itemMatchesSelected(sec, selected);
        const items = filterItems(sec.items, selected);
        const subsections = filterSubSections(sec.subsections, selected);
        if (selfMatch || items.length > 0 || subsections.length > 0) {
            out.push({
                ...sec,
                ...(selfMatch ? {} : { _printContext: true, date: undefined }),
                items,
                subsections,
            } as Section);
        }
    }
    return out;
}

export function createPrintSelection(
    lessonsData: LessonsData,
    selectedDates: readonly string[],
    _contentNumbering: boolean | { enabled: boolean } = true,
): LessonsData {
    const selected = new Set(selectedDates.map(d => printDateKey(d)).filter(Boolean));
    if (selected.size === 0) return [];

    const result: TopLevelItem[] = [];
    for (const top of lessonsData) {
        if (!top || typeof top !== 'object') continue;
        if ('sections' in top) {
            const selfMatch = itemMatchesSelected(top, selected);
            const sections = filterSections(top.sections, selected);
            const items = filterItems(top.items, selected);
            if (selfMatch || sections.length > 0 || items.length > 0) {
                result.push({
                    ...top,
                    ...(selfMatch ? {} : { _printContext: true, date: undefined }),
                    sections,
                    items,
                } as TopLevelItem);
            }
        } else if (itemMatchesSelected(top, selected)) {
            result.push({ ...top });
        }
    }
    return result;
}
