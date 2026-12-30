import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppLocale, ClassInfo, LessonsData } from '../../src/types';
import { getBundledCalendar } from '../../src/domain/calendar/calendar';
import { locateFinding, notebookPathKey, plainTitle } from '../../src/domain/notebook/notebookPlace';
import { visibleNotebookRows } from '../../src/domain/evaluations/homeworkPlacement';
import { classProgress, searchNotebooks } from '../../src/domain/assistant/companionFacts';
import { readQuestion } from '../../src/domain/assistant/companionIntent';
import { analyseNotebook } from '../../src/domain/intelligence/notebookAdvisor';
import { answerQuestion, QUICK_QUESTIONS, type AnswerSources } from '../../src/features/assistant/companionAnswers';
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
    assert.deepEqual(QUICK_QUESTIONS[locale].map(question => readQuestion(question)),
      ['today', 'progress', 'assessments', 'breaks'].map(intent => ({ intent, rest: [] })), locale);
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
