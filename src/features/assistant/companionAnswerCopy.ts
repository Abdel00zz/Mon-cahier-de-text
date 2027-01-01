import type { AppLocale, DevoirType } from '../../types';

/** Tous les mots des réponses du compagnon, dans les trois langues. */
export const KINDS: Record<AppLocale, Record<DevoirType, string>> = {
  fr: { controle: 'Contrôle', controle_court: 'Contrôle court', controle_global: 'Contrôle global', oral: 'Oral', maison: 'Devoir maison', colle: 'Colle' },
  ar: { controle: 'فرض محروس', controle_court: 'فرض قصير', controle_global: 'فرض شامل', oral: 'تقويم شفهي', maison: 'فرض منزلي', colle: 'حصة شفوية' },
  en: { controle: 'Test', controle_court: 'Short test', controle_global: 'Global test', oral: 'Oral', maison: 'Homework', colle: 'Oral session' },
};
export const ANSWER_COPY = {
  fr: {
    sessions: (n: number) => n === 1 ? '1 séance' : `${n} séances`, before: (n: number) => n === 0 ? 'aucune séance avant' : n === 1 ? '1 séance avant' : `${n} séances avant`,
    until: (name: string, d: string) => `Avant : ${name} (${d})`, closed: 'pas de cours', noClassThen: 'aucune séance prévue', resume: (d: string) => `Prochain cours : ${d}`,
    reasons: { rest: 'Jour de repos', absence: 'Absence déclarée', 'outside-year': 'Hors de l’année scolaire' },
    done: (n: number) => n === 0 ? 'aucun contenu daté' : n === 1 ? '1 contenu daté' : `${n} contenus datés`,
    noAssessmentThen: 'Aucun devoir daté sur cette période', absent: (d: string) => `Absent(e) à un devoir : ${d}`, notebook: (state: string, d: string) => `Cahier : ${state} (${d})`,
    grade: (g: string) => `Oral : ${g}`, nothingNoted: 'Rien de consigné pour le moment',
    next: (t: string) => `Ensuite : ${t}`, first: (t: string) => `Pour commencer : ${t}`,
    last: (t: string, d?: string) => `Dernier contenu daté : ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} daté`, allDated: 'Tout le cahier est daté', empty: 'Le cahier est encore vide.', unreadable: 'Ce cahier n’a pas pu être lu.',
    finish: (d: string) => `fin prévue le ${d}`, short: (n: string) => `il manquerait ${n} séances`,
    noSession: 'Aucune séance prévue', noSessionHint: 'Complétez l’emploi du temps pour voir vos prochaines séances.',
    noAssessment: 'Aucun devoir daté à venir', noAssessmentHint: 'Donnez une date à vos devoirs dans Évaluations : ils apparaîtront ici.',
    noBreak: 'Aucune coupure à venir', noBreakHint: 'Il ne reste ni vacances ni jour férié avant la fin de l’année scolaire.',
    range: (a: string, b: string) => `Du ${a} au ${b}`, days: (n: number) => n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`, now: 'en ce moment',
  },
  ar: {
    sessions: (n: number) => `عدد الحصص: ${n}`, before: (n: number) => n === 0 ? 'لا حصة قبل ذلك' : `الحصص قبل ذلك: ${n}`,
    until: (name: string, d: string) => `قبل: ${name} (${d})`, closed: 'لا توجد دراسة', noClassThen: 'لا توجد حصة مبرمجة', resume: (d: string) => `الحصة القادمة: ${d}`,
    reasons: { rest: 'يوم راحة', absence: 'غياب مصرّح به', 'outside-year': 'خارج السنة الدراسية' },
    done: (n: number) => n === 0 ? 'لا يوجد محتوى مؤرخ' : `المحتويات المؤرخة: ${n}`,
    noAssessmentThen: 'لا يوجد فرض مؤرخ في هذه الفترة', absent: (d: string) => `غياب عن فرض: ${d}`, notebook: (state: string, d: string) => `الدفتر: ${state} (${d})`,
    grade: (g: string) => `الشفهي: ${g}`, nothingNoted: 'لا توجد ملاحظة مسجلة بعد',
    next: (t: string) => `التالي: ${t}`, first: (t: string) => `للبداية: ${t}`,
    last: (t: string, d?: string) => `آخر محتوى مؤرخ: ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} مؤرخ`, allDated: 'كل محتويات الدفتر مؤرخة', empty: 'الدفتر ما زال فارغاً.', unreadable: 'تعذّرت قراءة هذا الدفتر.',
    finish: (d: string) => `النهاية المتوقعة: ${d}`, short: (n: string) => `حصص ناقصة: ${n}`,
    noSession: 'لا توجد حصة مبرمجة', noSessionHint: 'أكمل استعمال الزمن لتظهر حصصك القادمة.',
    noAssessment: 'لا يوجد فرض مؤرخ قادم', noAssessmentHint: 'حدّد تواريخ فروضك في التقويمات لتظهر هنا.',
    noBreak: 'لا توجد عطلة قادمة', noBreakHint: 'لم تبقَ عطلة قبل نهاية السنة الدراسية.',
    range: (a: string, b: string) => `من ${a} إلى ${b}`, days: (n: number) => n === 0 ? 'اليوم' : n === 1 ? 'غداً' : `عدد الأيام المتبقية: ${n}`, now: 'الآن',
  },
  en: {
    sessions: (n: number) => n === 1 ? '1 session' : `${n} sessions`, before: (n: number) => n === 0 ? 'no session before' : n === 1 ? '1 session before' : `${n} sessions before`,
    until: (name: string, d: string) => `Before: ${name} (${d})`, closed: 'no school', noClassThen: 'no session planned', resume: (d: string) => `Next session: ${d}`,
    reasons: { rest: 'Rest day', absence: 'Declared absence', 'outside-year': 'Outside the school year' },
    done: (n: number) => n === 0 ? 'no dated content' : n === 1 ? '1 dated item' : `${n} dated items`,
    noAssessmentThen: 'No dated test in this period', absent: (d: string) => `Absent from a test: ${d}`, notebook: (state: string, d: string) => `Notebook: ${state} (${d})`,
    grade: (g: string) => `Oral: ${g}`, nothingNoted: 'Nothing recorded yet',
    next: (t: string) => `Next: ${t}`, first: (t: string) => `To start: ${t}`,
    last: (t: string, d?: string) => `Last dated item: ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} dated`, allDated: 'The whole notebook is dated', empty: 'The notebook is still empty.', unreadable: 'This notebook could not be read.',
    finish: (d: string) => `expected to finish on ${d}`, short: (n: string) => `${n} sessions short`,
    noSession: 'No session planned', noSessionHint: 'Complete the timetable to see your next sessions.',
    noAssessment: 'No dated test coming up', noAssessmentHint: 'Give your tests a date in Assessments: they will show up here.',
    noBreak: 'No break coming up', noBreakHint: 'There is no holiday left before the end of the school year.',
    range: (a: string, b: string) => `From ${a} to ${b}`, days: (n: number) => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`, now: 'right now',
  },
} as const;

/** Questions proposées d'un toucher : leur texte est la question, l'enseignant voit donc ce qu'il peut écrire. */
export const QUICK_QUESTIONS: Record<AppLocale, readonly string[]> = {
  fr: ['Aujourd’hui', 'Demain', 'Où j’en suis', 'Prochains devoirs', 'Vacances'],
  ar: ['اليوم', 'غداً', 'أين وصلت', 'الفروض القادمة', 'العطل'],
  en: ['Today', 'Tomorrow', 'How far am I', 'Next tests', 'Holidays'],
};
