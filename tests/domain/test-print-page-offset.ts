import test from 'node:test';
import assert from 'node:assert/strict';
import { firstSelectedRow, pagesBeforeSelection, type PrintRowMarker } from '../../src/infrastructure/printing/pageOffset';
import { printPageRule } from '../../src/features/editor/printViewModel';
import { createPrintSelection, collectSessionDates, headingOwners, printDateKey } from '../../src/infrastructure/printing/printMeta';
import type { LessonsData } from '../../src/types';

const marker = (dates: string[], structural = false): PrintRowMarker => ({ dates, structural });
const input = (heights: number[]) => ({ pageHeight: 1000, leadHeight: 200, headHeight: 40, trailerHeight: 90, rows: heights.map(height => ({ height, avoid: true })) });

test('numérotation virtuelle : aucune page ne précède la première séance du cahier', () => {
  const markers = [marker([], true), marker(['2026-09-14']), marker(['2026-09-21'])];
  assert.equal(pagesBeforeSelection(input([40, 300, 300]), markers, new Set(['2026-09-14'])), 0);
});

test('numérotation virtuelle : les pages du cahier complet avant la sélection sont comptées', () => {
  // 200 (en-tête) + 40 + 2 × 300 en page 1 ; 40 (thead) + 3 × 300 en page 2.
  const markers = [marker([], true), ...['01', '02', '03', '04', '05'].map(day => marker([`2026-09-${day}`])), marker(['2026-10-01'])];
  const pages = pagesBeforeSelection(input([40, 300, 300, 300, 300, 300, 300]), markers, new Set(['2026-10-01']));
  assert.equal(pages, 2, 'la sélection commence sur une feuille neuve : page 3');
});

test('numérotation virtuelle : le titre de chapitre qui ouvre la séance choisie appartient au tirage', () => {
  const markers = [marker(['2026-09-14']), marker([], true), marker([], true), marker(['2026-09-21'])];
  assert.equal(firstSelectedRow(markers, new Set(['2026-09-21'])), 1);
  assert.equal(firstSelectedRow(markers, new Set(['2027-01-01'])), -1);
});

test('règle de page : un tirage partiel reprend au bon numéro sans total trompeur', () => {
  const rule = printPageRule(true, false, 7);
  assert.match(rule, /@page cahier:first \{ counter-increment: page 7; \}/);
  assert.doesNotMatch(rule, /counter\(pages\)/);
  // « Page n » seul : un total propre au lot serait faux une fois les parties réunies.
  assert.doesNotMatch(printPageRule(true, false, 1), /counter\(pages\)/);
  assert.match(printPageRule(true, false, 1), /counter\(page\)/);
  assert.doesNotMatch(printPageRule(true, true, 1), /counter-increment/);
  assert.match(printPageRule(false, false, 7), /content: none/);
  assert.doesNotMatch(printPageRule(false, false, 7), /counter-increment/);
});

const notebook: LessonsData = [{
  type: 'chapter', title: 'Chapitre 1', items: [], sections: [
    { name: 'Section A', date: '2026-09-14', items: [
      { type: 'exercice', title: 'Exo 1', description: 'énoncé', date: '2026-09-14' },
      { type: 'exercice', title: 'Exo non daté de la séance', description: 'suite' },
    ] },
    { name: 'Section B', items: [
      { type: 'exercice', title: 'Exo 2', description: 'énoncé 2', date: '2026-09-21' },
      { type: 'exercice', title: 'Exo planifié', description: 'à venir' },
    ] },
  ],
} as any];

test('tirage partiel : seul le contenu des séances choisies, titres de contexte marqués', () => {
  const selection = createPrintSelection(notebook, ['2026-09-21']) as any;
  assert.equal(selection.length, 1);
  assert.equal(selection[0]._printContext, true);
  assert.deepEqual(selection[0].sections.map((s: any) => s.name), ['Section B']);
  assert.equal(selection[0].sections[0]._printContext, true);
  assert.deepEqual(selection[0].sections[0].items.map((i: any) => i.title), ['Exo 2'], 'le contenu non daté hors séance reste dehors');
  assert.equal(selection[0].sections[0].items[0]._printContext, undefined);
});

test('tirage partiel : le contenu non daté placé sous une séance choisie l’accompagne', () => {
  const selection = createPrintSelection(notebook, ['2026-09-14']) as any;
  const section = selection[0].sections[0];
  assert.equal(section.name, 'Section A');
  assert.equal(section._printContext, undefined, 'la section datée choisie est imprimée entièrement');
  assert.deepEqual(section.items.map((i: any) => i.title), ['Exo 1', 'Exo non daté de la séance']);
});

test('clé de séance : plages et dates multiples utilisent la première date reconnue', () => {
  assert.equal(printDateKey('Du 2026-09-14 au 2026-09-16'), '2026-09-14');
  assert.equal(printDateKey('14/09/2026 et 21/09/2026'), '2026-09-14');
  assert.equal(printDateKey('  '), '');
  const ranged: LessonsData = [{ type: 'chapter', title: 'C', items: [{ type: 'exercice', title: 'E', date: 'Du 2026-09-14 au 2026-09-16' }] } as any];
  assert.deepEqual(collectSessionDates(ranged), ['2026-09-14']);
  assert.equal((createPrintSelection(ranged, ['2026-09-14']) as any)[0].items.length, 1);
});

test('tirage partiel : les repères de plan gardent leur position dans le cahier complet', () => {
  const selection = createPrintSelection(notebook, ['2026-09-21'], false) as any;
  assert.equal(selection[0].sections[0].name, 'Section B');
  assert.equal(selection[0].sections[0]._printLabel, 'B', 'la deuxième section reste « B » même seule sur le papier');
});

/* Classeur continu : un tirage partiel rejoint des feuilles déjà imprimées. */
const continuous: LessonsData = [
  { type: 'chapter', title: 'Dérivation', items: [], sections: [
    { name: 'Concavité', items: [], subsections: [
      { name: 'Points d’inflexion', items: [{ type: 'définition', title: 'Inflexion', date: '2026-11-02' }] },
      { name: 'Position relative', items: [{ type: 'méthode', title: 'Étudier la position', date: '2026-11-09' }] },
    ] },
  ] },
  { type: 'chapter', title: 'Suites numériques', items: [], sections: [
    { name: 'Généralités', items: [{ type: 'définition', title: 'Suite', date: '2026-11-09' }] },
  ] },
] as any;

test('classeur continu : la séance propriétaire d’un titre est la première séance qu’il ouvre', () => {
  const owners = headingOwners(continuous);
  const byTitle = new Map([...owners].map(([node, date]) => [(node as any).title ?? (node as any).name, date]));
  assert.equal(byTitle.get('Dérivation'), '2026-11-02');
  assert.equal(byTitle.get('Concavité'), '2026-11-02');
  assert.equal(byTitle.get('Position relative'), '2026-11-09');
  assert.equal(byTitle.get('Suites numériques'), '2026-11-09', 'un chapitre ouvert au milieu de la séance lui appartient');
});

test('classeur continu : les titres ouverts par une séance antérieure ne sont pas répétés', () => {
  const selection = createPrintSelection(continuous, ['2026-11-09'], true) as any;
  assert.equal(selection[0]._printHidden, true, 'chapitre « Dérivation » déjà dans le classeur');
  assert.equal(selection[0].sections[0]._printHidden, true, 'paragraphe « Concavité » déjà dans le classeur');
  const position = selection[0].sections[0].subsections[0];
  assert.equal(position.name, 'Position relative');
  assert.equal(position._printHidden, undefined, 'le sous-titre qui ouvre la séance est imprimé');
  assert.equal(position._printLabel, '2', 'et garde son numéro du cahier complet');
  assert.equal(selection[1]._printHidden, undefined, '« Suites numériques » s’ouvre dans la séance choisie');
});

test('classeur continu : la règle ne dépend pas de l’historique d’impression', () => {
  // Séance précédente jamais imprimée par l'application (écrite à la main,
  // imprimée ailleurs…) : son titre est quand même dans le classeur.
  const alone = createPrintSelection(continuous, ['2026-11-09']) as any;
  assert.equal(alone[0]._printHidden, true, '« Dérivation » appartient au 02/11, pas au tirage');
  const both = createPrintSelection(continuous, ['2026-11-02', '2026-11-09']) as any;
  assert.equal(both[0]._printHidden, undefined, 'imprimé avec sa propre séance');
  assert.equal(both[0]._printContext, true, 'titre de contexte, sans date propre');
});

test('classeur continu : un chapitre repris réimprime son titre avec la séance où le cours y revient', () => {
  const resumed = [
    { type: 'chapter', title: 'Suites', sections: [{ name: 'Arithmétiques', items: [{ type: 'cours', title: 'Définition', date: '2026-09-07' }] }] },
    { type: 'chapter', title: 'Dérivation', sections: [{ name: 'Nombre dérivé', items: [{ type: 'cours', title: 'Définition', date: '2026-10-05' }] }] },
    { type: 'chapter', title: 'Suites', continues: true, sections: [{ name: 'Géométriques', items: [{ type: 'cours', title: 'Définition', date: '2026-11-02' }] }] },
  ] as any;
  const selection = createPrintSelection(resumed, ['2026-11-02']) as any;
  assert.equal(selection.length, 1);
  assert.equal(selection[0].title, 'Suites');
  assert.equal(selection[0]._printHidden, undefined, 'le retour au chapitre s’annonce sur la feuille');
  assert.equal(selection[0].sections[0]._printLabel, 'B', 'le paragraphe garde sa lettre dans le chapitre entier');
});
