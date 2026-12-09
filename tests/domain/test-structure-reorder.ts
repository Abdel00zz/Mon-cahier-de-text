import assert from 'node:assert/strict';
import test from 'node:test';
import { produce } from 'immer';
import { applyContentDrop, planContentDrop, selectionAfterDrop } from '../../src/domain/notebook/contentReorder';
import { applyContentEdit } from '../../src/domain/notebook/contentEditing';
import { chapterParts } from '../../src/domain/notebook/chapterParts';
import { buildContentNumbers } from '../../src/domain/notebook/contentNumbering';
import { buildSessionTargets } from '../../src/domain/notebook/contentEditing';
import { buildLessonRows, indicesKey } from '../../src/domain/notebook/lessonRows';
import type { Indices, LessonsData } from '../../src/types';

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

test('structure : un chapitre reste un chapitre — intercalé, il coupe l’autre en « début » et « suite »', () => {
  const data = notebook();
  // Le professeur a commencé « Suites », traité « Dérivation », puis repris « Suites ».
  const moved = drop(data, { chapterIndex: 2 }, { chapterIndex: 0, sectionIndex: 0 }, 'after')!;
  assert.ok(moved);
  assert.deepEqual(moved.data.map(c => [c.type, c.title, c.continues ?? false]), [
    ['chapter', 'Suites', false], ['chapter', 'Dérivation', false], ['chapter', 'Suites', true], ['chapter', 'Limites', false],
  ]);
  assert.deepEqual(moved.data[0].sections!.map(s => s.name), ['Suites arithmétiques']);
  assert.deepEqual(moved.data[0].items, data[0].items, 'le contenu propre du chapitre reste au début');
  assert.equal(moved.data[1], data[2], 'chapitre déplacé intact : type, titre et contenus');
  assert.deepEqual(moved.data[2].sections!.map(s => s.name), ['Suites géométriques']);
  assert.equal(moved.data[2].sections![0], data[0].sections![1], 'paragraphes repris intacts');
  assert.deepEqual(moved.plan.selection, [{ chapterIndex: 1 }]);
  assert.deepEqual(selectionAfterDrop(data, moved.plan), [{ chapterIndex: 1 }]);
});

test('structure : aux bords d’un chapitre, pas de suite vide', () => {
  // Après le dernier paragraphe : le chapitre se range simplement après.
  const after = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 1, sectionIndex: 0 }, 'after')!;
  assert.deepEqual(after.data.map(c => c.title), ['Suites', 'Limites', 'Dérivation']);
  assert.equal(after.data.some(c => c.continues), false);
  // Avant le premier paragraphe d'un chapitre sans contenu propre : avant lui.
  const before = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 1, sectionIndex: 0 }, 'before')!;
  assert.deepEqual(before.data.map(c => c.title), ['Suites', 'Dérivation', 'Limites']);
  assert.deepEqual(before.plan.selection, [{ chapterIndex: 1 }]);
  // Chapitre déposé avant/après un autre chapitre : réordonnancement simple.
  const reordered = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 0 }, 'before')!;
  assert.deepEqual(reordered.data.map(c => c.title), ['Dérivation', 'Suites', 'Limites']);
});

test('structure : retirer le chapitre intercalé ressoude les deux parties', () => {
  const split = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 0, sectionIndex: 0 }, 'after')!.data;
  // « Dérivation » repart en fin de cahier : « Suites » et sa suite redeviennent voisines.
  const healed = drop(split, { chapterIndex: 1 }, { chapterIndex: 3 }, 'after')!;
  assert.deepEqual(healed.data.map(c => [c.title, c.continues ?? false]), [['Suites', false], ['Limites', false], ['Dérivation', false]]);
  assert.deepEqual(healed.data[0].sections!.map(s => s.name), ['Suites arithmétiques', 'Suites géométriques']);
  assert.deepEqual(selectionAfterDrop(split, healed.plan), [{ chapterIndex: 2 }], 'la sélection suit le chapitre déplacé');
});

test('structure : la suite garde le numéro du chapitre, ses lettres et ses compteurs', () => {
  const split = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 0, sectionIndex: 0 }, 'after')!.data;
  const parts = chapterParts(split);
  assert.deepEqual(parts.get(2), { root: 0, sectionOffset: 1 });
  const legacy = buildContentNumbers(split, false);
  assert.equal(legacy.get(indicesKey({ chapterIndex: 2, sectionIndex: 0 })), 'B', 'le paragraphe repris reste « B »');
  const styled = buildContentNumbers(split, { enabled: true, structureStyle: 'decimal' } as any);
  assert.equal(styled.get(indicesKey({ chapterIndex: 2 })), '1', 'même numéro que le début du chapitre');
  assert.equal(styled.get(indicesKey({ chapterIndex: 1 })), '2');
  assert.equal(styled.get(indicesKey({ chapterIndex: 3 })), '3');
  assert.equal(styled.get(indicesKey({ chapterIndex: 2, sectionIndex: 0 })), '1.2');
  const exercises = buildContentNumbers(split, true);
  assert.equal(exercises.get(indicesKey({ chapterIndex: 2, sectionIndex: 0, itemIndex: 0 })), '2', 'Exercice 2 après Exercice 1');
});

test('structure : renommer un chapitre repris renomme toutes ses parties', () => {
  const split = drop(notebook(), { chapterIndex: 2 }, { chapterIndex: 0, sectionIndex: 0 }, 'after')!.data;
  const renamed = produce(split, draft => { assert.equal(applyContentEdit(draft, [{ chapterIndex: 2 }], { title: 'Suites numériques' }), true); });
  assert.deepEqual(renamed.map(c => c.title), ['Suites numériques', 'Dérivation', 'Suites numériques', 'Limites']);
});

test('structure : jamais dans son propre bloc', () => {
  const data = notebook();
  assert.equal(drop(data, { chapterIndex: 0, sectionIndex: 0 }, { chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0 }, 'after'), null);
  assert.equal(drop(data, { chapterIndex: 0 }, { chapterIndex: 0, sectionIndex: 1 }, 'after'), null);
});
