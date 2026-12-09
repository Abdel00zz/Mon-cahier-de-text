/**
 * Historique d'impression partagé entre les appareils d'un enseignant.
 *
 * Chaque appareil garde sa mémoire locale (`printMeta_v1_<classe>`) ; cette
 * forme compacte voyage avec les réglages synchronisés pour qu'une séance
 * imprimée sur la tablette ne soit pas proposée comme « nouvelle » sur le
 * téléphone, et que les réglages de mise en page suivent l'enseignant.
 *
 * Fusion sans perte, commutative et idempotente : pour chaque séance, la
 * confirmation la plus récente l'emporte (une correction réimprimée remplace
 * l'ancienne signature) ; pour les préférences, le dernier réglage gagne.
 * Module pur : partagé par le client et l'API.
 */

/** Dernières préférences de mise en page choisies pour l'impression d'une classe. */
export interface PrintPrefs {
    textSize: 's' | 'm' | 'l' | 'xl';
    lineSpacing: 'compact' | 'normal' | 'aere';
    pageNumbers: boolean;
    colorContent?: boolean;
    /** en-tête administratif : première page, toutes les pages ou masqué */
    headerMode: 'first' | 'all' | 'none';
}

export interface SyncedPrintRecord {
    /** séance (AAAA-MM-JJ ou texte libre) → « signature@secondes-base36 » */
    printed: Record<string, string>;
    lastPrintedAt?: string;
    prefs?: PrintPrefs;
    prefsAt?: string;
}

export type PrintHistory = Record<string, SyncedPrintRecord>;

const SIGNATURE = /^[a-f0-9]{16}$/;
const MAX_DATES_PER_CLASS = 2000;
const MAX_KEY_LENGTH = 80;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const encodePrinted = (signature: string, at: string | number): string => {
    const ms = typeof at === 'number' ? at : Date.parse(at);
    const seconds = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
    return `${signature}@${seconds.toString(36)}`;
};

export const decodePrinted = (value: unknown): { signature: string; at: number } | null => {
    if (typeof value !== 'string') return null;
    const [signature, stamp = '0'] = value.split('@');
    if (!SIGNATURE.test(signature) || !/^[0-9a-z]{0,10}$/.test(stamp)) return null;
    return { signature, at: (parseInt(stamp || '0', 36) || 0) * 1000 };
};

const isTimestamp = (value: unknown): value is string => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));

export const normalizePrintPrefs = (value: unknown): PrintPrefs | undefined => {
    if (typeof value !== 'object' || value === null) return undefined;
    const prefs = value as Partial<PrintPrefs>;
    if (typeof prefs.pageNumbers !== 'boolean') return undefined;
    const textSize = prefs.textSize === 's' || prefs.textSize === 'l' || prefs.textSize === 'xl' ? prefs.textSize : 'm';
    const lineSpacing = prefs.lineSpacing === 'compact' || prefs.lineSpacing === 'aere' ? prefs.lineSpacing : 'normal';
    const headerMode = prefs.headerMode === 'all' || prefs.headerMode === 'none' ? prefs.headerMode : 'first';
    return { textSize, lineSpacing, pageNumbers: prefs.pageNumbers, headerMode,
        ...(typeof prefs.colorContent === 'boolean' ? { colorContent: prefs.colorContent } : {}) };
};

/** Nettoie une entrée reçue (réseau, stockage) ; `undefined` si rien d'exploitable. */
export const sanitizePrintRecord = (value: unknown): SyncedPrintRecord | undefined => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    const printed: Record<string, string> = {};
    if (raw.printed && typeof raw.printed === 'object' && !Array.isArray(raw.printed)) {
        const entries = Object.entries(raw.printed as Record<string, unknown>)
            .filter(([date, entry]) => date.trim() && date.length <= MAX_KEY_LENGTH && !UNSAFE_KEYS.has(date) && decodePrinted(entry))
            // Au-delà du plafond, on garde les confirmations les plus récentes.
            .sort(([, a], [, b]) => decodePrinted(b)!.at - decodePrinted(a)!.at)
            .slice(0, MAX_DATES_PER_CLASS);
        for (const [date, entry] of entries) printed[date] = entry as string;
    }
    const prefs = normalizePrintPrefs(raw.prefs);
    const record: SyncedPrintRecord = { printed };
    if (isTimestamp(raw.lastPrintedAt)) record.lastPrintedAt = raw.lastPrintedAt;
    if (prefs) {
        record.prefs = prefs;
        if (isTimestamp(raw.prefsAt)) record.prefsAt = raw.prefsAt;
    }
    return Object.keys(printed).length > 0 || record.prefs || record.lastPrintedAt ? record : undefined;
};

const later = (a?: string, b?: string): string | undefined => {
    if (!a) return b;
    if (!b) return a;
    return Date.parse(b) > Date.parse(a) ? b : a;
};

/** Fusion de deux mémoires d'une même classe. */
export const mergePrintRecord = (left?: SyncedPrintRecord, right?: SyncedPrintRecord): SyncedPrintRecord | undefined => {
    const a = sanitizePrintRecord(left);
    const b = sanitizePrintRecord(right);
    if (!a) return b;
    if (!b) return a;
    const printed: Record<string, string> = { ...a.printed };
    for (const [date, entry] of Object.entries(b.printed)) {
        const current = decodePrinted(printed[date]);
        const incoming = decodePrinted(entry)!;
        // Même instant : ordre lexical pour rester déterministe quel que soit le sens de fusion.
        if (!current || incoming.at > current.at || (incoming.at === current.at && entry > printed[date])) printed[date] = entry;
    }
    const prefsFromB = Boolean(b.prefs) && (!a.prefs || Date.parse(b.prefsAt ?? '') > Date.parse(a.prefsAt ?? '')
        || (!a.prefsAt && !b.prefsAt && JSON.stringify(b.prefs) > JSON.stringify(a.prefs)));
    const prefsSource = prefsFromB ? b : a;
    return sanitizePrintRecord({
        printed,
        lastPrintedAt: later(a.lastPrintedAt, b.lastPrintedAt),
        prefs: prefsSource.prefs,
        prefsAt: prefsSource.prefsAt,
    });
};

/**
 * Fusion des historiques de toutes les classes. `allowedClassIds` écarte les
 * classes inconnues (supprimées ou étrangères au compte) au lieu d'échouer.
 */
export const mergePrintHistory = (left: unknown, right: unknown, allowedClassIds?: ReadonlySet<string>): PrintHistory | undefined => {
    const asRecord = (value: unknown): Record<string, unknown> =>
        value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const a = asRecord(left);
    const b = asRecord(right);
    if (left === undefined && right === undefined) return undefined;
    const out: PrintHistory = {};
    for (const classId of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (UNSAFE_KEYS.has(classId) || classId.length > 120) continue;
        if (allowedClassIds && !allowedClassIds.has(classId)) continue;
        const merged = mergePrintRecord(a[classId] as SyncedPrintRecord | undefined, b[classId] as SyncedPrintRecord | undefined);
        if (merged) out[classId] = merged;
    }
    return out;
};
