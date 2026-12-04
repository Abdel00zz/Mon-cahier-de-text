import assert from 'node:assert/strict';
import test from 'node:test';
import { produce } from 'immer';
import { applyContentDrop, planContentDrop } from '../src/domain/notebook/contentReorder';
import { buildSessionTargets } from '../src/domain/notebook/contentEditing';
import { buildLessonRows, indicesKey } from '../src/domain/notebook/lessonRows';
import type { Indices, LessonsData } from '../src/types';

const notebook = (): LessonsData => [
  { type: 'chapter', title: 'Suites', items: [{ type: 'definition', title: 'Intro suites' }], sections: [
    { name: 'Suites arithmétiques', items: [{ type: 'exercice', title: 'Exo A1', date: '2026-09-08' }], subsections: [{ name: 'Somme', items: [{ type: 'propriete', title: 'Formule' }] }] },
    { name: 'Suites géométriques', items: [{ type: 'exercice', title: 'Exo G1' }] },
  ] },
  { type: 'chapter', title: 'Limites', sections: [
    { name: 'Limite finie', items: [{ type: 'definition', title: 'Déf limite' }] },
  ] },
  { type: 'chapter', title: 'Dérivation', items: [{ type: 'definition', title: 'Nombre dérivé' }] },
] as LessonsData;

const drop = (data: LessonsData, source: Indices, target: Indices, side: 'before' | 'after') => {
  const plan = planContentDrop(data, buildSessionTargets(buildLessonRows(data)), indicesKey(source), indicesKey(target), side);
  if (!plan) return null;
  return { plan, data: produce(data, draft => { assert.equal(applyContentDrop(draft, plan), true); }) };
};

test('structure : glisser le titre d’une section l’emporte avec tout son contenu dans un autre chapitre', () => {
  const data = notebook();
  const moved = drop(data, { chapterIndex: 0, sectionIndex: 0 }, { chapterIndex: 1, sectionIndex: 0 }, 'after')!;
  assert.ok(moved);
  assert.deepEqual(moved.data[0].sections!.map(s => s.name), ['Suites géométriques']);
  assert.deepEqual(moved.data[1].sections!.map(s => s.name), ['Limite finie', 'Suites arithmétiques']);
  assert.equal(moved.data[1].sections![1], data[0].sections![0], 'nœud intact : exercices, dates et sous-sections');
  assert.deepEqual(moved.plan.selection, [{ chapterIndex: 1, sectionIndex: 1 }]);
});

test('structure : sous le titre d’un chapitre, la section devient sa première section', () => {
  const moved = drop(notebook(), { chapterIndex: 0, sectionIndex: 1 }, { chapterIndex: 1 }, 'after')!;
  assert.deepEqual(moved.data[1].sections!.map(s => s.name), ['Suites géométriques', 'Limite finie']);
});

test('structure : au-dessus du chapitre suivant, la section rejoint la fin du chapitre précédent', () => {
  const moved = drop(notebook(), { chapterIndex: 0, sectionIndex: 0 }, { chapterIndex: 2 }, 'before')!;
  assert.deepEqual(moved.data[1].sections!.map(s => s.name), ['Limite finie', 'Suites arithmétiques']);
});

test('structure : une sous-section change de section, une section garde ses frères', () => {
  const moved = drop(notebook(), { chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0 }, { chapterIndex: 1, sectionIndex: 0 }, 'after')!;
  assert.equal(moved.data[0].sections![0].subsections!.length, 0);
  assert.deepEqual(moved.data[1].sections![0].subsections!.map(s => s.name), ['Somme']);
  // Même chapitre : permutation ordinaire, inchangée.
  const swapped = drop(notebook(), { chapterIndex: 0, sectionIndex: 0 }, { chapterIndex: 0, sectionIndex: 1 }, 'after')!;
  assert.deepEqual(swapped.data[0].sections!.map(s => s.name), ['Suites géométriques', 'Suites arithmétiques']);
});

test('structure : un chapitre entier se range dans un autre chapitre comme section, sans perte', () => {
  const data = notebook();
  const moved = drop(data, { chapterIndex: 2 }, { chapterIndex: 1, sectionIndex: 0 }, 'after')!;
  assert.ok(moved);
  assert.equal(moved.data.length, 2);
  const section = moved.data[1].sections![1];
  assert.equal(section.name, 'Dérivation');
  assert.deepEqual(section.items, data[2].items);
  assert.deepEqual(moved.plan.selection, [{ chapterIndex: 1, sectionIndex: 1 }]);
  // Un chapitre déposé avant/après un autre chapitre reste un chapitre (réordonnancement).
  const reordered = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 0 }, 'before')!;
  assert.deepEqual(reordered.data.map(c => c.title), ['Dérivation', 'Suites', 'Limites']);
  // Chapitre avec sections et sous-sections : elles descendent d'un niveau.
  const nested = drop(notebook(), { chapterIndex: 0 }, { chapterIndex: 1, sectionIndex: 0 }, 'before')!;
  assert.equal(nested.data[0].title, 'Limites');
  const demoted = nested.data[0].sections![0];
  assert.equal(demoted.name, 'Suites');
  assert.deepEqual(demoted.subsections!.map(s => s.name), ['Suites arithmétiques', 'Suites géométriques']);
  assert.deepEqual(demoted.subsections![0].subsubsections!.map(s => s.name), ['Somme']);
  assert.deepEqual(nested.plan.selection, [{ chapterIndex: 0, sectionIndex: 0 }], 'coordonnées après retrait du chapitre');
});

test('structure : jamais dans son propre bloc, jamais de conversion avec perte', () => {
  const data = notebook();
  assert.equal(drop(data, { chapterIndex: 0, sectionIndex: 0 }, { chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0 }, 'after'), null);
  const deep = produce(data, draft => {
    (draft[0].sections![0].subsections![0] as any).subsubsections = [{ name: 'Trop profond' }];
  });
  assert.equal(drop(deep, { chapterIndex: 0 }, { chapterIndex: 1, sectionIndex: 0 }, 'after'), null, 'un niveau serait perdu');
  const described = produce(data, draft => { (draft[2] as any).description = 'Texte du chapitre'; });
  assert.equal(drop(described, { chapterIndex: 2 }, { chapterIndex: 1, sectionIndex: 0 }, 'after'), null, 'la description serait perdue');
});
