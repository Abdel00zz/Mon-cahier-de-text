export type AppLocale = 'fr' | 'ar' | 'en';
export type Cycle = 'college' | 'lycee' | 'prepa';

export interface ScheduleSlot {
  weekday: number;
  sessions?: number;
}

export interface AbsencePeriod {
  debut: string;
  fin: string;
  motif?: string;
}
