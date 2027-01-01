import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebaseOutline, relocateTargets } from '../../src/domain/notebook/relocateTargets';
import { contentChanges, contentFields, contentInput, splitContentInput } from '../../src/domain/notebook/contentDraft';
import type { LessonsData } from '../../src/types';

/*
 * Une synchronisation reçue pendant qu'une fenêtre est ouverte : la ligne modifiée est suivie
 * dans la version reçue, et l'on n'écrit jamais au hasard.
 */
const chapter = (title: string, items: Array<Record<string, unknown>> = [], extra = {}) =>
  ({ type: 'chapter', title, sections: [{ name: 'Section', items }], ...extra });
const notebook = (...blocks: unknown[]) => blocks as LessonsData;
const item = (title: string, extra = {}) => ({ type: 'exercice', title, ...extra });
const at = (chapterIndex: number, itemIndex: number) => ({ chapterIndex, sectionIndex: 0, itemIndex });

test('la ligne suit un chapitre ajouté au-dessus', () => {
  const before = notebook(chapter('Limites', [item('Ex 1'), item('Ex 2')]));
  const after = notebook(chapter('Ajouté ailleurs'), chapter('Limites', [item('Ex 1'), item('Ex 2')]));
  assert.deepEqual(relocateTargets(before, after, [at(0, 1)]), [at(1, 1)]);
});

test('un voisin modifié ailleurs ne gêne pas', () => {
  const before = notebook(chapter('Limites', [item('Ex 1'), item('Ex 2')]));
  const after = notebook(chapter('Limites', [item('Ex 1 corrigé'), item('Ex 2')]));
  assert.deepEqual(relocateTargets(before, after, [at(0, 1)]), [at(0, 1)]);
});

test('des lignes identiques gardent leur rang ; un jumeau apparu rend la réponse incertaine', () => {
  const before = notebook(chapter('A', [item('Ex'), item('Ex')]));
  assert.deepEqual(relocateTargets(before, notebook(chapter('Nouveau'), chapter('A', [item('Ex'), item('Ex')])), [at(0, 1)]), [at(1, 1)]);
  assert.equal(relocateTargets(before, notebook(chapter('Nouveau'), chapter('A', [item('Ex'), item('Ex'), item('Ex')])), [at(0, 1)]), null);
});

test('une ligne disparue ou réécrite sans identifiant n’est jamais devinée', () => {
  const before = notebook(chapter('A', [item('Ex 1'), item('Ex 2')]));
  assert.equal(relocateTargets(before, notebook(chapter('A', [item('Ex 1')])), [at(0, 1)]), null);
  assert.equal(relocateTargets(before, notebook(chapter('A', [item('Ex 1'), item('Autre')])), [at(0, 1)]), null);
  assert.equal(relocateTargets(before, notebook(chapter('A', [item('Ex 1')])), [at(0, 0), at(0, 1)]), null, 'une cible manquante suffit');
});

test('un identifiant suffit à suivre une ligne déplacée et réécrite', () => {
  const before = notebook(chapter('A', [item('Ex 1', { _tempId: 'x' }), item('Ex 2')]));
  const after = notebook(chapter('A', [item('Ex 2'), item('Ex 1 corrigé', { _tempId: 'x' })]));
  assert.deepEqual(relocateTargets(before, after, [at(0, 0)]), [at(0, 1)]);
});

test('ordre des chapitres : réappliqué à la version reçue, sans rien effacer du travail fait ailleurs', () => {
  const opened = notebook(chapter('A'), chapter('B'), chapter('C'));
  const [a, b, c] = opened;
  const titles = (lessons: LessonsData) => lessons.map(block => (block as { title: string }).title);
  // Sans synchronisation, l'ordre choisi est rendu tel quel.
  const arranged = [c, a, b];
  assert.equal(rebaseOutline(opened, arranged, opened), arranged);
  // Un chapitre ajouté ailleurs garde sa place derrière son voisin.
  const received = notebook(chapter('A'), chapter('Ajouté'), chapter('B', [item('fait ailleurs')]), chapter('C'));
  assert.deepEqual(titles(rebaseOutline(opened, arranged, received)), ['C', 'A', 'Ajouté', 'B']);
  assert.equal(rebaseOutline(opened, arranged, received)[3], received[2], 'le contenu ajouté ailleurs est conservé');
  // Supprimé ici et inchangé là-bas : supprimé. Complété là-bas : conservé.
  assert.deepEqual(titles(rebaseOutline(opened, [a, b], received)), ['A', 'Ajouté', 'B']);
  assert.deepEqual(titles(rebaseOutline(opened, [a, c], received)), ['A', 'Ajouté', 'B', 'C']);
});

test('contenu : choisir un type n’est pas une saisie, écrire en est une', () => {
  assert.deepEqual(contentInput({ type: 'definition' }, { type: 'exercice' }), {});
  assert.deepEqual(contentInput({ type: 'exercice', title: 'Suite' }, { type: 'exercice' }), { title: 'Suite' });
});

test('contenu : changer de type garde le texte, y compris celui que le nouveau type ne montre pas', () => {
  const typed = { title: 'Suites', description: 'Voir page 12', page: '12' };
  const asSection = splitContentInput(typed, contentFields('section', true, 'name'));
  assert.deepEqual(asSection, { shown: { name: 'Suites' }, waiting: { description: 'Voir page 12', page: '12' } });
  const back = splitContentInput({ ...asSection.waiting, ...asSection.shown }, contentFields('exercice'));
  assert.deepEqual(back, { shown: { description: 'Voir page 12', page: '12', title: 'Suites' }, waiting: {} });
});

test('contenu : seuls les champs modifiés partent à l’enregistrement', () => {
  const original = { type: 'exercice', title: 'A', description: 'B', date: '2026-10-01', endDate: '2026-10-03' };
  assert.deepEqual(contentChanges({ ...original, title: 'A2' }, original), { title: 'A2' });
  assert.deepEqual(contentChanges({ ...original, description: '' }, original), { description: '' });
  const { endDate: _removed, ...single } = original;
  assert.deepEqual(contentChanges(single, original), { date: '2026-10-01' }, 'retirer la date de fin renvoie la date');
});
