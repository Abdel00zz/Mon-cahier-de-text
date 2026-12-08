export type AppLocale = 'fr' | 'ar' | 'en';
export type ContentDirection = 'ltr' | 'rtl';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemePalette = 'ardoise' | 'minerale' | 'manuscrit' | 'nuit' | 'epure' | 'revision';
export type FontPreset = 'inter-fira' | 'fira-humanist' | 'jakarta-dm' | 'outfit-manrope' | 'editorial-serif' | 'geist-system';
export type AppTextSize = 'sm' | 'md' | 'lg' | 'xl';
export type Cycle = 'college' | 'lycee' | 'prepa';

export type TopLevelType =
  | 'chapter'
  | 'evaluation_diagnostic'
  | 'devoir_maison'
  | 'controle_continu'
  | 'controle_court'
  | 'controle_global'
  | 'oral'
  | 'correction_devoir_maison'
  | 'correction_controle_continu'
  | 'examen_blanc'
  | 'olympiade'
  | 'concours'
  | 'colle';

export type ElementType = 'chapter' | 'section' | 'subsection' | 'subsubsection' | 'item' | TopLevelType;

export interface Indices {
  chapterIndex: number;
  sectionIndex?: number;
  subsectionIndex?: number;
  subsubsectionIndex?: number;
  itemIndex?: number;
}

export interface NotebookNodeMeta {
  id?: string;
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _starterDiagnostic?: boolean;
  _continuationOf?: string;
  date?: string;
  remark?: string;
  number?: string;
  page?: string;
  title?: string;
  name?: string;
  description?: string;
  content?: string;
  isFree?: boolean;
  free?: boolean;
  evaluationId?: string;
  eventId?: string;
  documentId?: string;
  homeworkId?: string;
  assessmentId?: string;
  semestre?: 1 | 2;
  num?: number;
}

export interface LessonItem extends NotebookNodeMeta {
  type: string;
}

export interface EmbeddableTopLevelItem extends NotebookNodeMeta {
  type: TopLevelType;
  sections?: Section[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
}

export interface SubSubSection extends NotebookNodeMeta {
  items?: (LessonItem | EmbeddableTopLevelItem)[];
}

export interface SubSection extends NotebookNodeMeta {
  subsubsections?: SubSubSection[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
}

export interface Section extends NotebookNodeMeta {
  subsections?: SubSection[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
}

export interface TopLevelItem extends NotebookNodeMeta {
  type: TopLevelType | 'free';
  title: string;
  continues?: boolean;
  sections?: Section[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
}

export type LessonsData = TopLevelItem[];

export type NotebookContentOrigin = 'personal' | 'predefined' | 'imported';

export interface ClassInfo {
  id: string;
  name: string;
  subject: string;
  cycle?: Cycle;
  teacherName?: string;
  color: string;
  createdAt: string;
  metadataUpdatedAt?: string;
  lastOpenedAt?: string;
  courseStartDate?: string;
  level?: string;
  group?: string;
  branch?: string;
  notebookContentOrigin?: NotebookContentOrigin;
}

export interface ClassDraft {
  name: string;
  subject: string;
  cycle?: Cycle;
  teacherName?: string;
  color?: string;
  level?: string;
  group?: string;
  branch?: string;
}

export interface ClassIdentityDraft {
  name: string;
  subject: string;
  cycle?: Cycle;
  color?: string;
  level?: string;
  group?: string;
  branch?: string;
}

export interface ScheduleSlot {
  weekday: number;
  sessions?: number;
  startSlot?: number;
  endSlot?: number;
  room?: string;
}

export interface ClassSchedule {
  classId: string;
  slots: ScheduleSlot[];
}

export interface TimetableEntry {
  day: number;
  slot: number;
  classId: string;
  room?: string;
}

export type TimetableSlot = TimetableEntry;

export interface TimetableClockPolicy {
  offsetMinutes: number;
  version: number;
  updatedAt: string | null;
}

export interface TimetableClockAssignment {
  offsetMinutes: number | null;
  version: number;
  updatedAt: string | null;
}

export interface AbsencePeriod {
  debut: string;
  fin: string;
  motif?: string;
}

export interface ContentNumbering {
  enabled: boolean;
  structureStyle?: 'legacy' | 'decimal' | 'roman';
  badgeStyle?: 'decimal' | 'roman' | 'hierarchical';
  scope?: 'chapter' | 'section' | 'document';
}

export interface ContentDocument {
  source: string;
  updatedAt: string;
  title?: string;
  subtitle?: string;
}

export type DevoirType =
  | 'controle'
  | 'controle_court'
  | 'controle_global'
  | 'oral'
  | 'maison'
  | 'colle';

export type PedagogicalEventType =
  | 'evaluation_diagnostic'
  | 'olympiade'
  | 'concours'
  | 'soutien'
  | 'remediation'
  | 'examen_blanc'
  | 'rattrapage'
  | 'controle_cahiers'
  | 'correction_controle_continu'
  | 'autre';

export type EvaluationKindKey = DevoirType | PedagogicalEventType;
export type ClassEvaluationEntry = 'all' | EvaluationKindKey;
export type EvaluationDocumentMode = 'required' | 'optional' | 'off';

export interface EvaluationKindPolicy {
  transmit: boolean;
  continuous: boolean;
  document: EvaluationDocumentMode;
  students: boolean;
  feedback: boolean;
  grades: boolean;
  absences: boolean;
  correction: boolean;
}

export type EvaluationKindOverrides = Partial<Record<EvaluationKindKey, Partial<EvaluationKindPolicy>>>;

export interface EvaluationPolicy {
  kinds: EvaluationKindOverrides;
  version: number;
  updatedAt: string | null;
}

export type EvaluationPolicyAssignment = EvaluationPolicy;

export type NotebookCondition = 'good' | 'average' | 'needs_work' | 'missing';
export type OralOutcome = 'mastered' | 'developing' | 'needs_support';
export type HomeworkOutcome = 'given' | 'submitted' | 'late' | 'missing' | 'not_submitted' | 'excused';

export interface ClassRosterEdit {
  id: string;
  baseNames: string[];
  addedNames?: string[];
  removedNames?: string[];
}

export interface ClassRoster {
  names: string[];
  version?: number;
  updatedAt: string;
  edit?: ClassRosterEdit;
  appliedEdits?: string[];
}

export interface AssessmentAbsenceRecord {
  names: string[];
  updatedAt: string;
}

export interface AssessmentParticipantState {
  names: string[];
  oralOutcomes?: Record<string, OralOutcome>;
  oralGrades?: Record<string, string>;
  homeworkOutcomes?: Record<string, HomeworkOutcome>;
  notebookConditions?: Record<string, NotebookCondition>;
  outcomes?: Record<string, OralOutcome | HomeworkOutcome | string>;
  grades?: Record<string, number | string>;
  notes?: Record<string, string>;
  updatedAt: string;
}

export interface PedagogicalEvent {
  id: string;
  type: PedagogicalEventType;
  title: string;
  date: string;
  endDate?: string;
  note?: string;
  notes?: string;
  status?: 'planned' | 'done' | 'cancelled' | string;
  createdAt?: string;
  updatedAt?: string;
  semestre?: 1 | 2;
  document?: ContentDocument;
  students?: AssessmentParticipantState;
  [key: string]: unknown;
}

export interface ManualAssessment {
  id: string;
  type: DevoirType;
  num: number;
  semestre: 1 | 2;
  schoolYear?: string;
  dateISO: string;
  dueDateISO?: string;
  correctionDateISO?: string;
  duree?: string;
  note?: boolean;
  title?: string;
  label?: string;
  notes?: string;
  [key: string]: unknown;
}

export interface SessionRemarkOverride {
  text?: string;
  hidden?: boolean;
}

export interface NotificationSettings {
  enabled: boolean;
  pushEnabled?: boolean;
  morningBriefing?: boolean;
  sessionReminders?: boolean;
  gapThreshold?: number;
  inactivityThresholdDays?: number;
  quietDuringVacations?: boolean;
  sessionVibration?: boolean;
  sessionEndReminderEnabled?: boolean;
  sessionReminderMinutes?: number;
  sessionReminderTimingVersion?: number;
  missingDateReminderEnabled?: boolean;
  missingDateReminderMinutes?: number;
  [key: string]: unknown;
}

export interface PrintPrefs {
  textSize: 's' | 'm' | 'l';
  lineSpacing: 'compact' | 'normal' | 'aere';
  pageNumbers: boolean;
  colorContent: boolean;
  headerMode: 'first' | 'all' | 'none';
}

export interface PrintHistoryRecord {
  printedDates?: string[];
  lastPrintedAt?: string | null;
  signatures?: Record<string, string>;
  prefs?: PrintPrefs;
}

export interface AppConfig {
  establishmentName: string;
  defaultTeacherName: string;
  teacherPhone?: string;
  academyRegion?: string;
  educationProvince?: string;
  printShowDescriptions?: boolean;
  screenDescriptionMode?: 'all' | 'none' | 'custom';
  screenDescriptionTypes?: string[];
  printDescriptionMode?: 'all' | 'none' | 'custom';
  printDescriptionTypes?: string[];
  contentNumbering?: ContentNumbering;
  selectedCycles?: Cycle[];
  selectedSubjects?: string[];
  showAllCycles?: boolean;
  showAllSubjects?: boolean;
  hasCompletedWelcome?: boolean;
  hasCompletedOnboarding?: boolean;
  hideAssessmentNotice?: boolean;
  schedules?: ClassSchedule[];
  timetable?: TimetableEntry[];
  dashboardClassOrder?: string[];
  timetableClock?: TimetableClockPolicy;
  evaluationPolicy?: EvaluationPolicy;
  notificationSettings?: NotificationSettings;
  notificationDismissals?: Record<string, string>;
  absences?: AbsencePeriod[];
  absenceRemarks?: Record<string, Record<string, string>>;
  assessmentDates?: Record<string, Record<string, string>>;
  assessmentAbsences?: Record<string, Record<string, AssessmentAbsenceRecord>>;
  assessmentDocuments?: Record<string, Record<string, ContentDocument>>;
  assessmentParticipants?: Record<string, Record<string, AssessmentParticipantState>>;
  classRosters?: Record<string, ClassRoster>;
  pedagogicalEvents?: Record<string, PedagogicalEvent[]>;
  pedagogicalActivities?: Record<string, PedagogicalEvent[]>;
  manualAssessments?: Record<string, ManualAssessment[]>;
  removedAssessments?: Record<string, string[]>;
  assessmentOrder?: Record<string, string[]>;
  sessionRemarkOverrides?: Record<string, Record<string, SessionRemarkOverride>>;
  printHistory?: Record<string, PrintHistoryRecord>;
  schoolYearStart?: string;
  theme?: ThemeMode;
  palette?: ThemePalette;
  fontPreset?: FontPreset;
  appTextSize?: AppTextSize;
  applicationLocale?: AppLocale;
  [key: string]: unknown;
}

export interface ClassSnapshot {
  id: string;
  name: string;
  subject: string;
  cycle?: Cycle;
  totalItems: number;
  plannedCount: number;
  completionRate: number;
  sessionsCount: number;
  lastDate: string | null;
  weekdays: number[];
  sessionsPerWeek: number;
  scheduleSlots?: ScheduleSlot[];
  updatedAt?: string;
  expectedSessions?: number;
  gap?: number;
  [key: string]: unknown;
}

export interface TeacherSnapshot {
  phone: string;
  contactPhone?: string;
  id?: string;
  nom?: string;
  prenom?: string;
  displayName?: string;
  email?: string;
  establishmentName?: string;
  schoolYearStart?: string;
  notifyPrefs?: Partial<NotificationSettings>;
  notificationSettings?: Pick<NotificationSettings, 'gapThreshold' | 'inactivityThresholdDays'>;
  absences?: AbsencePeriod[];
  subjects?: string[];
  classes: ClassSnapshot[];
  lastSyncAt: string | null;
  locale?: AppLocale;
  blocked?: boolean;
  pendingMessages?: number;
  pendingRequests?: number;
  lastMessageAt?: string | null;
  [key: string]: unknown;
}

export interface AdminMessage {
  id: string;
  title?: string;
  body: string;
  createdAt: string;
  sender?: 'admin' | 'teacher';
  acknowledgedAt?: string;
  answeredAt?: string;
  replyTo?: string;
  replyToId?: string;
  requestKind?: 'help' | string;
  classId?: string;
  className?: string;
  category?: string;
  event?: 'whatsapp-contact' | string;
  [key: string]: unknown;
}

export interface TeacherRequestDraft {
  requestId: string;
  kind: 'help';
  title?: string;
  body: string;
  classId?: string;
  className?: string;
  category?: string;
  replyTo?: string;
  replyToId?: string;
}
