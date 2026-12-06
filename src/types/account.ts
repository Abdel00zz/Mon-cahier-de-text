import type { AbsencePeriod, AppLocale, Cycle, ScheduleSlot } from './common.js';

export interface AdminMessage {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  acknowledgedAt?: string;
  answeredAt?: string;
  sender?: 'admin' | 'teacher';
  event?: 'whatsapp-contact';
  requestKind?: 'help' | 'custom-content';
  classId?: string;
  className?: string;
  replyTo?: string;
}

export interface TeacherRequestDraft {
  requestId: string;
  body: string;
  kind: 'help';
  classId?: string;
  replyTo?: string;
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
  scheduleSlots?: ScheduleSlot[];
  sessionsPerWeek: number;
  updatedAt: string;
}

export interface TeacherSnapshot {
  phone: string;
  nom: string;
  prenom: string;
  displayName?: string;
  subjects?: string[];
  applicationLocale?: AppLocale;
  establishmentName?: string;
  contactPhone?: string;
  email?: string;
  blocked?: boolean;
  lastSyncAt: string | null;
  absences?: AbsencePeriod[];
  schoolYearStart?: string;
  notifyPrefs?: {
    enabled?: boolean;
    gapThreshold: number;
    inactivityThresholdDays: number;
    quietDuringVacations: boolean;
    pushEnabled?: boolean;
  };
  classes: ClassSnapshot[];
  pendingMessages?: number;
  pendingRequests?: number;
  lastMessageAt?: string | null;
}
