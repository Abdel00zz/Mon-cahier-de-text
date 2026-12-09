import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAssessmentNumber } from '../../src/domain/evaluations/assessmentNumbering';
import type { LessonsData } from '../../src/types';

const lessons = [
  { type: 'controle_continu', title: 'Devoir surveillé 1', date: '2026-10-20' },
  { type: 'controle_continu', title: 'Devoir surveillé 2', date: '2026-11-24' },
  { type: 'controle_continu', title: 'Devoir surveillé 3', date: '2027-01-05' },
  { type: 'examen_blanc', title: 'Examen blanc 1', date: '2027-01-12' },
  { type: 'chapter', title: 'Suites', items: [], sections: [] },
] as unknown as LessonsData;

test('devoir surveillé : la numérotation repart à 1 au second semestre, comme le plan', () => {
  assert.equal(nextAssessmentNumber(lessons, 'controle_continu', '2026-12-15'), 4, 'S1 : après trois devoirs');
  assert.equal(nextAssessmentNumber(lessons, 'controle_continu', '2027-03-02'), 1, 'S2 : premier devoir');
  assert.equal(nextAssessmentNumber(lessons, 'controle_continu', '2027-09-30'), 1, 'nouvelle année scolaire');
});

test('examen blanc : numérotation annuelle, et une épreuve sans date compte toujours', () => {
  assert.equal(nextAssessmentNumber(lessons, 'examen_blanc', '2027-04-10'), 2);
  const undated = [...lessons, { type: 'controle_continu', title: 'Devoir surveillé', date: '' }] as unknown as LessonsData;
  assert.equal(nextAssessmentNumber(undated, 'controle_continu', '2027-03-02'), 2, 'jamais deux fois le même numéro faute de date');
  assert.equal(nextAssessmentNumber(lessons, 'controle_continu', ''), 4, 'référence inconnue : compte annuel complet');
});
