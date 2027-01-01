import type { AppConfig, AdminMessage, ClassInfo, ClassSchedule, ContentDirection, ContentDocument, Cycle, LessonsData, TeacherSnapshot, TimetableClockAssignment, TimetableClockPolicy } from '../types';
import type { AdminActivityDocument } from '../domain/evaluations/adminDocuments';
import type { AdminAuditEntry } from '../domain/admin/auditLog';
import type { ClassRoster, EvaluationKindOverrides, EvaluationPolicy, EvaluationPolicyAssignment } from '../types';
import type { HolidayCalendar } from '../domain/calendar/calendar';
import type { OfficialStudentEventsFile } from '../domain/evaluations/officialStudentEvents';
import { requestSyncJson, SyncRequestError } from '../infrastructure/sync/syncTransport';

export interface TeacherDetail {
    user: { id?: string; phone: string; email?: string; nom: string; prenom: string; createdAt: string; lastSyncAt: string | null; blocked?: boolean } | null;
    classes: ClassInfo[];
    schedules: ClassSchedule[];
    classMeta: Record<string, { updatedAt: string }>;
    snapshot: TeacherSnapshot | null;
    assessmentDates: Record<string, Record<string, string>>;
    classRosters?: Record<string, ClassRoster>;
    /** Documents rédigés par le professeur : classe → devoir → source. */
    documents: Record<string, Record<string, ContentDocument>>;
    /** Activités pédagogiques, avec leur document et le nombre d'élèves consignés. */
    activities: Record<string, AdminActivityDocument[]>;
    /** Sous-ensemble d'AppConfig nécessaire à l'impression d'un cahier par la direction. */
    printSettings: TeacherPrintSettings | null;
    /** Politique du contrôle continu appliquée à ce compte (générale + écarts propres). */
    evaluationPolicy?: EvaluationPolicy;
    adminMessages: AdminMessage[];
}

/**
 * Activité telle que la direction la relit : sans les noms des élèves, et avec
 * le document quand le professeur en a rédigé un. Lecture seule.
 */
export type { AdminActivityDocument };

export interface TeacherPrintSettings extends Pick<AppConfig, 'absences' | 'timetable' | 'timetableClock' | 'contentNumbering' | 'sessionRemarkOverrides' | 'assessmentDates' | 'manualAssessments' | 'removedAssessments'> {
    establishmentName?: string;
    defaultTeacherName?: string;
    academyRegion?: string;
    educationProvince?: string;
    schoolYearStart?: string;
    printDescriptionMode?: 'all' | 'none' | 'custom';
    printDescriptionTypes?: string[];
}

/** Données de pilotage réservées à la vue d'ensemble administrative. */
export type AdminTeacherSummary = TeacherSnapshot & {
    contactPhone?: string;
    email?: string;
    blocked: boolean;
    pendingMessages: number;
    pendingRequests?: number;
    lastMessageAt: string | null;
};

export class AdminApiError extends Error {
    constructor(message: string, public status: number) { super(message); }
}

const expiryListeners = new Set<() => void>();
/** Une action a été refusée faute de session : l'écran ouvert propose de se reconnecter sur place. */
export const onAdminSessionExpired = (listener: () => void): (() => void) => {
    expiryListeners.add(listener);
    return () => { expiryListeners.delete(listener); };
};

const request = async (input: string, init?: RequestInit, isLogin = false) => {
    try { return await requestSyncJson<any>(input, { credentials: 'same-origin', ...init }, 15_000); }
    catch (error) {
        if (error instanceof SyncRequestError) {
            if (error.status === 401 && !isLogin) expiryListeners.forEach(listener => listener());
            throw new AdminApiError(error.message, error.status);
        }
        throw error;
    }
};

export const adminLogin = (code: string): Promise<void> =>
    request('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', code }),
    }, true).then(() => undefined);

export const adminLogout = (): Promise<void> =>
    request('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
    }).then(() => undefined);

export type AdminOverview =
    | { unchanged: true; etag: string }
    | { unchanged?: false; teachers: AdminTeacherSummary[]; etag: string | null };

/**
 * `since` : empreinte de la liste déjà affichée. Si rien n'a changé, le serveur répond
 * `{ unchanged: true }` (quelques octets) et l'interface ne redessine rien.
 */
export const fetchOverview = async (signal?: AbortSignal, since?: string | null): Promise<AdminOverview> => {
    const data = await request(`/api/admin?action=overview${since ? `&since=${encodeURIComponent(since)}` : ''}`, { signal });
    if (data?.unchanged === true && typeof data.etag === 'string') return { unchanged: true, etag: data.etag };
    // validation de frontière : une réponse inattendue (proxy, dev sans API,
    // hash corrompu) ne doit jamais propager `undefined` dans l'interface
    if (!Array.isArray(data?.teachers)) {
        throw new Error('Réponse du serveur invalide (vue d\'ensemble indisponible).');
    }
    return { teachers: data.teachers as AdminTeacherSummary[], etag: typeof data.etag === 'string' ? data.etag : null };
};

/** Journal des écritures de la console (les plus récentes d'abord). */
export const fetchAdminAudit = async (signal?: AbortSignal): Promise<AdminAuditEntry[]> => {
    const data = await request('/api/admin?action=audit', { signal });
    return Array.isArray(data?.entries) ? data.entries as AdminAuditEntry[] : [];
};

export const fetchTeacher = (phone: string): Promise<TeacherDetail> =>
    request(`/api/admin?action=teacher&phone=${encodeURIComponent(phone)}`);

/** Accusés de réception, chargé séparément de la fiche complète du professeur. */
export const fetchTeacherMessages = async (phone: string, signal?: AbortSignal): Promise<AdminMessage[]> => {
    const data = await request(`/api/admin?action=messages&phone=${encodeURIComponent(phone)}`, { signal });
    return Array.isArray(data?.adminMessages) ? data.adminMessages as AdminMessage[] : [];
};

/** Cahier complet d'une classe (lecture seule), inspection des chapitres. */
export const fetchClassLessons = (
    phone: string,
    classId: string,
): Promise<{ lessonsData: LessonsData; contentDirection?: ContentDirection; updatedAt: string }> =>
    request(`/api/admin?action=lessons&phone=${encodeURIComponent(phone)}&classId=${encodeURIComponent(classId)}`);

const postAdmin = (payload: Record<string, unknown>) =>
    request('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

/** Bloque/débloque le compte : la connexion est refusée tant que bloqué. */
export const blockTeacher = (phone: string, blocked: boolean): Promise<{ ok: boolean; blocked: boolean }> =>
    postAdmin({ action: 'blockTeacher', phone, blocked });

/** Suppression définitive du compte et de toutes ses données cloud. */
export const deleteTeacher = (phone: string): Promise<{ ok: boolean; deletedClasses: number }> =>
    postAdmin({ action: 'deleteTeacher', phone });

type ManagedClassInput = {
    id?: string;
    name: string;
    subject: string;
    cycle: Cycle;
    level?: string;
    branch?: string;
    group?: string;
};

/** Crée ou met à jour une classe, attribuée uniquement au professeur sélectionné. */
export const upsertTeacherClass = (
    phone: string,
    classInfo: ManagedClassInput,
): Promise<{ ok: boolean; classInfo: ClassInfo; created: boolean }> =>
    postAdmin({ action: 'upsertTeacherClass', phone, classInfo });

/** Supprime la classe et son cahier cloud, y compris sur les appareils hors ligne. */
export const deleteTeacherClass = (phone: string, classId: string): Promise<{ ok: boolean; classId: string }> =>
    postAdmin({ action: 'deleteTeacherClass', phone, classId });

export const saveClassRoster = (phone: string, classId: string, studentNames: string[], expectedRosterVersion: number): Promise<{ ok: boolean; classId: string; roster: ClassRoster }> =>
    postAdmin({ action: 'saveClassRoster', phone, classId, studentNames, expectedRosterVersion });

export interface ClassLessonsImportResult {
    ok: boolean;
    classId: string;
    mode: 'replace' | 'append';
    importedTopLevel: number;
    importedItems: number;
    totalTopLevel: number;
    contentDirection: ContentDirection;
    updatedAt: string;
}

/** Importe un contenu normalisé dans la seule classe sélectionnée. */
export const importClassLessons = (
    phone: string,
    classId: string,
    lessonsPayload: unknown,
    importMode: 'replace' | 'append',
    expectedUpdatedAt: string | null,
): Promise<ClassLessonsImportResult> =>
    postAdmin({
        action: 'importClassLessons',
        phone,
        classId,
        lessonsPayload,
        importMode,
        expectedUpdatedAt,
    });

/** Notification push directe vers le(s) téléphone(s) de l'enseignant. */
export const notifyTeacher = (phone: string, message: string, title?: string, replyTo?: string): Promise<{ ok: boolean; sent: number; message: AdminMessage }> =>
    postAdmin({ action: 'notifyTeacher', phone, message, title, replyTo });

export const fetchAdminCalendar = (): Promise<{ calendar: HolidayCalendar }> =>
    request('/api/admin?action=calendar');

export const saveAdminCalendar = (calendar: HolidayCalendar): Promise<{ ok: boolean; calendar: HolidayCalendar }> =>
    postAdmin({ action: 'saveCalendar', calendar });

export interface AdminTimetableClockState {
    timetableClock: TimetableClockPolicy;
    globalTimetableClock: TimetableClockPolicy;
    assignment: TimetableClockAssignment | null;
}

export const fetchAdminTimetableClock = (phone?: string): Promise<AdminTimetableClockState> =>
    request(`/api/admin?action=timetableClock${phone ? `&phone=${encodeURIComponent(phone)}` : ''}`);

export const saveAdminTimetableClock = (
    offsetMinutes: number | null,
    expectedVersion: number,
    phone?: string,
): Promise<{ ok: boolean } & AdminTimetableClockState> =>
    postAdmin({
        action: 'saveTimetableClock',
        ...(offsetMinutes === null ? { inheritGlobalTimetableClock: true } : { timetableClockOffsetMinutes: offsetMinutes }),
        expectedTimetableClockVersion: expectedVersion,
        ...(phone ? { phone } : {}),
    });

export interface AdminEvaluationPolicyState {
    /** Politique effective : pour un compte, la générale + ses écarts. */
    evaluationPolicy: EvaluationPolicy;
    globalEvaluationPolicy: EvaluationPolicy;
    assignment: EvaluationPolicyAssignment | null;
}

export const fetchAdminEvaluationPolicy = (phone?: string): Promise<AdminEvaluationPolicyState> =>
    request(`/api/admin?action=evaluationPolicy${phone ? `&phone=${encodeURIComponent(phone)}` : ''}`);

/** Publie les ÉCARTS aux défauts (général) ou à la politique générale (compte). */
export const saveAdminEvaluationPolicy = (
    kinds: EvaluationKindOverrides,
    expectedVersion: number,
    phone?: string,
): Promise<{ ok: boolean } & AdminEvaluationPolicyState> =>
    postAdmin({
        action: 'saveEvaluationPolicy',
        evaluationPolicyKinds: kinds,
        expectedEvaluationPolicyVersion: expectedVersion,
        ...(phone ? { phone } : {}),
    });

export const fetchAdminOfficialEvents = (): Promise<{ officialEvents: OfficialStudentEventsFile }> =>
    request('/api/admin?action=officialEvents');

export const saveAdminOfficialEvents = (
    officialEvents: OfficialStudentEventsFile,
): Promise<{ ok: boolean; officialEvents: OfficialStudentEventsFile }> =>
    postAdmin({ action: 'saveOfficialEvents', officialEvents });

export const saveAssessmentDate = (
    phone: string,
    classId: string,
    assessmentId: string,
    date: string,
): Promise<{ ok: boolean; assessmentDates: Record<string, Record<string, string>> }> =>
    postAdmin({ action: 'saveAssessmentDate', phone, classId, assessmentId, date });
