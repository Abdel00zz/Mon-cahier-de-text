import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppLocale, ClassInfo, LessonsData } from '../../src/types';
import { getBundledCalendar } from '../../src/domain/calendar/calendar';
import { locateFinding, notebookPathKey, plainTitle } from '../../src/domain/notebook/notebookPlace';
import { visibleNotebookRows } from '../../src/domain/evaluations/homeworkPlacement';
import { classProgress, searchNotebooks } from '../../src/domain/assistant/companionFacts';
import { readQuestion } from '../../src/domain/assistant/companionIntent';
import { analyseNotebook } from '../../src/domain/intelligence/notebookAdvisor';
import { answerQuestion, knownWords } from '../../src/features/assistant/companionAnswers';
import { QUICK_QUESTIONS } from '../../src/features/assistant/companionAnswerCopy';
import type { AnswerSources } from '../../src/features/assistant/companionProgress';
import { readWhen } from '../../src/domain/assistant/companionWhen';
import { correctQuery, typoDistance } from '../../src/domain/assistant/queryCorrection';
import { classGuidanceMessage } from '../../src/features/assistant/companionCopy';
import { requestNotebookTarget, takeNotebookTarget } from '../../src/state/notebookTarget';

const klass = (id: string, name: string): ClassInfo => ({ id, name, subject: 'Mathématiques', teacherName: '', color: '', createdAt: '2026-09-01' });
const classes = [klass('a', '2ème Bac Sciences Physiques 1'), klass('b', '2ème Bac Sciences Physiques 2')];
const notebook: LessonsData = [{ type: 'chapter', title: 'Dérivation', sections: [{ name: 'Applications',
  items: [{ type: 'théorème', title: 'Rolle sur $[a,b]$', date: '2026-10-05' }],
  subsections: [{ name: 'Accroissements', items: [
    { type: 'propriété', title: 'Inégalité', date: '2026-10-08' }, { type: 'exercice', title: 'Étudier $\\sqrt{x}$', description: 'Soit $x une valeur' },
  ] }] }] }] as LessonsData;
const sources = (patch: Partial<AnswerSources> = {}): AnswerSources => ({
  classes, config: { manualAssessments: { b: [{ id: 'm1', type: 'controle', num: 2, semestre: 1, dateISO: '2026-10-20' }, { id: 'old', type: 'controle', num: 1, semestre: 1, dateISO: '2026-10-01' }] } } as AnswerSources['config'],
  calendar: getBundledCalendar(), today: '2026-10-12', readLessons: id => id === 'a' ? notebook : [], ...patch,
});

test('un diagnostic désigne la ligne exacte et la nomme comme à l’écran', () => {
  assert.equal(notebookPathKey('lessons[0] › sections[0] › subsections[0] › items[1] › description'), '0|0|0||1');
  assert.equal(notebookPathKey('lessons[3]'), '3||||');
  assert.equal(notebookPathKey('description'), undefined);
  assert.equal(plainTitle('Étudier $\\sqrt{x}$ et $\\frac{1}{x}$'), 'Étudier √x et 1/x');
  const [advice] = analyseNotebook(notebook);
  assert.equal(advice.code, 'unclosedFormula');
  assert.deepEqual(locateFinding(notebook, { path: advice.samplePath }), { key: '0|0|0||1', title: 'Étudier √x', chapter: 'Dérivation', previousDate: '2026-10-08' });
  assert.equal(locateFinding(notebook, { date: '2026-10-08' })?.title, 'Inégalité');
});

test('le robot ne nomme et n’ouvre que des lignes affichées par le tableau', () => {
  const lessons = [{ type: 'chapter', title: 'Suites', items: [
    { type: 'cours', title: 'Récurrence', date: '2026-10-01' },
    { type: 'devoir_maison', title: 'Devoir maison caché', date: '2026-10-05' },
    { type: 'devoir_maison', title: 'Autre devoir caché' },
    { type: 'exercice', title: 'Monotonie' },
  ] }] as unknown as LessonsData;
  const shown = new Set(visibleNotebookRows(lessons).map(row => row.key));
  const progress = classProgress(lessons);
  assert.equal(progress.next?.title, 'Monotonie');
  assert.ok(shown.has(progress.next!.key));
  assert.equal(progress.next?.previousDate, '2026-10-01', 'la date d’avant est celle d’une ligne visible');
  assert.deepEqual([progress.done, progress.total], [1, 2]);
  assert.deepEqual(searchNotebooks([classes[0]], () => lessons, ['cache']), []);
  assert.equal(locateFinding(lessons, { date: '2026-10-05' }), undefined);
});

test('contenus propres puis sous-sections : un cahier bien daté n’est jamais dit « dans le désordre »', () => {
  assert.ok(!analyseNotebook(notebook).some(item => item.code === 'outOfOrderSessions'));
});

test('chaque message dit quoi, où et quoi faire, puis ouvre la ligne', () => {
  const at = { key: '0|0|0||1', title: 'Étudier √x', date: '2026-10-05', previousDate: '2026-10-08' };
  for (const locale of ['fr', 'ar', 'en'] as const satisfies readonly AppLocale[]) {
    for (const issueCode of ['unclosedFormula', 'outOfOrderSessions', 'duplicateBlocks', 'emptyStructure', 'controlCharacters'] as const) {
      const guidance = { step: 'notebook-issue' as const, classId: 'a', className: classes[0].name, issueCode, count: 1, remaining: 1 };
      const located = classGuidanceMessage({ ...guidance, at }, locale);
      assert.ok(located.detail.includes('Étudier √x'), `${locale}/${issueCode}`);
      assert.equal(located.place, 'Étudier √x');
      assert.notEqual(located.action, classGuidanceMessage(guidance, locale).action, 'sans ligne connue, le bouton ne promet pas de la montrer');
      assert.doesNotMatch(classGuidanceMessage(guidance, locale).detail, /undefined/);
    }
  }
});

test('avancement : dernier contenu daté, contenu suivant, part du plan', () => {
  const progress = classProgress(notebook);
  assert.deepEqual([progress.done, progress.total, progress.last?.title, progress.next?.key], [2, 3, 'Inégalité', '0|0|0||1']);
  assert.deepEqual(classProgress([]), { done: 0, total: 0 });
});

test('les questions proposées sont comprises dans les trois langues', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    assert.deepEqual(QUICK_QUESTIONS[locale].map(question => readQuestion(question, '2026-10-12')).map(({ intent, rest }) => ({ intent, rest })),
      ['today', 'today', 'progress', 'assessments', 'breaks'].map(intent => ({ intent, rest: [] })), locale);
    for (const question of QUICK_QUESTIONS[locale]) assert.ok(answerQuestion(question, sources(), locale).rows.length, `${locale} : ${question}`);
  }
});

test('réponses : données réelles, filtrées par classe, qui ouvrent le bon endroit', () => {
  const [where] = answerQuestion('Où j’en suis', sources(), 'fr').rows;
  assert.deepEqual(where.action, { type: 'open-class', classId: 'a', focusKey: '0|0|0||1' });
  assert.match(where.hint, /Étudier √x.*Inégalité.*67/su);
  const tests = answerQuestion('devoirs physiques 2', sources(), 'fr').rows;
  assert.equal(tests.length, 1, 'un devoir passé n’est plus à venir');
  assert.match(`${tests[0].title} ${tests[0].hint}`, /Contrôle 2 .*20 oct.*dans 8 jours/u);
  assert.deepEqual(answerQuestion('devoirs physiques 1', sources(), 'fr').rows.map(row => row.id), ['answer:no-assessment']);
  assert.deepEqual(answerQuestion('devoirs physiques 7', sources(), 'fr').rows, [], 'un numéro absent ne désigne jamais un autre groupe');
  assert.equal(answerQuestion('erreurs', sources(), 'fr').checks, true);
});

test('recherche dans tous les cahiers : titre, type et texte, et un cahier illisible n’arrête rien', () => {
  const read = (id: string) => { if (id === 'b') throw new Error('illisible'); return notebook; };
  const [found] = answerQuestion('théorème de Rolle', sources({ readLessons: read }), 'fr').rows;
  assert.deepEqual([found.kind, found.action], ['content', { type: 'open-class', classId: 'a', focusKey: '0|0|||0' }]);
  assert.equal(answerQuestion('valeur', sources(), 'fr').rows[0]?.title, 'Étudier √x', 'le texte compte aussi');
  assert.equal(answerQuestion('rolle inexistant', sources(), 'fr').rows.length, 0);
});

test('la ligne demandée est montrée une seule fois, pour ce cahier, tout de suite', () => {
  requestNotebookTarget({ classId: 'a', key: '0||||', note: 'Ici' }, 1000);
  assert.equal(takeNotebookTarget('b', 1001), null);
  assert.equal(takeNotebookTarget('a', 1002), null, 'une demande lue par un autre cahier est oubliée');
  requestNotebookTarget({ classId: 'a', key: '0||||', note: 'Ici' }, 1000);
  assert.deepEqual(takeNotebookTarget('a', 2000), { classId: 'a', key: '0||||', note: 'Ici' });
  assert.equal(takeNotebookTarget('a', 2001), null);
  requestNotebookTarget({ classId: 'a', key: '0||||' }, 1000);
  assert.equal(takeNotebookTarget('a', 60_000), null);
});

test('le jour demandé est compris dans les trois langues, jamais inventé', () => {
  // Lundi 12 octobre 2026.
  const day = (question: string, today = '2026-10-12') => { const found = readWhen(question, today)?.period; return found && (found.from === found.to ? found.from : `${found.from}→${found.to}`); };
  for (const [question, expected] of [
    ['demain', '2026-10-13'], ['demain après-midi', '2026-10-13'], ['après-demain', '2026-10-14'], ['hier', '2026-10-11'], ['aujourd’hui', '2026-10-12'],
    ['jeudi', '2026-10-15'], ['lundi', '2026-10-12'], ['lundi prochain', '2026-10-19'], ['vendredi de la semaine prochaine', '2026-10-23'],
    ['cette semaine', '2026-10-12→2026-10-17'], ['la semaine prochaine', '2026-10-19→2026-10-24'],
    ['15 janvier', '2027-01-15'], ['le 1er octobre', '2026-10-01'], ['15/01', '2027-01-15'], ['03/11/2026', '2026-11-03'],
    ['غداً', '2026-10-13'], ['الغد', '2026-10-13'], ['بعد غد', '2026-10-14'], ['يوم الخميس', '2026-10-15'], ['الأربعاء', '2026-10-14'], ['الأسبوع القادم', '2026-10-19→2026-10-24'], ['١٥ يناير', '2027-01-15'],
    ['tomorrow', '2026-10-13'], ['day after tomorrow', '2026-10-14'], ['next week', '2026-10-19→2026-10-24'], ['January 15', '2027-01-15'],
  ] as const) assert.equal(day(question), expected, question);
  for (const question of ['31/02', '32 janvier', 'mars', 'Rolle', 'physiques 2', '']) assert.equal(day(question), undefined, question);
  assert.equal(day('cette semaine', '2026-10-18'), '2026-10-19→2026-10-24', 'le dimanche, la semaine qui vient');
  assert.equal(day('la semaine prochaine', '2026-10-18'), '2026-10-19→2026-10-24');
  assert.equal(day('15 septembre', '2026-08-20'), '2026-09-15');
});

const timetable = [{ day: 1, slot: 0, classId: 'a' }, { day: 2, slot: 0, classId: 'a' }, { day: 2, slot: 1, classId: 'a' }, { day: 2, slot: 3, classId: 'b' }, { day: 4, slot: 0, classId: 'b' }];
const open = { ...getBundledCalendar(), joursFeries: [], vacances: [] };
const planned = (patch: Partial<AnswerSources> = {}) => { const base = sources({ calendar: open, ...patch }); return { ...base, config: { ...base.config, timetable } as AnswerSources['config'] }; };
const ask = (question: string, from = planned(), locale: AppLocale = 'fr') => answerQuestion(question, from, locale).rows;

test('« demain » répond demain : séances, suite du cours, devoir du jour', () => {
  const rows = ask('demain');
  assert.match(rows[0].title, /^Mardi 13 octobre · 2 séances$/u);
  assert.equal(rows[0].action, undefined, 'la ligne de tête informe');
  assert.match(rows[1].title, /08h00\u00a0–\u00a010h00.* · .*Physiques 1$/u, 'deux heures qui se suivent font une séance');
  assert.match(rows[1].hint, /Étudier √x/);
  assert.deepEqual(rows[1].action, { type: 'open-class', classId: 'a', focusKey: '0|0|0||1' });
  assert.match(ask('mardi 20 octobre')[2].hint, /^Contrôle 2 · /u, 'mardi 20 : un devoir est prévu');
  assert.deepEqual(ask('demain physiques 2').slice(1).map(row => row.action), [{ type: 'open-class', classId: 'b' }]);
  for (const locale of ['ar', 'en'] as const) assert.ok(ask(locale === 'ar' ? 'غداً' : 'tomorrow', planned(), locale).length >= 3, locale);
});

test('un jour sans cours dit pourquoi et quand les cours reprennent ; un jour passé dit ce qui a été fait', () => {
  const [sunday] = ask('dimanche');
  assert.match(`${sunday.title} ${sunday.hint}`, /pas de cours.*Jour de repos · Prochain cours : lun\. 19 oct/u);
  const [absent] = ask('demain', { ...planned(), config: { ...planned().config, absences: [{ debut: '2026-10-13', fin: '2026-10-13' }] } });
  assert.match(absent.hint, /Absence déclarée · Prochain cours : jeu\. 15 oct/u);
  const past = ask('8 octobre');
  assert.match(past[0].title, /Jeudi 8 octobre · 1 contenu daté/u);
  assert.match(past[1].hint, /Inégalité/);
  assert.match(ask('mercredi', sources({ calendar: open }))[0].hint, /emploi du temps/u, 'sans emploi du temps, le robot dit quoi compléter');
});

test('la semaine se lit jour par jour, les vacances en une ligne', () => {
  const week = ask('semaine prochaine');
  assert.match(week[0].title, /4 séances/);
  assert.deepEqual(week.slice(1).map(row => row.title.split(' · ')[1]), ['1 séance', '2 séances', '1 séance']);
  assert.match(week[2].hint, /^Contrôle 2 \(/u);
  const calendar = { ...open, vacances: [{ nom: 'Vacances test', debut: '2026-10-19', fin: '2026-10-24' }] };
  assert.deepEqual(ask('semaine prochaine physiques 1', planned({ calendar })).map(row => [row.title, row.hint]).slice(1), [['Du lun. 19 oct. au sam. 24 oct. · pas de cours', 'Vacances test']]);
  assert.deepEqual(ask('semaine prochaine physiques 2', planned({ calendar }))[2], { id: 'answer:day:2026-10-20', kind: 'answer', title: 'Mar. 20 oct. · pas de cours',
    hint: 'Vacances test · Contrôle 2 (2ème Bac Sciences Physiques 2)' }, 'un devoir posé pendant les vacances se voit');
});

test('devoirs et vacances disent combien de séances il reste avant', () => {
  const calendar = { ...open, vacances: [{ nom: 'Vacances test', debut: '2026-10-26', fin: '2026-11-01' }] };
  assert.match(ask('devoirs', planned({ calendar }))[0].hint, /dans 8 jours · 2 séances avant/u, 'mardi 13 et jeudi 15');
  assert.deepEqual(ask('devoirs demain').map(row => row.title), ['Aucun devoir daté sur cette période']);
  assert.deepEqual(ask('devoirs semaine prochaine').length, 1);
  assert.equal(ask('vacances', sources())[0].title, '1re pause interstitielle', 'une seule langue à la fois');
  const counted = ask('combien de séances avant les vacances', planned({ calendar }));
  assert.deepEqual(counted.map(row => row.title.split(' · ')[1]), ['4 séances', '4 séances']);
  assert.match(counted[0].hint, /Vacances test/);
  const over = new Map([['a', { state: 'upcoming', label: '', shortLabel: '', dayOffset: 1 }]]) as AnswerSources['scheduleStatusByClassId'];
  assert.match(ask('combien de séances avant les vacances physiques 1', planned({ calendar, scheduleStatusByClassId: over }))[0].title, /3 séances/, 'la séance terminée aujourd’hui ne compte plus');
});

test('un élève : seulement ce qui a été consigné, et jamais un autre', () => {
  const config = { ...planned().config, classRosters: { a: { names: ['Salma Alaoui', 'Youssef Benali'], updatedAt: '', version: 1 } },
    assessmentAbsences: { b: { m1: { names: ['salma alaoui'], updatedAt: '' } } },
    pedagogicalEvents: { a: [{ id: 'e', type: 'controle_cahiers', title: '', date: '2026-10-05', status: 'done', createdAt: '', students: { names: ['Salma Alaoui'], updatedAt: '', notebookConditions: { 'Salma Alaoui': 'good' } } }] },
    assessmentParticipants: { a: { 'o:1': { names: ['Salma Alaoui'], updatedAt: '2026-10-06', oralGrades: { 'Salma Alaoui': '15' } } } } } as AnswerSources['config'];
  const rows = ask('Salma', { ...planned(), config });
  assert.deepEqual(rows.map(row => [row.kind, row.action]), [['student', { type: 'open-evaluations', classId: 'a', entry: 'all' }], ['student', { type: 'open-evaluations', classId: 'b', entry: 'all' }]]);
  assert.match(rows[0].hint, /Cahier : Bon \(lun\. 5 oct\.\) · Oral : .*15\/20/u);
  assert.match(rows[1].hint, /Absent\(e\) à un devoir : mar\. 20 oct/u);
  assert.match(ask('absences benali', { ...planned(), config })[0].hint, /Rien de consigné/);
  assert.deepEqual(ask('Salma Benali', { ...planned(), config }), []);
});

test('une faute de frappe trouve la réponse voisine, un groupe absent n’est jamais remplacé', () => {
  assert.deepEqual([typoDistance('devior', 'devoir', 1), typoDistance('controle', 'control', 1), typoDistance('suite', 'serie', 1)], [1, 1, 2]);
  const known = knownWords(planned(), 'fr');
  for (const [typed, expected] of [['devior', 'devoir'], ['vacanses', 'vacances'], ['mardy', 'mardi'], ['semiane prochaine', 'semaine prochaine'], ['Accroisements', 'accroissements'], ['devo physiques 2', 'devoir physiques 2']] as const)
    assert.equal(correctQuery(typed, known), expected, typed);
  for (const typed of ['physiques 7', 'devoirs', 'xyz', 'zzzzzz', '15/01']) assert.equal(correctQuery(typed, known), undefined, typed);
  assert.equal(ask(correctQuery('Dérivasion', known)!)[0].title, 'Dérivation');
});
