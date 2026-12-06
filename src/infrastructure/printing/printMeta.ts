import { uniq } from 'es-toolkit';
import type { ContentNumbering, LessonItem, LessonsData, Section, SubSection, SubSubSection, TopLevelItem } from '@/types';
import type { AbsenceSession } from '@/domain/notebook/absenceSessions';
import { sessionDateKey, sessionDateKeys } from '@/domain/evaluations/homeworkPlacement';
import { remarksForSessionDates } from '@/domain/evaluations/sessionActivityRemarks';
import { buildLessonRows } from '@/domain/notebook/lessonRows';
import { hasOnlyPristineStarterDiagnostic } from '@/domain/notebook/starterDiagnostic';
import {
  decodePrinted,
  encodePrinted,
  mergePrintRecord,
  normalizePrintPrefs,
  sanitizePrintRecord,
  type PrintPrefs,
  type SyncedPrintRecord,
} from '@/domain/notebook/printHistory';
import { writeDurably } from '../storage/safeStorage';

export type { PrintPrefs };

export interface LocalPrintMeta {
  printed: Record<string, string>;
  lastPrintedAt: string | null;
  prefs?: PrintPrefs;
  prefsAt?: string;
}

const PRINT_META_PREFIX = 'printMeta_v1_';

export function printDateKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return sessionDateKey(trimmed) || trimmed;
}

export function collectSessionDates(
  lessonsData: LessonsData,
  absenceSessions: readonly AbsenceSession[] = [],
): string[] {
  const effective = hasOnlyPristineStarterDiagnostic(lessonsData) ? [] : lessonsData;
  const dates: string[] = [];
  for (const row of buildLessonRows(effective)) {
    const raw = row.data.date;
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const keys = sessionDateKeys(raw);
    if (keys.length > 0) dates.push(...keys);
    else {
      const key = printDateKey(raw);
      if (key) dates.push(key);
    }
  }
  for (const absence of absenceSessions) {
    const key = printDateKey(absence.date);
    if (key) dates.push(key);
  }
  return uniq(dates).sort();
}

function hash64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function sessionPrintSignatures(
  lessonsData: LessonsData,
  absenceSessions: readonly AbsenceSession[] = [],
  sessionAnnotationTexts?: ReadonlyMap<string, string>,
): Record<string, string> {
  const effective = hasOnlyPristineStarterDiagnostic(lessonsData) ? [] : lessonsData;
  const buckets = new Map<string, string[]>();
  const addChunk = (date: string, chunk: string) => {
    const list = buckets.get(date) ?? [];
    list.push(chunk);
    buckets.set(date, list);
  };

  for (const row of buildLessonRows(effective)) {
    const raw = row.data.date;
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const keys = sessionDateKeys(raw);
    const targets = keys.length > 0 ? keys : [printDateKey(raw)].filter(Boolean);
    const payload = JSON.stringify({
      type: row.elementType,
      title: 'title' in row.data ? row.data.title : 'name' in row.data ? row.data.name : '',
      description: 'description' in row.data ? row.data.description : '',
      content: 'content' in row.data ? row.data.content : '',
      remark: row.data.remark ?? '',
      date: raw,
    });
    for (const date of targets) addChunk(date, payload);
  }

  for (const absence of absenceSessions) {
    const date = printDateKey(absence.date);
    if (date) addChunk(date, `absence:${absence.reasons.join('|')}`);
  }

  const out: Record<string, string> = {};
  for (const date of collectSessionDates(effective, absenceSessions)) {
    const annotation = sessionAnnotationTexts ? (remarksForSessionDates(sessionAnnotationTexts, date) ?? '') : '';
    const chunks = buckets.get(date) ?? [];
    out[date] = hash64Hex(`${chunks.join('\n')}\n@@${annotation}`);
  }
  return out;
}

export function readPrintMeta(
  classId: string,
  syncedRecord?: SyncedPrintRecord,
): LocalPrintMeta {
  let localRecord: SyncedPrintRecord | undefined;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${PRINT_META_PREFIX}${classId}`);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const obj = parsed as Record<string, unknown>;
          if (obj.printed && typeof obj.printed === 'object') {
            localRecord = sanitizePrintRecord(obj);
          } else {
            const prefs = normalizePrintPrefs(obj.prefs);
            const lastPrintedAt = typeof obj.lastPrintedAt === 'string' ? obj.lastPrintedAt : undefined;
            localRecord = sanitizePrintRecord({ printed: {}, lastPrintedAt, prefs, prefsAt: typeof obj.prefsAt === 'string' ? obj.prefsAt : undefined });
          }
        }
      }
    } catch {
      /* stockage corrompu : repli sur la mémoire cloud */
    }
  }
  const merged = mergePrintRecord(localRecord, syncedRecord);
  return {
    printed: merged?.printed ?? {},
    lastPrintedAt: merged?.lastPrintedAt ?? null,
    ...(merged?.prefs ? { prefs: merged.prefs } : {}),
    ...(merged?.prefsAt ? { prefsAt: merged.prefsAt } : {}),
  };
}

export function getNewDates(
  lessonsData: LessonsData,
  _classId: string,
  meta: LocalPrintMeta,
  absenceSessions: readonly AbsenceSession[] = [],
  sessionAnnotationTexts?: ReadonlyMap<string, string>,
): string[] {
  const signatures = sessionPrintSignatures(lessonsData, absenceSessions, sessionAnnotationTexts);
  const allDates = collectSessionDates(lessonsData, absenceSessions);
  return allDates.filter(date => {
    const entry = meta.printed[date];
    if (!entry) return true;
    const decoded = decodePrinted(entry);
    if (!decoded) return true;
    return decoded.signature !== signatures[date];
  });
}

function rowMatchesDates(rawDate: unknown, selected: ReadonlySet<string>): boolean {
  if (typeof rawDate !== 'string' || !rawDate.trim()) return false;
  const keys = sessionDateKeys(rawDate);
  if (keys.length > 0) return keys.some(date => selected.has(date));
  const single = printDateKey(rawDate);
  return Boolean(single && selected.has(single));
}

function filterItems(
  items: (LessonItem | TopLevelItem)[] | undefined,
  selected: ReadonlySet<string>,
): (LessonItem | TopLevelItem)[] {
  if (!items) return [];
  return items.filter(item => rowMatchesDates(item.date, selected));
}

function filterSubSubSections(
  list: SubSubSection[] | undefined,
  selected: ReadonlySet<string>,
): SubSubSection[] {
  if (!list) return [];
  const out: SubSubSection[] = [];
  for (const sss of list) {
    const matchedOwn = rowMatchesDates(sss.date, selected);
    const items = filterItems(sss.items, selected);
    if (matchedOwn || items.length > 0) {
      out.push({
        ...sss,
        ...(matchedOwn ? {} : { _printContext: true }),
        items,
      });
    }
  }
  return out;
}

function filterSubSections(
  list: SubSection[] | undefined,
  selected: ReadonlySet<string>,
): SubSection[] {
  if (!list) return [];
  const out: SubSection[] = [];
  for (const ss of list) {
    const matchedOwn = rowMatchesDates(ss.date, selected);
    const items = filterItems(ss.items, selected);
    const subsubsections = filterSubSubSections(ss.subsubsections, selected);
    if (matchedOwn || items.length > 0 || subsubsections.length > 0) {
      out.push({
        ...ss,
        ...(matchedOwn ? {} : { _printContext: true }),
        items,
        subsubsections,
      });
    }
  }
  return out;
}

function filterSections(
  list: Section[] | undefined,
  selected: ReadonlySet<string>,
): Section[] {
  if (!list) return [];
  const out: Section[] = [];
  for (const sec of list) {
    const matchedOwn = rowMatchesDates(sec.date, selected);
    const items = filterItems(sec.items, selected);
    const subsections = filterSubSections(sec.subsections, selected);
    if (matchedOwn || items.length > 0 || subsections.length > 0) {
      out.push({
        ...sec,
        ...(matchedOwn ? {} : { _printContext: true }),
        items,
        subsections,
      });
    }
  }
  return out;
}

export function createPrintSelection(
  lessonsData: LessonsData,
  selectedDates: readonly string[],
  _contentNumbering?: ContentNumbering | boolean,
): LessonsData {
  const selected = new Set(selectedDates);
  const result: TopLevelItem[] = [];
  for (const top of lessonsData) {
    const matchedOwn = rowMatchesDates(top.date, selected);
    const items = filterItems(top.items, selected);
    const sections = filterSections(top.sections, selected);
    if (matchedOwn || items.length > 0 || sections.length > 0) {
      result.push({
        ...top,
        ...(matchedOwn ? {} : { _printContext: true }),
        items,
        sections,
      });
    }
  }
  return result;
}

export function savePrintPrefs(
  classId: string,
  prefs: PrintPrefs,
  syncedRecord?: SyncedPrintRecord,
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const current = readPrintMeta(classId, syncedRecord);
    const next = {
      printed: current.printed,
      ...(current.lastPrintedAt ? { lastPrintedAt: current.lastPrintedAt } : {}),
      prefs,
      prefsAt: new Date().toISOString(),
    };
    writeDurably(`${PRINT_META_PREFIX}${classId}`, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function recordPrint(
  classId: string,
  signatures: Record<string, string>,
  syncedRecord?: SyncedPrintRecord,
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const now = new Date().toISOString();
    const current = readPrintMeta(classId, syncedRecord);
    const printed: Record<string, string> = { ...current.printed };
    for (const [date, sig] of Object.entries(signatures)) {
      if (!date || !sig) continue;
      printed[date] = encodePrinted(sig, now);
    }
    const next = sanitizePrintRecord({
      printed,
      lastPrintedAt: now,
      prefs: current.prefs,
      prefsAt: current.prefsAt,
    }) ?? { printed, lastPrintedAt: now };
    writeDurably(`${PRINT_META_PREFIX}${classId}`, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function toSyncedPrintRecord(meta: LocalPrintMeta): SyncedPrintRecord | undefined {
  return sanitizePrintRecord(meta);
}
