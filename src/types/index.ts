import type { AbsencePeriod, AppLocale, Cycle, ScheduleSlot } from './common.js';
export type { AbsencePeriod, AppLocale, Cycle, ScheduleSlot } from './common.js';

export type ContentDirection = 'ltr' | 'rtl';
export type ThemeMode = 'light' | 'dark' | 'system';
export type AppTextSize = 'sm' | 'md' | 'lg' | 'xl';
export type NotebookContentOrigin = 'personal' | 'predefined' | 'imported';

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

export type ElementType = TopLevelType | 'section' | 'subsection' | 'subsubsection' | 'item';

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

export type ClassEvaluationEntry = 'all' | DevoirType | PedagogicalEventType;

export type NotebookCondition = 'good' | 'average' | 'needs_work' | 'missing';
export type OralOutcome = 'mastered' | 'developing' | 'needs_support';
export type HomeworkOutcome = 'given' | 'missing';

export interface Indices {
  chapterIndex: number;
  sectionIndex?: number;
  subsectionIndex?: number;
  subsubsectionIndex?: number;
  itemIndex?: number;
}

export interface LessonItem {
  type: string;
  title?: string;
  number?: string;
  page?: string;
  description?: string;
  content?: string;
  date?: string;
  remark?: string;
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _printLabel?: string;
}

export interface SubSubSection {
  name: string;
  number?: string;
  date?: string;
  remark?: string;
  items?: (LessonItem | EmbeddableTopLevelItem)[];
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _printLabel?: string;
}

export interface SubSection {
  name: string;
  number?: string;
  date?: string;
  remark?: string;
  subsubsections?: SubSubSection[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _printLabel?: string;
}

export interface Section {
  name: string;
  number?: string;
  date?: string;
  remark?: string;
  subsections?: SubSection[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _printLabel?: string;
}

export interface TopLevelItem {
  type: TopLevelType | 'free';
  title: string;
  number?: string;
  page?: string;
  description?: string;
  content?: string;
  date?: string;
  remark?: string;
  continues?: boolean;
  sections?: Section[];
  items?: (LessonItem | EmbeddableTopLevelItem)[];
  _tempId?: string;
  _printContext?: boolean;
  _printHidden?: boolean;
  _printLabel?: string;
}

export type EmbeddableTopLevelItem = TopLevelItem;
export type LessonsData = TopLevelItem[];

export interface ClassInfo {
  id: string;
  name: string;
  subject: string;
  cycle?: Cycle;
  level?: string;
  branch?: string;
  group?: string;
  teacherName?: string;
  color: string;
  createdAt: string;
  metadataUpdatedAt?: string;
  lastOpenedAt?: string;
  courseStartDate?: string;
  contentDirection?: ContentDirection;
  notebookContentOrigin?: NotebookContentOrigin;
}

export interface ClassIdentityDraft {
  name: string;
  subject: string;
  cycle?: Cycle;
  level?: string;
  branch?: string;
  group?: string;
  teacherName?: string;
  color?: string;
  notebookContentOrigin?: NotebookContentOrigin;
}

export interface ClassDraft extends ClassIdentityDraft {
  cycle?: Cycle;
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


export interface ContentNumbering {
  enabled: boolean;
  structureStyle?: 'legacy' | 'decimal' | 'roman';
  badgeStyle?: 'decimal' | 'roman' | 'hierarchical';
  scope?: 'chapter' | 'section' | 'document';
}

export interface ContentDocument {
  source: string;
  updatedAt: string;
}

export interface ClassRoster {
  names: string[];
  updatedAt: string;
  version?: number;
  edit?: {
    id: string;
    baseNames: string[];
    addedNames?: string[];
    removedNames?: string[];
  };
  appliedEdits?: string[];
}

export interface ManualAssessment {
  id: string;
  schoolYear?: string;
  type: DevoirType;
  num: number;
  dateISO: string;
  semestre: 1 | 2;
  note?: boolean;
  dueDateISO?: string;
  correctionDateISO?: string;
  duree?: string;
  document?: ContentDocument;
}

export interface PedagogicalEventStudents {
  names: string[];
  updatedAt: string;
  notebookConditions?: Record<string, NotebookCondition>;
  oralOutcomes?: Record<string, OralOutcome>;
  oralGrades?: Record<string, string>;
}

export interface PedagogicalEvent {
  id: string;
  type: PedagogicalEventType;
  title: string;
  date: string;
  endDate?: string;
  note?: string;
  status: 'planned' | 'done' | 'cancelled';
  createdAt: string;
  document?: ContentDocument;
  students?: PedagogicalEventStudents;
}

export type EvaluationKindKey = DevoirType | PedagogicalEventType;
export type EvaluationDocumentMode = 'off' | 'optional' | 'required';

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

export interface NotificationSettings {
  enabled: boolean;
  pushEnabled: boolean;
  gapThreshold: number;
  inactivityThresholdDays: number;
  quietDuringVacations: boolean;
  sessionVibration: boolean;
  sessionEndReminderEnabled: boolean;
  sessionReminderMinutes: number;
  sessionReminderTimingVersion: number;
  missingDateReminderEnabled: boolean;
  missingDateReminderMinutes: number;
}

export interface AssessmentAbsenceRecord {
  names: string[];
  updatedAt: string;
}

export interface AssessmentParticipantsRecord {
  names: string[];
  updatedAt: string;
  oralOutcomes?: Record<string, OralOutcome>;
  oralGrades?: Record<string, string>;
  homeworkOutcomes?: Record<string, HomeworkOutcome>;
}

export interface SessionRemarkOverride {
  text?: string;
  hidden?: boolean;
}

export interface PrintHistoryRecord {
  printed: Record<string, string>;
  lastPrintedAt?: string;
  prefs?: {
    textSize: 's' | 'm' | 'l';
    lineSpacing: 'compact' | 'normal' | 'aere';
    pageNumbers: boolean;
    colorContent?: boolean;
    headerMode: 'first' | 'all' | 'none';
  };
  prefsAt?: string;
}

export interface AppConfig {
  theme?: ThemeMode;
  appTextSize?: AppTextSize;
  applicationLocale?: AppLocale;
  establishmentName: string;
  defaultTeacherName: string;
  teacherPhone?: string;
  academyRegion?: string;
  educationProvince?: string;
  schoolYearStart?: string;
  printShowDescriptions: boolean;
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
  showGettingStarted?: boolean;
  schedules?: ClassSchedule[];
  timetable?: TimetableEntry[];
  dashboardClassOrder?: string[];
  timetableClock?: TimetableClockPolicy;
  evaluationPolicy?: EvaluationPolicy;
  notificationSettings?: NotificationSettings;
  notificationDismissals?: Record<string, Record<string, string>>;
  absences?: AbsencePeriod[];
  absenceRemarks?: Record<string, Record<string, string>>;
  assessmentDates?: Record<string, Record<string, string>>;
  assessmentAbsences?: Record<string, Record<string, AssessmentAbsenceRecord>>;
  assessmentDocuments?: Record<string, Record<string, ContentDocument>>;
  assessmentParticipants?: Record<string, Record<string, AssessmentParticipantsRecord>>;
  classRosters?: Record<string, ClassRoster>;
  pedagogicalEvents?: Record<string, PedagogicalEvent[]>;
  manualAssessments?: Record<string, ManualAssessment[]>;
  removedAssessments?: Record<string, string[]>;
  assessmentOrder?: Record<string, string[]>;
  sessionRemarkOverrides?: Record<string, Record<string, SessionRemarkOverride>>;
  printHistory?: Record<string, PrintHistoryRecord>;
}

export type {
  AdminMessage,
  ClassSnapshot,
  TeacherRequestDraft,
  TeacherSnapshot,
} from './account.js';
