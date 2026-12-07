import { buildUnifiedClassPaletteMap } from '../src/features/dashboard/departmentPalette';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assignClassColors, classColorFamily, isClassColor } from '../src/domain/classes/classColors';
import type { ClassInfo } from '../src/types';

const classFor = (name: string, id: string): ClassInfo => ({
  name, id, cycle: 'lycee', subject: 'Mathématiques', teacherName: '', color: '', createdAt: '2026-09-01',
});

test('les familles restent reconnues mais chaque classe obtient une couleur distincte', () => {
  const families = [
    ['Tronc Commun Scientifique 1', 'Tronc Commun Lettres et Sciences Humaines 2', 'الجذع المشترك العلمي ٣'],
    ['1er Bac Sciences Expérimentales 1', '1er Bac Sciences Mathématiques 2', 'الأولى بكالوريا علوم رياضية ٣'],
    ['1er Bac Lettres et Sciences Humaines 1', 'الأولى بكالوريا آداب وعلوم إنسانية ٢'],
    ['2ème Bac Sciences Physiques 1', '2BAC SVT 2', 'الثانية بكالوريا علوم رياضية أ ٣'],
    ['2ème Bac Lettres 1', '2ème Bac Sciences Humaines 2', 'الثانية بكالوريا آداب ٣'],
    ['1er Bac Sciences Économiques et Gestion 1', 'الأولى بكالوريا علوم اقتصادية وتدبير ٢'],
    ['2ème Bac Sciences Économiques 1', '2ème Bac Sciences de Gestion Comptable 2'],
    ['1AC 1', 'الأولى إعدادي ٢'], ['2AC 1'], ['3AC 1'],
  ];
  const source = families.flatMap((names, family) => names.map((name, group) => classFor(name, `${family}-${group}`)));
  const migrated = assignClassColors(source);
  const colors = families.map((names, index) => {
    assert.ok(names.every(name => classColorFamily(name) === classColorFamily(names[0])), names.join(' / '));
    const members = migrated.filter(item => item.id.startsWith(`${index}-`));
    assert.equal(new Set(members.map(item => item.color)).size, names.length);
    return members[0].color;
  });
  assert.equal(new Set(colors).size, families.length);
  assert.equal(new Set(migrated.map(item => item.color)).size, source.length);
  assert.ok(migrated.every(item => isClassColor(item.color)));
  assert.deepEqual(assignClassColors([...source].reverse()).reverse(), migrated);
  assert.deepEqual(assignClassColors(JSON.parse(JSON.stringify(migrated))), migrated);
  assert.ok(assignClassColors(migrated).every((item, index) => item === migrated[index]));
  assert.ok(source.every(item => item.color === ''), 'la migration ne modifie pas la source');
});

test('ajout, suppression et renommage conservent les couleurs déjà attribuées', () => {
  const original = assignClassColors([classFor('1er Bac Sciences Mathématiques 1', 'science'), classFor('Ma classe libre', 'free')]);
  const added = assignClassColors([...original, classFor('1er Bac Sciences Expérimentales 9', 'new'), classFor('2ème Bac Lettres 1', 'letters')]);
  assert.deepEqual(added.slice(0, 2), original);
  assert.notEqual(added[0].color, added[2].color);
  assert.notEqual(added[0].color, added[3].color);
  assert.deepEqual(assignClassColors(added.slice(1)), added.slice(1));
  const renamed = assignClassColors(added.map(item => item.id === 'science' ? { ...item, name: '2ème Bac Lettres 3' } : item));
  assert.deepEqual(renamed.map(item => item.color), added.map(item => item.color));
  const collision = assignClassColors([classFor('1er Bac Sciences Mathématiques 1', 'science'), { ...classFor('Ma classe libre', 'free'), color: 'sky' }]);
  assert.notEqual(collision[0].color, collision[1].color);
});

test('les couleurs choisies restent intactes même pour plusieurs classes', () => {
  const source = ['2ème Bac Sciences Physiques 3', '2ème Bac SVT 2', '2ème Bac Sciences Physiques 4', 'Tronc Commun Lettres 6']
    .map((name, i) => ({ ...classFor(name, `class-${i}`), color: i === 3 ? 'mint' : 'indigo' }));
  assert.equal(assignClassColors(source), source);
  assert.deepEqual(assignClassColors(JSON.parse(JSON.stringify(source))), source);
});

test('les cartes du dashboard portent des pastilles distinctes sur une surface neutre', () => {
  const css = [new URL('../src/features/dashboard/classCardsBase.css', import.meta.url), new URL('../src/features/dashboard/classCards.css', import.meta.url)].map(url => readFileSync(url, 'utf8')).join('\n');
  assert.doesNotMatch(css, /\.class-card\[data-keep-tone="[^"]+"\]/, 'plus d’aplat pastel codé en dur par ton');
  assert.match(css, /--card-bg: hsl\(var\(--card\)\)/, 'la surface reste celle du thème');
  const classes = ['coral', 'lavender', 'mint', 'sky', 'sand', 'rose'].map((color, index) => ({ id: `c${index}`, color }));
  const tones = [...buildUnifiedClassPaletteMap(classes).values()].map(palette => palette.secondary);
  assert.equal(new Set(tones).size, 6, 'six classes, six pastilles distinctes');
});

test('classes de même niveau et filière obtiennent des couleurs d’arrière-plan distinctes et contrastées', () => {
  const commonClasses = [
    classFor('Tronc Commun Scientifique 1', 'tcs-1'),
    classFor('Tronc Commun Scientifique 2', 'tcs-2'),
    classFor('Tronc Commun Scientifique 3', 'tcs-3'),
  ];
  const assigned = assignClassColors(commonClasses);
  const colors = assigned.map(c => c.color);
  assert.equal(new Set(colors).size, 3, 'chaque groupe de Tronc Commun a sa propre couleur');
  assert.notEqual(colors[0], colors[1]);
  assert.notEqual(colors[1], colors[2]);
  assert.notEqual(colors[0], colors[2]);

  const bacClasses = [
    classFor('2ème Bac Sciences Physiques 1', '2bac-1'),
    classFor('2ème Bac Sciences Physiques 2', '2bac-2'),
  ];
  const assignedBac = assignClassColors(bacClasses);
  assert.notEqual(assignedBac[0].color, assignedBac[1].color, 'les groupes 2BAC PC ont des couleurs distinctes');
});

