import { defaultNotificationSettings } from '@/app/state/useConfigManager';
import { deriveSchedules } from '@/domain/calendar/timetable';
import type { AppConfig, AppLocale, ClassInfo, LessonsData } from '@/types';

export const PREVIEW_STUDENTS = [
  'أمين العلمي',
  'سلمى الفاسي',
  'يوسف الناجي',
  'لينا الإدريسي',
  'آدم برادة',
  'مهدي الشرايبي',
  'كنزة بنجلون',
];

export function createPreviewFixtures(locale: AppLocale, alertOnly = false): {
  classes: ClassInfo[];
  config: AppConfig;
  lessons: LessonsData;
} {
  const isAr = locale === 'ar';
  const classes: ClassInfo[] = [
    { id: 'demo-class-0', name: isAr ? '2 باك علوم فيزيائية 1' : '2BAC Sciences Physiques 1', cycle: 'lycee', teacherName: isAr ? 'ذ. محمد العلمي' : 'Prof. M. Alami', subject: isAr ? 'الرياضيات' : 'Mathématiques', createdAt: '2026-09-01T08:00:00Z', color: 'indigo' },
    { id: 'demo-class-1', name: isAr ? '1 باك علوم رياضية 2' : '1BAC Sciences Mathématiques 2', cycle: 'lycee', teacherName: isAr ? 'ذ. محمد العلمي' : 'Prof. M. Alami', subject: isAr ? 'الرياضيات' : 'Mathématiques', createdAt: '2026-09-01T08:00:00Z', color: 'mint' },
    { id: 'demo-class-2', name: isAr ? 'جذع مشترك علمي 3' : 'Tronc Commun Scientifique 3', cycle: 'lycee', teacherName: isAr ? 'ذ. محمد العلمي' : 'Prof. M. Alami', subject: isAr ? 'الرياضيات' : 'Mathématiques', createdAt: '2026-09-01T08:00:00Z', color: 'coral' },
    { id: 'demo-class-3', name: isAr ? 'الثالثة إعدادي 1' : '3ème Année Collégiale 1', cycle: 'college', teacherName: isAr ? 'ذ. محمد العلمي' : 'Prof. M. Alami', subject: isAr ? 'الرياضيات' : 'Mathématiques', createdAt: '2026-09-01T08:00:00Z', color: 'amber' },
  ];

  const fullTimetable = [
    { day: 1, slot: 0, classId: classes[0].id }, { day: 1, slot: 1, classId: classes[0].id },
    { day: 1, slot: 2, classId: classes[1].id }, { day: 1, slot: 3, classId: classes[1].id },
    { day: 1, slot: 4, classId: classes[2].id }, { day: 1, slot: 5, classId: classes[2].id },
    { day: 2, slot: 0, classId: classes[2].id }, { day: 2, slot: 1, classId: classes[2].id },
    { day: 2, slot: 2, classId: classes[3].id }, { day: 2, slot: 3, classId: classes[3].id },
    { day: 3, slot: 0, classId: classes[1].id }, { day: 3, slot: 1, classId: classes[1].id },
    { day: 3, slot: 2, classId: classes[0].id }, { day: 3, slot: 3, classId: classes[0].id },
    { day: 4, slot: 0, classId: classes[3].id }, { day: 4, slot: 1, classId: classes[3].id },
    { day: 4, slot: 2, classId: classes[2].id }, { day: 4, slot: 3, classId: classes[2].id },
    { day: 4, slot: 4, classId: classes[0].id }, { day: 4, slot: 5, classId: classes[0].id },
    { day: 5, slot: 0, classId: classes[0].id }, { day: 5, slot: 1, classId: classes[0].id },
    { day: 5, slot: 2, classId: classes[1].id }, { day: 5, slot: 3, classId: classes[1].id },
    { day: 6, slot: 0, classId: classes[2].id }, { day: 6, slot: 1, classId: classes[2].id },
    { day: 6, slot: 2, classId: classes[3].id }, { day: 6, slot: 3, classId: classes[3].id },
  ];
  const timetable = alertOnly ? fullTimetable.filter(e => e.classId === classes[0].id || e.classId === classes[1].id) : fullTimetable;

  const config: AppConfig = {
    establishmentName: isAr ? 'ثانوية ابن خلدون التأهيلية' : 'Lycée Ibn Khaldoun',
    defaultTeacherName: isAr ? 'ذ. محمد العلمي' : 'Prof. M. Alami',
    printShowDescriptions: true,
    applicationLocale: locale,
    selectedCycles: ['college', 'lycee'],
    selectedSubjects: ['Mathématiques'],
    schoolYearStart: '2026-09-01',
    timetable,
    schedules: deriveSchedules(timetable),
    notificationSettings: { ...defaultNotificationSettings, morningBriefing: true, sessionReminders: true },
    theme: 'light',
    classRosters: { [classes[0].id]: { names: PREVIEW_STUDENTS, version: 1, updatedAt: '2026-10-14T08:00:00Z' } },
    manualAssessments: {
      [classes[0].id]: [
        { id: 'eval-written-1', type: 'controle', num: 1, semestre: 1, schoolYear: '2026-2027', dateISO: '2026-10-24' },
        { id: 'eval-homework-1', type: 'maison', num: 1, semestre: 1, schoolYear: '2026-2027', dateISO: '2026-09-16', dueDateISO: '2026-10-02', correctionDateISO: '2026-10-05' },
        { id: 'eval-oral-1', type: 'oral', num: 1, semestre: 1, schoolYear: '2026-2027', dateISO: '2026-10-12' },
      ],
    },
    assessmentDates: {
      [classes[0].id]: { 'eval-written-1': '2026-10-24', 'eval-homework-1': '2026-09-16', 'eval-oral-1': '2026-10-12' },
    },
    pedagogicalEvents: {
      [classes[0].id]: [
        {
          id: 'event-notebook', type: 'controle_cahiers',
          title: isAr ? 'مراقبة دفاتر التلاميذ' : 'Contrôle des cahiers des élèves',
          date: '2026-09-14', status: 'planned', createdAt: '2026-09-01T08:00:00Z',
          students: {
            names: PREVIEW_STUDENTS,
            notebookConditions: { [PREVIEW_STUDENTS[0]]: 'good', [PREVIEW_STUDENTS[1]]: 'good', [PREVIEW_STUDENTS[2]]: 'average', [PREVIEW_STUDENTS[3]]: 'needs_work' },
            updatedAt: '2026-09-14T08:00:00Z',
          },
        },
        { id: 'event-soutien', type: 'soutien', title: isAr ? 'دعم في حساب النهايات وتطبيقات الاتصال' : 'Soutien · calcul de limites et continuité', date: '2026-10-18', status: 'planned', createdAt: '2026-10-14T08:00:00Z' },
      ],
    },
    assessmentParticipants: {
      [classes[0].id]: {
        'eval-oral-1': {
          names: PREVIEW_STUDENTS, updatedAt: '2026-10-12T10:00:00Z',
          oralOutcomes: { [PREVIEW_STUDENTS[0]]: 'mastered', [PREVIEW_STUDENTS[1]]: 'developing', [PREVIEW_STUDENTS[2]]: 'needs_support', [PREVIEW_STUDENTS[3]]: 'mastered' },
          oralGrades: { [PREVIEW_STUDENTS[0]]: '17', [PREVIEW_STUDENTS[1]]: '14', [PREVIEW_STUDENTS[2]]: '11', [PREVIEW_STUDENTS[3]]: '18' },
        },
        'eval-homework-1': {
          names: PREVIEW_STUDENTS, updatedAt: '2026-10-02T08:00:00Z',
          homeworkOutcomes: { [PREVIEW_STUDENTS[0]]: 'given', [PREVIEW_STUDENTS[1]]: 'given', [PREVIEW_STUDENTS[2]]: 'missing' },
        },
      },
    },
  };

  const lessons: LessonsData = isAr ? [
    {
      type: 'chapter', title: 'الفصل 1: اتصال ونهايات الدوال العددية',
      items: [
        { type: 'cours', title: 'الاتصال في نقطة', description: 'لتكن $f$ دالة معرفة على مجال مفتوح مركزه $x_0$. $\\displaystyle\\lim_{x \\to x_0} f(x) = f(x_0)$', date: '2026-09-14' },
        { type: 'propriété', title: 'العمليات على الدوال المتصلة', description: 'إذا كانت $f$ و $g$ متصلتين في $x_0$ فإن $f+g$ متصلة.', date: '2026-09-14', remark: 'مراقبة دفاتر التلاميذ' },
        { type: 'exercice', title: 'تطبيق تطبيقي 1', description: 'ادرس الاتصال في $0$ للدالة $f(x) = \\frac{\\sqrt{1+x}-1}{x}$.', date: '2026-09-16', remark: 'واجب منزلي رقم 1 مُسند للتلاميذ' },
        { type: 'théorème', title: 'مبرهنة القيم الوسيطية', description: 'إذا كانت $f$ متصلة على $[a, b]$ وكان $f(a) \\times f(b) < 0$.', date: '2026-09-18' },
      ],
    },
    { type: 'controle_continu', title: 'الفرض المحروس 1', date: '2026-10-24' },
    { type: 'devoir_maison', title: 'الواجب المنزلي 1', date: '2026-10-02' },
  ] : [
    {
      type: 'chapter', title: 'Chapitre 1 : Continuité et limites d’une fonction numérique',
      items: [
        { type: 'cours', title: 'Continuité en un point', description: 'Soit $f$ définie au voisinage de $x_0$. $\\displaystyle\\lim_{x \\to x_0} f(x) = f(x_0)$', date: '2026-09-14' },
        { type: 'propriété', title: 'Opérations sur les fonctions continues', description: 'Si $f$ et $g$ sont continues en $x_0$, alors $f+g$ est continue en $x_0$.', date: '2026-09-14', remark: 'Contrôle des cahiers des élèves' },
        { type: 'exercice', title: 'Exercice d’application 1', description: 'Étudier la continuité en $0$ de $f(x) = \\frac{\\sqrt{1+x}-1}{x}$.', date: '2026-09-16', remark: 'Devoir à la maison 1 assigné aux élèves' },
        { type: 'théorème', title: 'Théorème des valeurs intermédiaires (TVI)', description: 'Si $f$ est continue sur $[a, b]$ et $f(a) \\times f(b) < 0$.', date: '2026-09-18' },
      ],
    },
    { type: 'controle_continu', title: 'Devoir surveillé 1', date: '2026-10-24' },
    { type: 'devoir_maison', title: 'Devoir maison 1', date: '2026-10-02' },
  ];

  return { classes, config, lessons };
}
