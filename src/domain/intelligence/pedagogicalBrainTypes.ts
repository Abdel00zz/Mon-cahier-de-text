import type { AppConfig, ClassInfo, LessonsData } from '../../types';
import type { HolidayCalendar } from '../calendar/calendar';
import type { NotebookAdvice } from './notebookAdvisor';
import type { FollowupClass, FollowupConfig, NotebookFollowup } from '../assistant/notebookFollowup';
import type { EvaluationConflict } from '../evaluations/evaluationConflicts';
import type { ProgressionForecast } from './progressionForecast';

/** Chevauchements de planification (voir planningConflicts). */
export type PlanningConflictKind = 'timetable-overlap' | 'assessment-unavailable' | 'session-unavailable';

export interface PlanningClassConflict {
  classInfo: Pick<ClassInfo, 'id' | 'name'>;
  kind: PlanningConflictKind;
  count: number;
  /** Première date concernée (devoir ou séance). */
  sampleDate?: string;
  /** Classe placée sur le même créneau. */
  otherClassName?: string;
}

export interface NotebookClassFollowup { classInfo: FollowupClass; followup: NotebookFollowup }

export interface NotebookClassIssue {
  classInfo: Pick<ClassInfo, 'id' | 'name'>;
  advices: NotebookAdvice[];
  topAdvice: NotebookAdvice;
}

export interface EvaluationClassConflict {
  classInfo: Pick<ClassInfo, 'id' | 'name'>;
  conflictCount: number;
  topConflictKind: EvaluationConflict['kind'];
  sampleLabel?: string;
}

export interface RosterClassIssue {
  classInfo: Pick<ClassInfo, 'id' | 'name'>;
  missingCount: number;
  reason: 'missing-roster' | 'unmerged-names';
}

export type PedagogicalBrainConfig = Pick<AppConfig, 'timetable' | 'schedules'> &
  FollowupConfig &
  Partial<Pick<AppConfig, 'assessmentDates' | 'manualAssessments' | 'removedAssessments' | 'pedagogicalEvents' | 'assessmentParticipants' | 'assessmentAbsences' | 'classRosters' | 'evaluationPolicy' | 'timetableClock'>>;

export interface PedagogicalDiagnosis {
  /** Le type de besoin ou d'état pédagogique prioritaire */
  step: 'create' | 'schedule' | 'active-session' | 'notebook-issue' | 'evaluation-conflict' | 'planning-conflict' | 'roster-incomplete' | 'notebook-empty' | 'notebook-unavailable' | 'notebook-followup' | 'progression-forecast' | 'checking' | 'ready';
  /** Classe ciblée par l'action */
  targetClass?: Pick<ClassInfo, 'id' | 'name'>;
  /** Nombre total de points nécessitant attention */
  problemCount: number;
  /** Détails sur les classes sans horaires */
  unscheduledClasses: Pick<ClassInfo, 'id' | 'name'>[];
  /** Détails sur les cahiers encore vierges */
  emptyNotebookClasses: Pick<ClassInfo, 'id' | 'name'>[];
  /** Détails sur les anomalies détectées par le conseiller de cahier */
  notebookIssues: NotebookClassIssue[];
  /** Détails sur les conflits de dates ou de numéros d'évaluation */
  evaluationConflicts?: EvaluationClassConflict[];
  /** Chevauchements de planification : créneaux partagés, devoirs ou séances un jour sans cours possible. */
  planningConflicts?: PlanningClassConflict[];
  /** Détails sur les listes d'élèves manquantes ou incomplètes */
  incompleteRosterClasses?: RosterClassIssue[];
  notebookFollowups?: NotebookClassFollowup[];
  /** Classes dont le rythme actuel ne suffit pas à finir le programme avant la fin des cours. */
  progressionForecasts?: ProgressionForecast[];
  /** Rythme mesuré de chaque classe suivie (en retard ou non) : le bilan du robot quand tout va bien. */
  paceForecasts?: ProgressionForecast[];
  unreadableNotebookClasses?: Pick<ClassInfo, 'id' | 'name'>[];
  /** Classe actuellement en séance */
  activeSessionClass?: Pick<ClassInfo, 'id' | 'name'>;
}

export interface PedagogicalBrainOptions {
  classes: readonly FollowupClass[];
  config: PedagogicalBrainConfig;
  preferredClassId?: string;
  activeSessionClassIds?: readonly string[];
  readLessons?: (classId: string) => LessonsData;
  notebooksLoading?: boolean;
  /** Explicit clock keeps temporal diagnostics deterministic for all callers. */
  today?: string;
  calendar?: HolidayCalendar;
  /** The central assistant scans all local notebooks even when a live session takes display priority. */
  inspectDuringSession?: boolean;
}
