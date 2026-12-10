import { readIndexCss } from '../readIndexCss';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { produce } from 'immer';
import type { ClassInfo, Indices, LessonsData } from '../../src/types';
import { buildLessonRows, filterLessonRows, indicesKey } from '../../src/domain/notebook/lessonRows';
import { buildContentDateOrder, dateOrderWarnings, selectionDateOrder } from '../../src/domain/calendar/dateOrder';
import { applySessionEdit, readSessionSelection } from '../../src/domain/notebook/sessionEditing';
import { abbreviateClassName, scheduleClassLabel } from '../../src/domain/classes/classAbbreviation';
import { teachesSeveralSubjects, collectTeacherSubjects, subjectKey } from '../../src/domain/classes/subjectScope';
import { classCardLabelFor, classIdentityFor } from '../../src/domain/classes/classIdentity';
import { CLASS_LEVELS_BY_CYCLE } from '../../src/constants/class-levels';
import { ClassCard } from '../../src/features/dashboard/ClassCard';
import { dateTimeFormat, numberFormat } from '../../src/lib/formatters';
import { buildContentNumbers } from '../../src/domain/notebook/contentNumbering';
import { ContentRenderer } from '../../src/features/editor/ContentRenderer';
import { contentBadgeClass } from '../../src/constants/type-keys';
import { SUBJECTS } from '../../src/constants/subjects';
import { SUBJECT_ABBREV_MAP } from '../../src/constants/type-keys';
import { groupLessonRows } from '../../src/domain/notebook/tableRows';
import { findItem, addItem, addSection, moveWithinParent, canMoveWithinParent, deleteStructuralNodePromotingChildren } from '../../src/domain/notebook/dataUtils';
import { prepareImportedLessons } from '../../src/domain/notebook/importPipeline';
import { renderDescriptionWithBold } from '../../src/components/typography/textFormat';
import { hasMathContent, hasMathSyntax, splitMathText } from '../../src/lib/text/math';
import { detectTextDirection, textDirectionAttribute } from '../../src/lib/text/textDirection';
import { titleDirection } from '../../src/domain/notebook/contentDirection';
import { listViewport, visibleRange } from '../../src/platform/virtualGeometry';
import { MainTable } from '../../src/features/editor/MainTable';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import { hasOnlyPristineStarterDiagnostic, withStarterDiagnostic } from '../../src/domain/notebook/starterDiagnostic';
import { validateSessionDate, toDisplayWarnings } from '../../src/domain/calendar/dateValidation';
import { countExpectedSessions, countSchoolDaysBetween, isWeeklyRestDay, type HolidayCalendar } from '../../src/domain/calendar/calendar';
import { SelectionBar } from '../../src/features/editor/SelectionBar';
import { assignClassColors, classColorAttributes, isClassColor } from '../../src/domain/classes/classColors';
import { insertFreeContent } from '../../src/domain/notebook/freeContent';
import { applyRemarkEdit, buildContentMoveTargets, buildSessionTargets, orderDeletionsDeepestFirst } from '../../src/domain/notebook/contentEditing';
import { applyContentDrop, applyContentMove, applyContentRelocation, applyContentTransfer, planContentDrop, planContentMove, planContentRelocation, planContentTransfer } from '../../src/domain/notebook/contentReorder';
import { isFreeContent } from '../../src/domain/notebook/freeLineType';
import { assertValidClasses, assertValidLessonsPayload } from '../../api/_lib/validate';
import { filterLessonsByDates } from '../../src/infrastructure/printing/printMeta';
import { analyzeContentJson, locateJsonError } from '../../src/domain/notebook/contentDiagnostics';

test('séance : date et remarque forment une seule mutation, les cibles invalides ne modifient rien', () => {
  const source: LessonsData = [{ type: 'chapter', title: 'A', items: [
    { type: 'cours', title: 'A', date: '2026-09-21', remark: 'Avant' },
    { type: 'exercice', title: 'B', date: '2026-09-21' },
  ] }];
  const targets = [{ chapterIndex: 0, itemIndex: 0 }, { chapterIndex: 0, itemIndex: 1 }];
  const result = produce(source, draft => { assert.equal(applySessionEdit(draft, targets, { date: '2026-09-22', remark: 'Après' }), true); });
  assert.deepEqual(result[0].items?.map(item => [item.date, item.remark]), [
    ['2026-09-22', undefined], ['2026-09-22', 'Après'],
  ]);
  assert.equal(source[0].items?.[0].remark, 'Avant');
  const refused = produce(source, draft => {
    assert.equal(applySessionEdit(draft, [...targets, { chapterIndex: 8 }], { date: '' }), false);
  });
  assert.equal(refused, source);
});

test('séance : modifier uniquement la remarque conserve les dates multiples et les valeurs non touchées', () => {
  const source: LessonsData = [
    { type: 'evaluation_diagnostic', title: 'Bilan', date: '2026-09-21', remark: 'A' },
    { type: 'evaluation_diagnostic', title: 'Bilan', date: '2026-09-22', remark: 'B' },
  ];
  const targets = [{ chapterIndex: 0 }, { chapterIndex: 1 }];
  const selection = readSessionSelection(source, [...targets, targets[0]])!;
  assert.equal(selection.targets.length, 2);
  assert.equal(selection.mixedDates, true);
  assert.equal(selection.mixedRemarks, true);
  const remarkOnly = produce(source, draft => { applySessionEdit(draft, targets, { remark: 'Commun' }); });
  assert.deepEqual(remarkOnly.map(item => item.date), ['2026-09-21', '2026-09-22']);
  const dateOnly = produce(source, draft => { applySessionEdit(draft, targets, { date: '' }); });
  assert.deepEqual(dateOnly.map(item => item.remark), [undefined, undefined]);
  assert.equal(produce(source, draft => { applySessionEdit(draft, targets, {}); }), source);
});

test('séance : la chronologie encadre une sélection non datée sans comparer ses anciennes dates entre elles', () => {
  const source: LessonsData = [{ type: 'chapter', title: 'A', items: [
    { type: 'cours', date: '2026-09-21' }, { type: 'cours' },
    { type: 'cours', date: '2026-09-22' }, { type: 'cours', date: '2026-09-25' },
  ] }];
  const order = selectionDateOrder(source, [{ chapterIndex: 0, itemIndex: 1 }, { chapterIndex: 0, itemIndex: 2 }]);
  assert.deepEqual(order, { previous: '2026-09-21', following: '2026-09-25' });
  assert.equal(dateOrderWarnings('2026-09-20', order).length, 1);
  assert.equal(dateOrderWarnings('2026-09-24', order).length, 0);
  assert.deepEqual(selectionDateOrder([{ type: 'evaluation_diagnostic', title: 'Test' }, ...source], [{ chapterIndex: 0 }]), {});
});

/** Nombre de nœuds d'un type donné dans l'arbre source (plan inchangé par une ligne libre). */
const buildContentRowsCount = (data: LessonsData, type: string): number =>
  buildLessonRows(data).filter(row => (row.data as { type?: string }).type === type).length;

test('couleurs : choix conservés et attribution stable après tri, renommage et aller-retour serveur', () => {
  const source = Array.from({ length: 120 }, (_, i) => ({ ...dateClass, name: 'Ma classe libre', id: `class-${i}`, color: i < 3 ? 'sky' : '' }));
  const assigned = assignClassColors(source);
  assert.equal(new Set(assigned.map(c => c.color)).size, 118);
  assert.ok(assigned.slice(0, 3).every(c => c.color === 'sky'));
  assert.ok(assigned.every(c => isClassColor(c.color)));
  assert.deepEqual(assignClassColors([...source].reverse()).reverse(), assigned);
  const roundtrip = assignClassColors(assertValidClasses(JSON.parse(JSON.stringify(assigned))));
  assert.deepEqual(roundtrip.map(c => c.color), assigned.map(c => c.color));
  const renamed = assigned.slice(1).map(c => ({ ...c, name: 'Nouveau nom' }));
  assert.deepEqual(assignClassColors(renamed).map(c => c.color), renamed.map(c => c.color));
  const added = assignClassColors([...renamed, { ...dateClass, name: 'Ma classe libre', id: 'new', color: '' }]);
  assert.deepEqual(added.slice(0, -1), renamed);
  assert.ok(!renamed.some(c => c.color === added[added.length - 1].color));
  assert.ok(classColorAttributes(assigned.find(c => c.color.startsWith('class-hue:'))!).style);
  assert.equal(isClassColor('url(javascript:alert(1))'), false);
  assert.ok(source.some(c => c.color === ''));
});

test('ligne libre : créée à l’endroit de l’élément, hors plan, sans numérotation', () => {
  // 1. Sans ancre : ajout à la racine, comme avant.
  let data = produce([] as LessonsData, draft => insertFreeContent(draft, undefined, {}, 'one'));
  data = produce(data, draft => insertFreeContent(draft, undefined, {}, 'two'));
  assert.equal(data.length, 2);
  assert.ok(data.every(row => row.type === 'free' && row.title === '' && row.description === ''));
  assert.equal(groupLessonRows(buildLessonRows(data)).renderRows.length, 2);
  assert.equal(buildContentNumbers(data).size, 0);

  // 2. Ancre = ligne de contenu : la ligne libre naît JUSTE APRÈS elle, dans sa
  //    propre liste — elle n'est plus renvoyée à la racine du cahier.
  const tree: LessonsData = [{ type: 'chapter', title: 'Chapitre', sections: [{ name: 'Section', items: [{ type: 'exercice', title: 'Avant', description: '' }] }] }];
  const afterItem = produce(tree, draft => insertFreeContent(draft, { chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }, { description: '$x^2$' }, 'nested'));
  assert.equal(afterItem.length, 1);
  assert.equal(afterItem[0].sections![0].items!.length, 2);
  assert.equal(afterItem[0].sections![0].items![1].type, 'free');
  assert.equal(tree[0].sections![0].items!.length, 1);

  // 3. Ancre = titre (section) : elle se pose directement SOUS le titre.
  const underSection = produce(afterItem, draft => insertFreeContent(draft, { chapterIndex: 0, sectionIndex: 0 }, { title: 'Note' }, 'sous-titre'));
  assert.equal(underSection[0].sections![0].items!.length, 3);
  assert.equal(underSection[0].sections![0].items![0].title, 'Note');

  // 4. Ancre = une autre ligne libre : elle reste une VOISINE, jamais un parent.
  const sibling = produce(underSection, draft => insertFreeContent(draft, { chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }, {}, 'voisine'));
  assert.equal(sibling[0].sections![0].items![1]._tempId, 'voisine');
  assert.equal((sibling[0].sections![0].items![0] as { items?: unknown }).items, undefined);

  // 5. Hors plan : aucun numéro consommé, aucun ancêtre, un seul chapitre.
  const rows = buildLessonRows(underSection);
  const freeRow = rows.find(row => row.elementType === 'item'
    && isFreeContent(row.data) && (row.data as { title?: string }).title === 'Note')!;
  assert.equal(freeRow.indices.sectionIndex, 0);
  assert.equal(freeRow.indices.itemIndex, 0);
  assert.equal(buildContentNumbers(underSection).size, buildContentNumbers(tree).size);
  assert.equal(buildContentRowsCount(underSection, 'chapter'), 1);
});

test('ligne libre : texte, LaTeX et retour au vide survivent à la synchronisation, import et filtre impression', () => {
  for (const description of ['', 'Texte du professeur\n\\(x^2 + \\frac{1}{2}\\)\nنص حر']) {
    const data: LessonsData = [{ type: 'free', title: '', description, date: '2026-09-21' }, { type: 'free', title: '', description: '' }];
    const before = JSON.stringify(data);
    const payload = assertValidLessonsPayload(JSON.parse(JSON.stringify([{ classId: 'test', lessonsData: data, contentDirection: 'rtl' }])), new Set(['test']));
    assert.deepEqual(payload[0].lessonsData, data);
    const imported = prepareImportedLessons(payload[0].lessonsData).lessonsData.filter(item => item.type === 'free');
    assert.equal(imported.length, 2);
    assert.equal(imported[0].description, description);
    assert.equal(imported[1].title, '');
    assert.equal(filterLessonsByDates(data, ['2026-09-21'])[0].description, description);
    assert.equal(JSON.stringify(data), before);
  }
});

test('ligne libre : repère écran seulement, contenu imprimé même si les descriptions sont masquées', () => {
  const render = (description: string, isPrint: boolean) => renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ContentRenderer, { data: { type: 'free', title: '', description }, indices: { chapterIndex: 0 }, elementType: 'item', isPrint, showDescriptions: false }),
  }));
  assert.match(render('', false), /à remplir/);
  assert.doesNotMatch(render('', true), /à remplir|editor-kind-badge/);
  const printed = render('Texte libre $x^2$', true);
  assert.ok(printed.includes('Texte libre') && printed.includes('class="katex"'), 'La formule est composée sur le papier');
  assert.match(render('', true), /editor-free-content/);
});

test('direction : c’est la langue du texte qui décide, bloc par bloc', () => {
  const tagWithClass = (html: string, className: string): string => {
    const match = html.match(new RegExp(`<[a-z]+[^>]*\\b${className}\\b[^>]*>`));
    assert.ok(match, `Balise ${className} absente du rendu`);
    return match[0];
  };
  const render = (data: Record<string, unknown>, elementType: 'item' | 'chapter' | 'section' = 'item') => renderToStaticMarkup(
    React.createElement(LocaleProvider, { locale: 'fr', children:
      React.createElement(ContentRenderer, { data, indices: { chapterIndex: 0 }, elementType, showDescriptions: true }),
    }),
  );

  // Arabe dès la première lettre : le titre et la description passent en RTL,
  // même dans un cahier latin.
  const arabic = render({ type: 'exercice', title: 'الاشتقاق والتقابل', description: 'نشتق الدالة على مجال' });
  assert.ok(tagWithClass(arabic, 'editor-type-item-title').includes('dir="rtl"'));
  assert.ok(tagWithClass(arabic, 'editor-type-description').includes('dir="rtl"'));

  // Latin : LTR, explicitement (le bloc ne dépend plus du parent).
  const latin = render({ type: 'exercice', title: 'Dérivation', description: 'Étudier la fonction' });
  assert.ok(tagWithClass(latin, 'editor-type-item-title').includes('dir="ltr"'));

  // Titre latin + description arabe : les deux blocs divergent.
  const mixed = render({ type: 'exercice', title: 'Dérivation', description: 'نشتق الدالة' });
  assert.ok(tagWithClass(mixed, 'editor-type-item-title').includes('dir="ltr"'));
  assert.ok(tagWithClass(mixed, 'editor-type-description').includes('dir="rtl"'));

  // Formule en tête : les lettres latines du LaTeX ne doivent pas imposer LTR.
  const mathFirst = render({ type: 'définition', title: '$f(x)=x^2$ الدالة المربعة' });
  assert.ok(tagWithClass(mathFirst, 'editor-type-item-title').includes('dir="rtl"'));

  // Chiffres et ponctuation seuls : aucune décision, la direction reste héritée.
  const numeric = render({ type: 'exercice', title: '12 + 3,5 = ?' });
  assert.equal(tagWithClass(numeric, 'editor-type-item-title').includes('dir='), false);

  // Titres de structure et ligne libre suivent la même règle.
  assert.ok(render({ type: 'chapter', title: 'الوحدة الأولى' }, 'chapter').includes('dir="rtl"'));
  assert.match(render({ type: 'section', name: 'الدوال العددية' }, 'section'), /dir="rtl"/);
  assert.ok(render({ type: 'free', title: '', description: 'ملاحظة الأستاذ' }).includes('dir="rtl"'));
});

test('direction : formules, chiffres arabes et texte vide ne tranchent jamais', () => {
  // Rien de décisif : l'appelant conserve la direction du cahier.
  for (const nothing of [undefined, null, '', '   ', '12 + 3,5 = ?', '١٢٣، ؟', '... (42) —', '$\\frac{1}{2}$', '$$\\lim_{x\\to a} f(x)$$', '\\(a+b\\)']) {
    assert.equal(detectTextDirection(nothing), null, `Aucune direction attendue pour ${JSON.stringify(nothing)}`);
  }
  // La première lettre décide, les chiffres qui la précèdent sont neutres.
  assert.equal(detectTextDirection('132 ملاحظة'), 'rtl');
  assert.equal(detectTextDirection('ملاحظة'), 'rtl');
  assert.equal(detectTextDirection('  Remarque'), 'ltr');
  assert.equal(detectTextDirection('12 exercices'), 'ltr');
  // Une formule en tête ne bascule pas la phrase en LTR.
  assert.equal(detectTextDirection('$x^2$ ملاحظة'), 'rtl');
  assert.equal(detectTextDirection('$$\\lim f$$ ملاحظة'), 'rtl');
  assert.equal(detectTextDirection('\\(a+b\\) ملاحظة'), 'rtl');
  assert.equal(detectTextDirection('مثال $x^2$'), 'rtl');
  // Multiligne : seule la première ligne porte du texte.
  assert.equal(detectTextDirection('\n\n الاشتقاق'), 'rtl');
});

test('emploi du temps : abréviations compactes sans niveau dupliqué ni confusion de filière', () => {
  const label = (name: string) => scheduleClassLabel(classIdentityFor(name), 'fr', true);
  assert.equal(label('2ème Bac Sciences Physiques 3'), '2B·PC·3');
  assert.equal(label('Tronc Commun Scientifique 2'), 'TC·S·2');
  assert.equal(label('1er Bac Sciences Expérimentales 1'), '1B·SEXP·1');
  assert.equal(label('2ème Bac Sciences Économiques 1'), '2B·SECO·1');
});

const dateCalendar: HolidayCalendar = {
  version: 1, pays: 'MA', fuseau: 'Africa/Casablanca',
  anneeScolaire: { libelle: '2026-2027', debut: '2026-09-07', fin: '2027-07-03' },
  joursFeries: [], vacances: [],
};
const dateClass: ClassInfo = { id: 'sunday-test', name: '1AC 1', subject: 'Mathématiques', cycle: 'college', teacherName: '', createdAt: '2026-09-07', color: 'blue' };

test('dimanche : avertissement autonome, traduit, sans doublon horaire ; samedi ouvré', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    for (const slots of [[], [{ weekday: 1 }], [{ weekday: 0 }]]) {
      const warnings = validateSessionDate('2026-09-13', dateClass, { schedules: [{ classId: dateClass.id, slots }] }, locale, dateCalendar);
      assert.deepEqual(warnings.map(warning => warning.type), ['weekly-rest']);
      assert.ok(!warnings[0].message.includes('dateWarning.'));
      assert.deepEqual(toDisplayWarnings(warnings, '2026-09-13', '2026-09-21'), warnings);
    }
  }
  assert.equal(validateSessionDate('2026-09-12', dateClass, {}, 'fr', dateCalendar).length, 0);
  assert.equal(validateSessionDate('2026-09-14', dateClass, {}, 'fr', dateCalendar).length, 0);
  assert.equal(validateSessionDate('2026-02-31', dateClass, {}, 'fr', dateCalendar)[0].type, 'invalid');
  assert.equal(isWeeklyRestDay('2026-02-31'), false);
  assert.equal(isWeeklyRestDay(''), false);
});

test('dimanche : les alertes férié/absence restent distinctes, aucun jour déplacé', () => {
  const date = '2026-09-13';
  const config = { absences: [{ debut: date, fin: date, motif: 'Absence' }] };
  const cal = { ...dateCalendar, joursFeries: [{ date, nom: 'Férié test', type: 'national' as const }] };
  const before = JSON.stringify({ config, cal });
  const warnings = validateSessionDate(date, dateClass, config, 'fr', cal);
  assert.deepEqual(warnings.map(warning => warning.type), ['weekly-rest', 'holiday', 'absence']);
  assert.equal(JSON.stringify({ config, cal }), before);
});

test('dimanche : aucun retard fictif avec un ancien horaire dimanche, samedi conservé', () => {
  const slots = [{ weekday: 0 }, { weekday: 6 }];
  assert.equal(countExpectedSessions('2026-09-12', '2026-09-13', slots, dateCalendar), 1);
  assert.equal(countSchoolDaysBetween('2026-09-12', '2026-09-13', [0, 6], dateCalendar), 1);
});

test('barre de sélection : ni compteur ni bouton fermer, actions adaptées et verrouillées pendant le calcul', () => {
  const noop = () => {};
  const props = { count: 2, hasDate: true, canAdd: true, canAssignDate: true, canEdit: true,
    onAdd: noop, onAssignDate: noop, onAssignToday: noop, onClearDate: noop, onEdit: noop, onDelete: noop, onClear: noop };
  const render = (overrides = {}) => renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(SelectionBar, { ...props, ...overrides }),
  }));
  assert.equal(render({ count: 0 }), '');
  const html = render({ isPending: true });
  assert.match(html, /role="toolbar"/);
  assert.match(html, /aria-busy="true"/);
  // Plus de bouton fermer ni de compteur visible : le nombre n'est annoncé qu'aux lecteurs d'écran.
  assert.ok(!html.includes('Annuler la sélection'));
  assert.match(html, /class="sr-only"[^>]*>2 sélectionné\(s\)/);
  assert.equal((html.match(/<button\b/g) ?? []).length, 4);
  assert.equal((html.match(/disabled=""/g) ?? []).length, 4);
  // Tout porte déjà la date du jour : « Aujourd'hui » disparaît.
  const today = render({ allToday: true });
  assert.ok(!today.includes('Aujourd’hui') && (today.match(/<button\b/g) ?? []).length === 3);
  assert.ok(!html.includes('overflow-x-auto'));
});

const fixture: LessonsData = [
  { type: 'chapter', title: 'Premier', items: [{ type: 'exercice', title: 'Autre' }] },
  { type: 'chapter', title: 'Deuxième', sections: [
    { name: 'A', items: [{ type: 'exercice', title: 'Ignoré' }] },
    { name: 'B', subsections: [{ name: 'Sous-section', items: [
      { type: 'exercice', title: 'Ignoré aussi' },
      { type: 'exercice', title: 'Cible', page: 42 },
    ] }] },
  ] },
];

test('diagnostic initial : création et import commencent exactement une fois par le type dédié', () => {
  const manual = withStarterDiagnostic([{ type: 'chapter', title: 'Chapitre 1' }], 'fr');
  assert.equal(manual[0].type, 'evaluation_diagnostic');
  assert.equal(manual[0].title, 'Évaluation diagnostique 1');
  assert.equal(manual[1].title, 'Chapitre 1');

  // Le diagnostic du professeur n'est ni déplacé ni renommé : un import, un
  // rechargement ou une synchronisation le laissent exactement où il est.
  const existing = [
    { type: 'chapter', title: 'Chapitre 1' },
    { type: 'evaluation_diagnostic', title: 'Ancien titre', date: '2026-09-08' },
    { type: 'chapter', title: 'Chapitre 2' },
  ] as LessonsData;
  assert.equal(withStarterDiagnostic(existing, 'fr'), existing);
  assert.equal(withStarterDiagnostic(existing, 'fr')[1].title, 'Ancien titre');
  // Une seule création, et uniquement quand il n'y en a aucun.
  assert.equal(withStarterDiagnostic([{ type: 'chapter', title: 'Chapitre 1' }], 'fr')
    .filter(item => item.type === 'evaluation_diagnostic').length, 1);
  assert.equal(hasOnlyPristineStarterDiagnostic([manual[0]]), true);
  assert.equal(hasOnlyPristineStarterDiagnostic([{ ...manual[0], date: '2026-09-08' }]), false);
});

test('import : une erreur de syntaxe est située, donc corrigeable', () => {
  const broken = '{\n  "classes": [],\n  "timetable": [\n    { "classId": "a", },\n  ]\n}';
  let message = '';
  try {
    JSON.parse(broken);
  } catch (error) {
    message = error instanceof Error ? error.message : '';
  }
  assert.ok(message, 'JSON.parse doit refuser ce contenu');

  const located = locateJsonError(message, broken);
  assert.ok(located, 'une erreur de syntaxe doit être située');
  assert.ok(located!.line >= 3);
  assert.ok(located!.column >= 1);
  assert.ok(located!.excerpt.length > 0);

  // Le diagnostic partagé signale le blocage ET la position.
  const analysis = analyzeContentJson(broken);
  assert.equal(analysis.ok, false);
  assert.ok(analysis.issues.some(issue => issue.code === 'syntax' && issue.severity === 'error'));

  // Aucune fausse précision : un message de taille n'est pas « situé ».
  assert.equal(locateJsonError('Fichier trop volumineux.', broken), null);
});

test('séance : une même date reste UNE ligne, même longue ou suivie d’un contenu répété', () => {
  // 26 contenus du même jour : une seule séance, donc une seule date et une
  // seule remarque en face du bloc (avant : coupée à 24 lignes).
  const many: LessonsData = [{
    type: 'chapter', title: 'Chapitre', items: Array.from({ length: 26 }, (_, index) => ({
      type: 'exercice', title: `Exercice ${index + 1}`, date: '2026-09-08', remark: 'Séance du jour',
    })),
  }];
  const sessions = groupLessonRows(buildLessonRows(many)).renderRows.filter(row => row.kind === 'session');
  assert.equal(sessions.length, 1, 'Une seule séance pour la journée');
  assert.equal(sessions[0].items.length, 26, 'Les 26 contenus sont dans la même séance');
  assert.equal(sessions[0].items[0].dateMerge?.mergeType, 'date');
  assert.equal(sessions[0].items[0].dateMerge?.shouldMergeRemark, true, 'Une seule remarque pour la séance');
  assert.equal(sessions[0].items[25].dateMerge?.count, 26, 'La dernière ligne appartient à la séance');

  // Un contenu répété à une AUTRE date ne coupe pas la séance : ici, un seul
  // bloc fusionné (même intitulé, deux dates).
  const mixed: LessonsData = [{ type: 'chapter', title: 'Chapitre', items: [
    { type: 'exercice', title: 'Exercice 1', date: '2026-09-08' },
    { type: 'exercice', title: 'Exercice 1', date: '2026-09-09' },
  ] }];
  const repeated = groupLessonRows(buildLessonRows(mixed)).renderRows;
  const repeatedSessions = repeated.filter(row => row.kind === 'session');
  assert.equal(repeatedSessions.length, 1, 'Même intitulé, dates différentes : une seule ligne');
  assert.equal(repeatedSessions[0].items.length, 2);
});

test('suppression : contenus, lignes libres et chapitres partent vraiment, sans perte', () => {
  const notebook: LessonsData = [
    {
      type: 'chapter', title: 'Chapitre 1', items: [
        { type: 'definition', title: 'Définition 1' },
        { type: 'free', title: '', description: 'Note' },
        { type: 'exercice', title: 'Exercice 1' },
      ],
    },
    { type: 'chapter', title: 'Chapitre 2', sections: [{ name: 'Section', items: [{ type: 'exercice', title: 'Exercice 2' }] }] },
  ];

  // 1. Feuille de contenu.
  const withoutDefinition = produce(notebook, draft => {
    assert.equal(deleteStructuralNodePromotingChildren(draft, { chapterIndex: 0, itemIndex: 0 }), true);
  });
  assert.deepEqual(withoutDefinition[0].items!.map(item => item.type), ['free', 'exercice']);

  // 2. Ligne libre posée dans un contenu : elle se supprime comme une feuille.
  const withoutFree = produce(withoutDefinition, draft => {
    assert.equal(deleteStructuralNodePromotingChildren(draft, { chapterIndex: 0, itemIndex: 0 }), true);
  });
  assert.deepEqual(withoutFree[0].items!.map(item => item.type), ['exercice']);

  // 3. Ligne libre posée à la racine.
  const withRootFree = [...withoutFree, { type: 'free', title: '', description: 'Note racine' }] as LessonsData;
  const withoutRootFree = produce(withRootFree, draft => {
    assert.equal(deleteStructuralNodePromotingChildren(draft, { chapterIndex: 2 }), true);
  });
  assert.equal(withoutRootFree.length, 2);

  // 4. Chapitre entier : ses sections et ses contenus partent avec lui.
  const withoutChapter = produce(withRootFree, draft => {
    assert.equal(deleteStructuralNodePromotingChildren(draft, { chapterIndex: 1 }), true);
  });
  assert.deepEqual(withoutChapter.map(item => item.title), ['Chapitre 1', '']);

  // 5. Section supprimée : ses contenus REMONTENT dans le chapitre (aucune perte).
  const promoted = produce(withRootFree, draft => {
    assert.equal(deleteStructuralNodePromotingChildren(draft, { chapterIndex: 1, sectionIndex: 0 }), true);
  });
  assert.equal(promoted[1].sections!.length, 0);
  assert.deepEqual(promoted[1].items!.map(item => item.title), ['Exercice 2']);
});

test('suppression groupée : le plus profond part avant son ancêtre', () => {
  const notebook: LessonsData = [
    { type: 'chapter', title: 'Chapitre 1', sections: [
      { name: 'Section A', items: [{ type: 'definition', title: 'Définition A' }, { type: 'exercice', title: 'Exercice A' }] },
      { name: 'Section B', items: [{ type: 'definition', title: 'Définition B' }] },
    ] },
  ];
  const selection: Indices[] = [
    { chapterIndex: 0, sectionIndex: 0 },
    { chapterIndex: 0, sectionIndex: 0, itemIndex: 0 },
  ];
  // Sans l'ordre profondeur d'abord, la remontée des enfants de la section
  // décalait le second retrait et supprimait une autre ligne.
  const result = produce(notebook, draft => {
    orderDeletionsDeepestFirst(selection).forEach(indices =>
      deleteStructuralNodePromotingChildren(draft, indices));
  });
  assert.deepEqual(result[0].sections!.map(section => section.name), ['Section B']);
  assert.deepEqual(result[0].items!.map(item => item.title), ['Exercice A']);
  assert.deepEqual(result[0].sections![0].items!.map(item => item.title), ['Définition B']);
});

test('ligne libre : déplaçable le long de la structure, jusque sous un titre', () => {
  // 1. Vers le haut : la ligne libre suit l'ORDRE DE LECTURE, pas les parents.
  //    Depuis la racine, elle entre dans le chapitre et se pose juste avant la
  //    dernière feuille.
  const data: LessonsData = [
    { type: 'chapter', title: 'Chapitre 1', items: [
      { type: 'definition', title: 'Définition 1' },
      { type: 'exercice', title: 'Exercice 1' },
    ] },
    { type: 'free', title: '', description: 'Note du professeur' },
  ];
  const targets = buildSessionTargets(buildLessonRows(data));
  const keys = new Set([indicesKey({ chapterIndex: 1 })]);
  const up = planContentRelocation(data, targets, keys, 'up');
  assert.ok(up, 'la ligne libre doit pouvoir remonter dans le chapitre');
  assert.equal(up.side, 'before');
  const movedUp = produce(data, draft => { applyContentRelocation(draft, up); });
  assert.equal(movedUp.length, 1);
  assert.deepEqual(movedUp[0].items!.map(item => item.title), ['Définition 1', '', 'Exercice 1']);
  assert.equal(movedUp[0].items![1].type, 'free');
  assert.deepEqual(up.selection, [{ chapterIndex: 0, itemIndex: 1 }]);

  // 2. Vers le bas : elle se pose SOUS LE TITRE (premier enfant du bloc), même
  //    si cela change son parent.
  const before: LessonsData = [
    { type: 'free', title: '', description: 'Note' },
    { type: 'chapter', title: 'Chapitre 1', items: [{ type: 'definition', title: 'Définition 1' }] },
  ];
  const beforeTargets = buildSessionTargets(buildLessonRows(before));
  const down = planContentRelocation(before, beforeTargets, new Set([indicesKey({ chapterIndex: 0 })]), 'down');
  assert.ok(down, 'la ligne libre doit pouvoir descendre sous un titre');
  assert.equal(down.side, 'inside');
  const movedDown = produce(before, draft => { applyContentRelocation(draft, down); });
  assert.equal(movedDown.length, 1);
  assert.deepEqual(movedDown[0].items!.map(item => item.title), ['', 'Définition 1']);

  // 3. Sortie d'un chapitre : elle rejoint le chapitre suivant, sous son titre.
  const cross: LessonsData = [
    { type: 'chapter', title: 'Chapitre 1', items: [{ type: 'free', title: '', description: 'Note' }] },
    { type: 'chapter', title: 'Chapitre 2', items: [{ type: 'definition', title: 'Définition 1' }] },
  ];
  const crossTargets = buildSessionTargets(buildLessonRows(cross));
  const enter = planContentRelocation(cross, crossTargets, new Set([indicesKey({ chapterIndex: 0, itemIndex: 0 })]), 'down');
  assert.ok(enter, 'la ligne libre doit changer de chapitre');
  const movedCross = produce(cross, draft => { applyContentRelocation(draft, enter); });
  assert.equal(movedCross[0].items!.length, 0);
  assert.deepEqual(movedCross[1].items!.map(item => item.title), ['', 'Définition 1']);

  // 4. Au bord du cahier, plus rien à échanger ; et un contenu typé garde la
  //    permutation stricte entre frères (jamais de relocalisation).
  assert.equal(planContentRelocation(before, beforeTargets, new Set([indicesKey({ chapterIndex: 0 })]), 'up'), null);
  const typed: LessonsData = [{ type: 'chapter', title: 'C', items: [{ type: 'definition', title: 'D1' }] }];
  const typedTargets = buildSessionTargets(buildLessonRows(typed));
  assert.equal(planContentRelocation(typed, typedTargets, new Set([indicesKey({ chapterIndex: 0, itemIndex: 0 })]), 'up'), null);
});

test('exercice : passe d’un paragraphe à l’autre aux bords de sa liste, et revient', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Chapitre', sections: [
    { name: 'P1', items: [{ type: 'definition', title: 'D1' }, { type: 'exercice', title: 'Ex1' }] },
    { name: 'P2', items: [{ type: 'exercice', title: 'Ex2' }, { type: 'exercice', title: 'Ex3' }] },
  ] }];
  const targets = buildSessionTargets(buildLessonRows(data));
  const titles = (value: LessonsData, section: number) => value[0].sections![section].items!.map(item => item.title);

  // 1. Dernier de P1, vers le bas : plus de voisin, il entre au début de P2.
  const last = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 1 })]);
  assert.equal(planContentMove(data, targets, last, 'down'), null, 'aucun frère à permuter');
  const down = planContentTransfer(data, targets, last, 'down');
  assert.ok(down, 'Ex1 doit pouvoir passer au paragraphe 2');
  assert.deepEqual(down.selection, [{ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 }]);
  const moved = produce(data, draft => { assert.equal(applyContentTransfer(draft, down), true); });
  assert.deepEqual(titles(moved, 0), ['D1']);
  assert.deepEqual(titles(moved, 1), ['Ex1', 'Ex2', 'Ex3']);

  // 2. Retour : le premier de P2, vers le haut, revient à la FIN de P1.
  const movedTargets = buildSessionTargets(buildLessonRows(moved));
  const first = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 })]);
  assert.equal(planContentMove(moved, movedTargets, first, 'up'), null);
  const up = planContentTransfer(moved, movedTargets, first, 'up');
  assert.ok(up);
  assert.deepEqual(up.selection, [{ chapterIndex: 0, sectionIndex: 0, itemIndex: 1 }]);
  const back = produce(moved, draft => { applyContentTransfer(draft, up); });
  assert.deepEqual(back, data);

  // 3. Au milieu d’une liste, le transfert ne s’applique pas : la permutation suffit.
  const middle = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 })]);
  assert.equal(planContentTransfer(moved, movedTargets, middle, 'down'), null);
  assert.ok(planContentMove(moved, movedTargets, middle, 'down'));

  // 4. Un bloc de deux contenus voyage d’un seul lot, dans l’ordre.
  const block = new Set([0, 1].map(itemIndex => indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex })));
  const blockPlan = planContentTransfer(data, targets, block, 'up');
  assert.ok(blockPlan);
  const blockMoved = produce(data, draft => { applyContentTransfer(draft, blockPlan); });
  assert.deepEqual(titles(blockMoved, 0), ['D1', 'Ex1', 'Ex2', 'Ex3']);
  assert.deepEqual(blockPlan.selection.map(index => index.itemIndex), [2, 3]);
  assert.deepEqual(titles(blockMoved, 1), []);
});

test('exercice : paragraphe vide sans liste, éléments du chapitre, sous-paragraphes et limites', () => {
  // Paragraphe importé sans clé `items` : il accueille quand même le contenu.
  const withEmpty: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [{ type: 'exercice', title: 'Ex1' }] },
    { name: 'Vide' },
  ] }];
  const emptyTargets = buildSessionTargets(buildLessonRows(withEmpty));
  const toEmpty = planContentTransfer(withEmpty, emptyTargets, new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 })]), 'down');
  assert.ok(toEmpty);
  const filled = produce(withEmpty, draft => { applyContentTransfer(draft, toEmpty); });
  assert.deepEqual(filled[0].sections![1].items!.map(item => item.title), ['Ex1']);
  assert.deepEqual(filled[0].sections![0].items, []);
  assert.equal(filled[0].sections!.length, 2, 'aucune liste de structure ne reçoit un contenu');

  // Ordre de lecture : éléments du chapitre, puis P1, puis son sous-paragraphe, puis P2.
  const nested: LessonsData = [{ type: 'chapter', title: 'C', items: [{ type: 'exercice', title: 'Racine' }], sections: [
    { name: 'P1', items: [{ type: 'exercice', title: 'A' }], subsections: [{ name: 'S1', items: [{ type: 'exercice', title: 'B' }] }] },
    { name: 'P2', items: [{ type: 'exercice', title: 'C' }] },
  ] }];
  const nestedTargets = buildSessionTargets(buildLessonRows(nested));
  const step = (value: LessonsData, indices: Indices, direction: 'up' | 'down') => {
    const plan = planContentTransfer(value, buildSessionTargets(buildLessonRows(value)), new Set([indicesKey(indices)]), direction);
    assert.ok(plan, `${direction} depuis ${indicesKey(indices)}`);
    return { plan, next: produce(value, draft => { applyContentTransfer(draft, plan); }) };
  };
  // Racine (chapitre) ↓ premier paragraphe ; A ↓ sous-paragraphe ; B ↓ P2 ; C ↑ sous-paragraphe (fin).
  const a = step(nested, { chapterIndex: 0, itemIndex: 0 }, 'down');
  assert.deepEqual(a.plan.selection, [{ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }]);
  const b = step(nested, { chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }, 'down');
  assert.deepEqual(b.plan.selection, [{ chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0, itemIndex: 0 }]);
  const c = step(nested, { chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0, itemIndex: 0 }, 'down');
  assert.deepEqual(c.plan.selection, [{ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 }]);
  const d = step(nested, { chapterIndex: 0, sectionIndex: 1, itemIndex: 0 }, 'up');
  assert.deepEqual(d.plan.selection, [{ chapterIndex: 0, sectionIndex: 0, subsectionIndex: 0, itemIndex: 1 }]);
  assert.deepEqual(d.next[0].sections![0].subsections![0].items!.map(item => item.title), ['B', 'C']);
  assert.ok(nestedTargets.size > 0);

  // Limites : le chapitre reste la frontière, et aucune sélection multi-conteneurs.
  const twoChapters: LessonsData = [
    { type: 'chapter', title: 'C1', items: [{ type: 'exercice', title: 'X' }] },
    { type: 'chapter', title: 'C2', items: [{ type: 'exercice', title: 'Y' }] },
  ];
  const chapterTargets = buildSessionTargets(buildLessonRows(twoChapters));
  assert.ok(planContentTransfer(twoChapters, chapterTargets, new Set([indicesKey({ chapterIndex: 0, itemIndex: 0 })]), 'down'));
  assert.ok(planContentTransfer(twoChapters, chapterTargets, new Set([indicesKey({ chapterIndex: 1, itemIndex: 0 })]), 'up'));
  const twoSections: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [{ type: 'exercice', title: 'A' }] }, { name: 'P2', items: [{ type: 'exercice', title: 'B' }] },
  ] }];
  const sectionTargets = buildSessionTargets(buildLessonRows(twoSections));
  const spanning = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }), indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 })]);
  assert.equal(planContentTransfer(twoSections, sectionTargets, spanning, 'down'), null);
  // Une section ou un chapitre ne se transfèrent pas : seule la permutation les déplace.
  assert.equal(planContentTransfer(twoSections, sectionTargets, new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0 })]), 'down'), null);
  // Exclusif aux exercices : tout autre type garde la permutation stricte (et ne quitte jamais sa liste).
  for (const type of ['definition', 'exemple', 'activité', 'devoir_maison', 'controle_continu']) {
    const other: LessonsData = [{ type: 'chapter', title: 'C', sections: [
      { name: 'P1', items: [{ type, title: 'X' }] }, { name: 'P2', items: [{ type, title: 'Y' }] },
    ] }];
    const otherTargets = buildSessionTargets(buildLessonRows(other));
    const atEnd = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 })]);
    const atStart = new Set([indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 })]);
    assert.equal(planContentTransfer(other, otherTargets, atEnd, 'down'), null, type);
    assert.equal(planContentTransfer(other, otherTargets, atStart, 'up'), null, type);
  }
  // Un bloc mêlant exercice et autre type ne traverse pas non plus.
  const mixed: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [{ type: 'exercice', title: 'A' }, { type: 'definition', title: 'B' }] }, { name: 'P2' },
  ] }];
  const mixedSel = new Set([0, 1].map(itemIndex => indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex })));
  assert.equal(planContentTransfer(mixed, buildSessionTargets(buildLessonRows(mixed)), mixedSel, 'down'), null);
});

test('exercice : une séance fusionnée (même date) traverse la frontière d’un paragraphe en un lot', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [
      { type: 'exercice', title: 'A' },
      { type: 'exercice', title: 'B', date: '2026-09-08' },
      { type: 'exercice', title: 'C', date: '2026-09-08' },
    ] },
    { name: 'P2', items: [{ type: 'exercice', title: 'D' }] },
  ] }];
  const targets = buildSessionTargets(buildLessonRows(data));
  const selection = new Set([1, 2].map(itemIndex => indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex })));
  const plan = planContentTransfer(data, targets, selection, 'down');
  assert.ok(plan, 'le lot fusionné doit changer de paragraphe');
  const moved = produce(data, draft => { applyContentTransfer(draft, plan); });
  assert.deepEqual(moved[0].sections![0].items!.map(item => item.title), ['A']);
  assert.deepEqual(moved[0].sections![1].items!.map(item => item.title), ['B', 'C', 'D']);
  assert.deepEqual(plan.selection.map(index => index.itemIndex), [0, 1]);
  // Les dates voyagent avec les contenus : rien n’est réécrit.
  assert.equal(moved[0].sections![1].items![0].date, '2026-09-08');
});

test('ligne libre : premier enfant qui monte franchit son titre, paragraphe vide sans liste accessible', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [{ type: 'exercice', title: 'A' }] },
    { name: 'P2', items: [{ type: 'free', title: '', description: 'Note' }, { type: 'exercice', title: 'B' }] },
  ] }];
  const targets = buildSessionTargets(buildLessonRows(data));
  const up = planContentRelocation(data, targets, new Set([indicesKey({ chapterIndex: 0, sectionIndex: 1, itemIndex: 0 })]), 'up');
  assert.ok(up, 'la note doit pouvoir quitter P2 par le haut');
  const moved = produce(data, draft => { assert.equal(applyContentRelocation(draft, up), true); });
  assert.deepEqual(moved[0].sections![0].items!.map(item => item.title), ['A', '']);
  assert.deepEqual(moved[0].sections![1].items!.map(item => item.title), ['B']);
  assert.notEqual(moved, data, 'ce n’est plus un faux déplacement');

  const withEmpty: LessonsData = [{ type: 'chapter', title: 'C', sections: [
    { name: 'P1', items: [{ type: 'free', title: '', description: 'Note' }] },
    { name: 'Vide' },
  ] }];
  const down = planContentRelocation(withEmpty, buildSessionTargets(buildLessonRows(withEmpty)), new Set([indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 })]), 'down');
  assert.ok(down);
  assert.equal(down.side, 'inside');
  const filled = produce(withEmpty, draft => { applyContentRelocation(draft, down); });
  assert.equal(filled[0].sections!.length, 2, 'la note n’est jamais glissée dans la liste des paragraphes');
  assert.equal(filled[0].sections![1].items!.length, 1);
});
test('diagnostic et séance fusionnée : une seule ligne, déplaçable dans tous les sens', () => {
  // 1. Le diagnostic initial se déplace comme n'importe quelle ligne.
  const before: LessonsData = [
    { type: 'evaluation_diagnostic', title: 'Évaluation diagnostique 1' },
    { type: 'chapter', title: 'Chapitre 1' },
  ];
  assert.equal(canMoveWithinParent(before, { chapterIndex: 0 }, 'down'), true);
  const afterMove = produce(before, draft => { moveWithinParent(draft, { chapterIndex: 0 }, 'down'); });
  assert.equal(afterMove[1].type, 'evaluation_diagnostic');
  assert.equal(withStarterDiagnostic(afterMove, 'fr'), afterMove);

  // 2. Deux contenus datés du même jour forment UNE ligne de tableau.
  const session: LessonsData = [
    { type: 'chapter', title: 'Chapitre 1', items: [
      { type: 'definition', title: 'Définition 1' },
      { type: 'exercice', title: 'Exercice 1', date: '2026-09-08' },
      { type: 'activite', title: 'Activité 1', date: '2026-09-08' },
    ] },
  ];
  const targets = buildSessionTargets(buildLessonRows(session));
  const first = { chapterIndex: 0, itemIndex: 1 };
  const second = { chapterIndex: 0, itemIndex: 2 };
  const group = targets.get(indicesKey(first))!;
  assert.equal(group.length, 2);
  assert.equal(targets.get(indicesKey(second))!.length, 2);

  // La remarque s'écrit sur toute la séance, en une seule mutation annulable.
  const withRemark = produce(session, draft => {
    assert.equal(applyRemarkEdit(draft, group, 'Absence de Yassine'), true);
  });
  assert.equal(withRemark[0].items![1].remark, undefined);
  assert.equal(withRemark[0].items![2].remark, 'Absence de Yassine');
  const cleared = produce(withRemark, draft => { applyRemarkEdit(draft, group, '   '); });
  assert.equal(Object.hasOwn(cleared[0].items![1] as object, 'remark'), false);

  // Le déplacement emporte le lot entier, sélection comprise.
  const selection = new Set([indicesKey(first), indicesKey(second)]);
  const plan = planContentMove(session, targets, selection, 'up');
  assert.ok(plan, 'le lot fusionné doit pouvoir remonter');
  const moved = produce(session, draft => { applyContentMove(draft, plan!); });
  assert.deepEqual(moved[0].items!.map(item => item.type), ['exercice', 'activite', 'definition']);
  assert.deepEqual(plan!.selection.map(index => index.itemIndex), [0, 1]);
});

test('glisser une séance conserve son lot, refuse un dépôt interne et ne franchit pas le parent', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Chapitre 1', items: [
    { type: 'definition', title: 'Avant' },
    { type: 'exercice', title: 'Exercice', date: '2026-09-08' },
    { type: 'activite', title: 'Activité', date: '2026-09-08' },
    { type: 'definition', title: 'Après' },
  ], sections: [{ name: 'Autre parent', items: [{ type: 'definition', title: 'Isolé' }] }] }];
  const key = (itemIndex: number) => indicesKey({ chapterIndex: 0, itemIndex });
  const targets = buildSessionTargets(buildLessonRows(data));
  assert.equal(planContentDrop(data, targets, key(1), key(2), 'after'), null, 'une séance ne se dépose pas sur elle-même');
  assert.equal(planContentDrop(data, targets, key(1), indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }), 'after'), null, 'le parent reste intact');
  const plan = planContentDrop(data, targets, key(1), key(3), 'after');
  assert.ok(plan);
  assert.deepEqual(plan.selection.map(index => index.itemIndex), [2, 3]);
  const moved = produce(data, draft => { assert.equal(applyContentDrop(draft, plan), true); });
  assert.deepEqual(moved[0].items!.map(item => item.title), ['Avant', 'Après', 'Exercice', 'Activité']);
});

test('dépôt direct : un exercice traverse chapitres et paragraphes et garde toutes ses données', () => {
  const exercise = { type: 'exercice' as const, title: 'À déplacer', description: 'Énoncé', date: '2026-09-08', remark: 'À revoir', duration: 20 };
  const initial: LessonsData = [
    { type: 'chapter', title: 'A', items: [exercise, { type: 'definition', title: 'Reste en A' }] },
    { type: 'chapter', title: 'B', sections: [{ name: 'Paragraphe', subsections: [{ name: 'Sous-paragraphe', items: [{ type: 'definition', title: 'Cible' }] }] }] },
  ];
  const source = { chapterIndex: 0, itemIndex: 0 };
  const target = { chapterIndex: 1, sectionIndex: 0, subsectionIndex: 0, itemIndex: 0 };
  for (const side of ['before', 'after'] as const) {
    const plan = planContentDrop(initial, buildSessionTargets(buildLessonRows(initial)), indicesKey(source), indicesKey(target), side);
    assert.ok(plan);
    const moved = produce(initial, draft => { assert.equal(applyContentDrop(draft, plan), true); });
    const list = moved[1].sections![0].subsections![0].items!;
    const index = side === 'before' ? 0 : 1;
    assert.equal(list[index], exercise, 'le nœud complet garde son identité, son énoncé, sa date et sa remarque');
    assert.deepEqual(plan.selection, [{ ...target, itemIndex: index }]);
    assert.equal(moved[0].items!.length, 1);
    const back = planContentDrop(moved, buildSessionTargets(buildLessonRows(moved)), indicesKey(plan.selection[0]), indicesKey({ chapterIndex: 0, itemIndex: 0 }), 'before');
    assert.ok(back);
    const restored = produce(moved, draft => { assert.equal(applyContentDrop(draft, back), true); });
    assert.deepEqual(restored, initial, 'le trajet inverse restitue les données initiales');
  }
});

test('dépôt direct : les titres et conteneurs vides accueillent les exercices sans créer de nœud de structure', () => {
  const initial: LessonsData = [{ type: 'chapter', title: 'A', items: [{ type: 'exercice', title: 'Exercice' }] },
    { type: 'chapter', title: 'B', sections: [{ name: 'Vide', subsections: [{ name: 'Profond', subsubsections: [{ name: 'Ultime' }] }] }] }];
  for (const container of [{ chapterIndex: 1 }, { chapterIndex: 1, sectionIndex: 0 },
    { chapterIndex: 1, sectionIndex: 0, subsectionIndex: 0, subsubsectionIndex: 0 }]) {
    const plan = planContentDrop(initial, buildSessionTargets(buildLessonRows(initial)), indicesKey({ chapterIndex: 0, itemIndex: 0 }), indicesKey(container), 'after');
    assert.ok(plan);
    assert.deepEqual(plan.selection, [{ ...container, itemIndex: 0 }]);
    const moved = produce(initial, draft => { assert.equal(applyContentDrop(draft, plan), true); });
    assert.deepEqual(findItem(moved, plan.selection[0]).item, initial[0].items![0]);
    assert.equal(moved.length, 2);
    assert.equal(moved[1].sections!.length, 1);
  }
});

test('dépôt direct : lot d’exercices intact, groupes mixtes et plans obsolètes refusés', () => {
  const initial: LessonsData = [{ type: 'chapter', title: 'A', items: [
    { type: 'exercice', title: 'Premier', date: '2026-09-08' },
    { type: 'exercice', title: 'Second', date: '2026-09-08' },
  ] }, { type: 'chapter', title: 'B' }];
  const source = indicesKey({ chapterIndex: 0, itemIndex: 0 });
  const target = indicesKey({ chapterIndex: 1 });
  const plan = planContentDrop(initial, buildSessionTargets(buildLessonRows(initial)), source, target, 'after');
  assert.ok(plan);
  const moved = produce(initial, draft => { assert.equal(applyContentDrop(draft, plan), true); });
  assert.deepEqual(moved[1].items, initial[0].items);
  assert.equal(plan.selection.length, 2);
  assert.equal(planContentDrop(initial, buildSessionTargets(buildLessonRows(initial)), source, indicesKey({ chapterIndex: 0 }), 'after'), null, 'pas de faux déplacement dans son propre titre');
  const changed = produce(initial, draft => { draft[0].items!.push({ type: 'definition', title: 'Nouveau' }); });
  assert.equal(produce(changed, draft => { assert.equal(applyContentDrop(draft, plan), false); }), changed, 'un plan obsolète ne modifie rien');
  const mixed = produce(initial, draft => { draft[0].items![1].type = 'activite'; });
  assert.equal(planContentDrop(mixed, buildSessionTargets(buildLessonRows(mixed)), source, target, 'after'), null);
});

test('déplacement individuel : une date partagée ne retient plus un exercice dans une séance mixte', () => {
  const exercise = { type: 'exercice', title: 'Exercice', description: 'Énoncé', date: '2026-09-08', remark: 'À revoir' };
  const data: LessonsData = [
    { type: 'chapter', title: 'A', items: [{ type: 'definition', title: 'Rappel', date: exercise.date }, exercise] },
    { type: 'chapter', title: 'B', sections: [{ name: 'Paragraphe', subsections: [{ name: 'Sous-partie', subsubsections: [{ name: 'Ultime' }] }] }] },
  ];
  const source = indicesKey({ chapterIndex: 0, itemIndex: 1 });
  const destination = { chapterIndex: 1, sectionIndex: 0, subsectionIndex: 0, subsubsectionIndex: 0 };
  const targets = buildContentMoveTargets(buildLessonRows(data));
  const plan = planContentDrop(data, targets, source, indicesKey(destination), 'after');
  assert.ok(plan);
  const moved = produce(data, draft => { assert.equal(applyContentDrop(draft, plan), true); });
  assert.deepEqual(moved[0].items, [data[0].items![0]], 'la définition voisine reste dans sa séance');
  assert.equal(findItem(moved, plan.selection[0]).item, exercise, 'toutes les données et l’identité de l’exercice restent intactes');
  assert.equal(plan.selection.length, 1);
});

test('déplacement individuel : chaque contenu de la même date peut sortir et revenir sans déplacer ses voisins', () => {
  const data: LessonsData = [
    { type: 'chapter', title: 'A', items: [
      { type: 'exercice', title: 'Premier contenu', description: 'Premier énoncé', date: '2026-09-08', remark: 'Première' },
      { type: 'exercice', title: 'Deuxième contenu', description: 'Deuxième énoncé', date: '2026-09-08', remark: 'Deuxième' },
      { type: 'exercice', title: 'Troisième contenu', description: 'Troisième énoncé', date: '2026-09-08', remark: 'Troisième' },
    ] }, { type: 'chapter', title: 'B', items: [] },
  ];
  for (let index = 0; index < 3; index++) {
    const plan = planContentDrop(data, buildContentMoveTargets(buildLessonRows(data)), indicesKey({ chapterIndex: 0, itemIndex: index }), indicesKey({ chapterIndex: 1 }), 'after');
    assert.ok(plan);
    const moved = produce(data, draft => { assert.equal(applyContentDrop(draft, plan), true); });
    assert.deepEqual(moved[0].items, data[0].items!.filter((_, i) => i !== index));
    assert.deepEqual(moved[1].items, [data[0].items![index]]);
    const neighbour = { chapterIndex: 0, itemIndex: Math.min(index, 1) };
    const back = planContentDrop(moved, buildContentMoveTargets(buildLessonRows(moved)), indicesKey(plan.selection[0]), indicesKey(neighbour), index === 2 ? 'after' : 'before');
    assert.ok(back);
    assert.deepEqual(produce(moved, draft => { applyContentDrop(draft, back); }), data);
  }
});

test('date individuelle : changer la date d’un contenu dissocie puis recompose automatiquement la séance', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'A', items: [
    { type: 'definition', title: 'Rappel', date: '2026-09-14' },
    { type: 'exercice', title: 'Exercice', description: 'Énoncé', date: '2026-09-14', remark: 'À revoir' },
    { type: 'activite', title: 'Application', date: '2026-09-14' },
  ] }];
  const key = indicesKey({ chapterIndex: 0, itemIndex: 1 });
  const targets = buildContentMoveTargets(buildLessonRows(data)).get(key)!;
  assert.equal(targets.length, 1, 'les autres contenus de la même date ne sont pas sélectionnés');
  const changed = produce(data, draft => { applySessionEdit(draft, targets, { date: '2026-09-15' }); });
  assert.deepEqual(changed[0].items!.map(item => item.date), ['2026-09-14', '2026-09-15', '2026-09-14']);
  assert.equal(changed[0].items![1].remark, 'À revoir');
  assert.equal(groupLessonRows(buildLessonRows(changed)).renderRows.filter(row => row.kind === 'session').length, 0);
  const restored = produce(changed, draft => { applySessionEdit(draft, targets, { date: '2026-09-14' }); });
  assert.deepEqual(restored, data);
  assert.equal(groupLessonRows(buildLessonRows(restored)).renderRows.filter(row => row.kind === 'session').length, 1);
});

test('le ciblage conserve la fusion du contenu strictement identique', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'A', items: [
    { type: 'exercice', title: 'Même contenu', date: '2026-09-14' },
    { type: 'exercice', title: 'Même contenu', date: '2026-09-15' },
  ] }, { type: 'chapter', title: 'B' }];
  const key = indicesKey({ chapterIndex: 0, itemIndex: 0 });
  const targets = buildContentMoveTargets(buildLessonRows(data));
  assert.equal(targets.get(key)!.length, 2);
  const plan = planContentDrop(data, targets, key, indicesKey({ chapterIndex: 1 }), 'after');
  assert.ok(plan);
  const moved = produce(data, draft => { applyContentDrop(draft, plan); });
  assert.deepEqual(moved[1].items, data[0].items);
});

test('dépôt direct : lignes libres, évaluations et corrections se déplacent entre la racine (« hors chapitre »), les chapitres et les paragraphes sans conflit', () => {
  const note = { type: 'free' as const, title: 'Note libre', description: 'Rappel professeur' };
  const initial: LessonsData = [
    note,
    { type: 'chapter', title: 'Chapitre 1', items: [{ type: 'definition', title: 'Définition 1' }], sections: [{ name: 'Section 1', items: [] }] },
    { type: 'chapter', title: 'Chapitre 2', items: [] },
  ];
  // 1. De la racine vers l'intérieur du Chapitre 1 (sous son titre)
  const intoChapter = planContentDrop(initial, buildContentMoveTargets(buildLessonRows(initial)), indicesKey({ chapterIndex: 0 }), indicesKey({ chapterIndex: 1 }), 'after');
  assert.ok(intoChapter);
  assert.deepEqual(intoChapter.selection, [{ chapterIndex: 0, itemIndex: 0 }]);
  const inChapter = produce(initial, draft => { assert.equal(applyContentDrop(draft, intoChapter), true); });
  assert.equal(inChapter[0].items![0], note);
  // 2. Du Chapitre 1 vers la Section 1
  const intoSection = planContentDrop(inChapter, buildContentMoveTargets(buildLessonRows(inChapter)), indicesKey({ chapterIndex: 0, itemIndex: 0 }), indicesKey({ chapterIndex: 0, sectionIndex: 0 }), 'after');
  assert.ok(intoSection);
  assert.deepEqual(intoSection.selection, [{ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }]);
  const inSection = produce(inChapter, draft => { assert.equal(applyContentDrop(draft, intoSection), true); });
  assert.equal(inSection[0].sections![0].items![0], note);
  // 3. De la Section 1 vers le Chapitre 2
  const intoChapter2 = planContentDrop(inSection, buildContentMoveTargets(buildLessonRows(inSection)), indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }), indicesKey({ chapterIndex: 1 }), 'after');
  assert.ok(intoChapter2);
  const inChapter2 = produce(inSection, draft => { assert.equal(applyContentDrop(draft, intoChapter2), true); });
  assert.equal(inChapter2[1].items![0], note);
  // 4. Sortie du Chapitre 2 vers la racine (« hors chapitre », entre Chapitre 1 et Chapitre 2)
  const outBetweenChapters = planContentDrop(inChapter2, buildContentMoveTargets(buildLessonRows(inChapter2)), indicesKey({ chapterIndex: 1, itemIndex: 0 }), indicesKey({ chapterIndex: 1 }), 'before');
  assert.ok(outBetweenChapters);
  assert.deepEqual(outBetweenChapters.selection, [{ chapterIndex: 1 }]);
  const atRootBetween = produce(inChapter2, draft => { assert.equal(applyContentDrop(draft, outBetweenChapters), true); });
  assert.equal(atRootBetween[1], note);
  assert.equal(atRootBetween[2].type, 'chapter');

  // 5. Tous les types liés au contrôle continu et aux corrections voyagent dans et hors des chapitres
  const assessmentTypes = [
    'evaluation_diagnostic',
    'devoir_maison',
    'controle_continu',
    'controle_court',
    'controle_global',
    'oral',
    'correction_devoir_maison',
    'correction_controle_continu',
    'examen_blanc',
    'olympiade',
    'concours',
    'colle',
  ] as const;

  for (const type of assessmentTypes) {
    const block = { type, title: `${type} 1`, date: '2026-10-12' };
    const notebook: LessonsData = [
      { type: 'chapter', title: 'Chapitre 1', sections: [{ name: 'Paragraphe 1', items: [block as any, { type: 'exercice', title: 'Exercice 1' }] }] },
      { type: 'chapter', title: 'Chapitre 2', items: [] },
    ];
    // Sortie hors chapitre (avant Chapitre 1)
    const toRootTop = planContentDrop(notebook, buildContentMoveTargets(buildLessonRows(notebook)), indicesKey({ chapterIndex: 0, sectionIndex: 0, itemIndex: 0 }), indicesKey({ chapterIndex: 0 }), 'before');
    assert.ok(toRootTop, `${type} doit pouvoir sortir hors chapitre avant Chapitre 1`);
    assert.deepEqual(toRootTop.selection, [{ chapterIndex: 0 }]);
    const atTop = produce(notebook, draft => { assert.equal(applyContentDrop(draft, toRootTop), true); });
    assert.equal(atTop[0], block);
    assert.equal(atTop[1].type, 'chapter');

    // Entrée dans Chapitre 2 depuis la racine
    const toChapter2 = planContentDrop(atTop, buildContentMoveTargets(buildLessonRows(atTop)), indicesKey({ chapterIndex: 0 }), indicesKey({ chapterIndex: 2 }), 'after');
    assert.ok(toChapter2, `${type} doit pouvoir entrer dans Chapitre 2`);
    assert.deepEqual(toChapter2.selection, [{ chapterIndex: 1, itemIndex: 0 }]);
    const insideChap2 = produce(atTop, draft => { assert.equal(applyContentDrop(draft, toChapter2), true); });
    assert.equal(insideChap2[1].items![0], block);
  }

  // Un exercice ou une définition ne peut JAMAIS sortir à la racine (« hors chapitre »)
  const withExercise: LessonsData = [
    { type: 'chapter', title: 'Chapitre 1', items: [{ type: 'exercice', title: 'Ex 1' }, { type: 'definition', title: 'Def 1' }] },
  ];
  const exTargets = buildContentMoveTargets(buildLessonRows(withExercise));
  assert.equal(planContentDrop(withExercise, exTargets, indicesKey({ chapterIndex: 0, itemIndex: 0 }), indicesKey({ chapterIndex: 0 }), 'before'), null);
  assert.equal(planContentDrop(withExercise, exTargets, indicesKey({ chapterIndex: 0, itemIndex: 1 }), indicesKey({ chapterIndex: 0 }), 'before'), null);
});

test('évaluations identiques : un titre commun et toutes les dates reliées par et', () => {
  const data: LessonsData = ['2026-09-14', '2026-09-16', '2026-10-01'].map(date => ({
    type: 'evaluation_diagnostic', title: 'Évaluation diagnostique 1', date,
  }));
  const rows = buildLessonRows(data);
  const grouped = groupLessonRows(rows).renderRows;
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].kind, 'session');
  const noop = () => {};
  const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(MainTable, { lessonsData: data, visibleRows: rows, onClearSearch: noop,
      contentDirection: 'ltr', onOpenAddContentModal: noop,
      selectedKeys: new Set<string>(), onToggleSelect: noop, onOpenContentEditor: noop, newlyAddedIds: [],
    }),
  }));
  assert.equal(html.split('Évaluation diagnostique 1').length - 1, 1);
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // Étiquette « jj-mm » en chiffres, ni nom de jour ni nom de mois ; l'année
  // reste dans son élément (masqué à l'écran, visible sur papier).
  assert.match(text, /14-09 -2026/);
  assert.match(text, /16-09 -2026/);
  assert.match(text, /01-10 -2026/);
  assert.equal(/sept|oct|lun|mer|jeu/.test(text), false);
  assert.equal(text.split(' et ').length - 1, 2);
  assert.equal(data.length, 3);
});

test('fusion : dates distinctes oui, doublon de la même séance non', () => {
  const entry = { type: 'evaluation_diagnostic' as const, title: 'Évaluation diagnostique 1' };
  // Même contenu sur des séances distinctes (même dans le désordre) : une seule
  // rangée, une seule cellule qui réunit les deux dates.
  for (const dates of [['2026-09-16', '2026-09-14'], ['2026-09-14', '2026-09-16']]) {
    const rows = groupLessonRows(buildLessonRows(dates.map(date => ({ ...entry, date }))));
    assert.equal(rows.renderRows.length, 1);
    assert.equal(rows.flatData[0].dateMerge?.mergeType, 'content');
  }
  // Même contenu le même jour : la séance reste unique, mais les deux lignes
  // restent affichées — un doublon ne disparaît jamais de l'écran.
  const sameDay = groupLessonRows(buildLessonRows(['2026-09-14', '2026-09-14'].map(date => ({ ...entry, date }))));
  assert.equal(sameDay.renderRows.length, 1);
  assert.equal(sameDay.flatData[0].dateMerge?.mergeType, 'date');
  assert.equal(sameDay.flatData[0].dateMerge?.count, 2);
  // Sans date, il n'y a aucune séance à réunir : deux rangées distinctes.
  const undated = groupLessonRows(buildLessonRows([{ ...entry, date: '' }, { ...entry, date: '' }]));
  assert.equal(undated.renderRows.length, 2);
  assert.ok(undated.renderRows.every(row => row.kind === 'single'));
  for (const second of [{ title: 'Évaluation diagnostique 2' }, { description: 'Autre contenu' }, { date: '' }]) {
    const data = [{ ...entry, date: '2026-09-14' }, { ...entry, date: '2026-09-16', ...second }];
    assert.equal(groupLessonRows(buildLessonRows(data)).renderRows.length, 2);
  }
  const preceded: LessonsData = [
    { type: 'chapter', title: 'Chapitre précédent', date: '2026-09-14' },
    { ...entry, date: '2026-09-14' },
    { ...entry, date: '2026-09-16' },
  ];
  const grouped = groupLessonRows(buildLessonRows(preceded));
  assert.equal(grouped.renderRows.length, 2);
  assert.equal(grouped.flatData[1].dateMerge?.mergeType, 'content');
});

test('fusion : des lignes libres de textes différents restent toutes visibles', () => {
  // Régression : l'identité d'une ligne libre était calculée sur son titre
  // (toujours vide ici), donc toutes les lignes libres consécutives fusionnaient
  // en une seule et seules la première restait affichée dans le tableau.
  const different: LessonsData = [
    { type: 'free', title: '', description: 'Rappel : devoir à rendre', date: '2026-09-15' },
    { type: 'free', title: '', description: 'Révision générale', date: '2026-09-15' },
    { type: 'free', title: '', description: 'Séance annulée', date: '2026-09-15' },
  ];
  const distinct = groupLessonRows(buildLessonRows(different));
  assert.equal(distinct.renderRows.length, 1);
  assert.equal(distinct.flatData[0].dateMerge?.mergeType, 'date');
  assert.equal(distinct.flatData[0].dateMerge?.count, 3);

  // Le même rappel répété sur deux séances distinctes : une seule ligne, deux dates.
  const repeated: LessonsData = [
    { type: 'free', title: '', description: 'Rappel : devoir à rendre', date: '2026-09-15' },
    { type: 'free', title: '', description: 'Rappel : devoir à rendre', date: '2026-09-18' },
  ];
  const repeatedRows = groupLessonRows(buildLessonRows(repeated));
  assert.equal(repeatedRows.renderRows.length, 1);
  assert.equal(repeatedRows.flatData[0].dateMerge?.mergeType, 'content');

  // Deux lignes libres vides n'ont aucun texte à comparer : elles restent distinctes.
  const empty: LessonsData = [
    { type: 'free', title: '', description: '', date: '2026-09-15' },
    { type: 'free', title: '', description: '', date: '2026-09-15' },
  ];
  const emptyRows = groupLessonRows(buildLessonRows(empty));
  assert.equal(emptyRows.flatData[0].dateMerge?.count, 2);
  assert.equal(emptyRows.flatData[0].dateMerge?.mergeType, 'date');
});

test('séance fusionnée : les séparateurs de contenu et remarque partagent les mêmes rangées', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Cours', items: [
    { type: 'exercice', title: 'Première ligne', description: 'Description longue\nsur deux lignes', date: '2026-09-14', remark: 'Remarque A' },
    { type: 'exercice', title: 'Deuxième ligne', date: '2026-09-14' },
  ] }];
  const { flatData: rows } = groupLessonRows(buildLessonRows(data));
  const noop = () => {};
  const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(MainTable, { lessonsData: data, visibleRows: rows, onClearSearch: noop,
      contentDirection: 'ltr', onOpenAddContentModal: noop,
      selectedKeys: new Set<string>(), onToggleSelect: noop, onOpenContentEditor: noop, newlyAddedIds: [],
      showDescriptions: true,
    }),
  }));
  const occurrences = (token: string) => html.split(token).length - 1;
  assert.equal(occurrences('data-session-group="true"'), 1);
  assert.equal(occurrences('data-session-cell="date"'), 1);
  assert.equal(occurrences('data-session-cell="content"'), 2);
  // Un seul contenu est annoté : la séance partage SA remarque, donc UNE
  // cellule (avant : une par ligne, la remarque semblait collée au contenu).
  assert.equal(occurrences('data-session-cell="remark"'), 1);
  // Le trait de séparation vit sous les cellules de contenu, jamais dans la
  // date fusionnée : une seule ligne de contenu ici.
  assert.equal(occurrences('data-session-row-divider="true"'), 1);
  // Le filet interne d'une seance (contenus d'une MEME date) est POINTILLE et
  // fin (1 px) : un seul, et les frontieres de seance restent pleines.
  assert.equal(occurrences('[border-bottom-style:dotted]!'), 1);
  assert.ok(html.includes('border-b border-b-border/50 [border-bottom-style:dotted]!'));
  assert.match(html, /grid-row:1 \/ span 2/);
  assert.equal(html.includes('border-y'), false);
});

test('recherche : modifier, dater et insérer après le résultat conserve le chemin source', () => {
  const filtered = filterLessonRows(buildLessonRows(fixture), 'Cible');
  const row = filtered.find(row => row.elementType === 'item')!;
  assert.deepEqual(row.indices, { chapterIndex: 1, sectionIndex: 1, subsectionIndex: 0, itemIndex: 1 });
  assert.equal(findItem(fixture, row.indices).item, row.data);
  const updated = produce(fixture, draft => {
    const target = findItem(draft, row.indices).item!;
    target.date = '2026-09-05';
    (target as { title: string }).title = 'Modifié';
    const { itemIndex, ...parent } = row.indices;
    addItem(draft, parent, { type: 'exercice', title: 'Nouveau' }, itemIndex);
  });
  assert.equal((findItem(updated, row.indices).item as { title: string }).title, 'Modifié');
  assert.equal(updated[0].items![0].title, 'Autre');
  assert.equal(updated[1].sections![1].subsections![0].items![2].title, 'Nouveau');
  assert.equal(fixture[1].sections![1].subsections![0].items![1].title, 'Cible');
});

test('recherche : ancêtres et champs numériques gardent leur identité', () => {
  const rows = buildLessonRows(fixture);
  const result = filterLessonRows(rows, '42');
  assert.deepEqual(result.map(row => row.elementType), ['chapter', 'section', 'subsection', 'item']);
  assert.equal(filterLessonRows(rows, 'absent').length, 0);
  assert.equal(filterLessonRows(rows, '  '), rows);
});

test('import : ajouter dans une section sans items et dans un chapitre sans sections', () => {
  const imported = prepareImportedLessons([{ type: 'chapter', title: 'Import', sections: [{ name: 'Vide' }] }]).lessonsData;
  const updated = produce(imported, draft => addItem(draft, { chapterIndex: 0, sectionIndex: 0 }, { type: 'exercice', title: 'Ajout' }));
  assert.equal(updated[0].sections![0].items![0].title, 'Ajout');
  const chapter = produce<LessonsData>([{ type: 'chapter', title: 'Minimal' }], draft => addSection(draft, { chapterIndex: 0 }, { name: 'Section' }));
  assert.equal(chapter[0].sections![0].name, 'Section');
});

test('regroupement : une recherche ne fusionne pas deux séances séparées dans la source', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Cours', items: [
    { type: 'exercice', title: 'Cible 1', date: '2026-09-05' },
    { type: 'exercice', title: 'Masqué', date: '2026-09-06' },
    { type: 'exercice', title: 'Cible 2', date: '2026-09-05' },
  ] }];
  const { renderRows } = groupLessonRows(filterLessonRows(buildLessonRows(data), 'Cible'));
  assert.ok(renderRows.every(row => row.kind === 'single'));
});

test('regroupement : même date, remarques distinctes et grandes séances bornées', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Long', items: Array.from({ length: 1000 }, (_, i) => ({ type: 'exercice', title: `Ex ${i}`, date: '2026-09-05', remark: i === 1 ? 'Différente' : '' })) }];
  const rows = buildLessonRows(data);
  const { renderRows } = groupLessonRows(rows);
  assert.equal(renderRows.reduce((n, row) => n + (row.kind === 'single' ? 1 : row.items.length), 0), 1001);
  assert.ok(renderRows.every(row => row.kind === 'single' || row.items.length <= 120));
  // Un SEUL contenu annoté dans la séance : la cellule de remarque reste
  // unique et affiche cette remarque (avant, la colonne éclatait en une
  // cellule par ligne et la remarque semblait collée à un contenu).
  const sessionItems = (renderRows[1] as { items: { dateMerge?: { shouldMergeRemark?: boolean; sharedRemark?: string } }[] }).items;
  assert.equal(sessionItems[0].dateMerge?.shouldMergeRemark, true);
  assert.equal(sessionItems[0].dateMerge?.sharedRemark, 'Différente');
  assert.equal('dateMerge' in rows[1], false);
});

test('tableau : les colonnes viennent des jetons, pas de pourcentages codés en dur', () => {
  const css = readIndexCss();
  const table = readFileSync('src/features/editor/MainTable.tsx', 'utf8');
  // Le jeton existe pour le téléphone (bornes minimales) et pour le desktop.
  assert.equal((css.match(/--cdt-table-cols:/g) ?? []).length >= 2, true, 'Les deux jeux de colonnes existent');
  assert.match(css, /--cdt-table-cols:\s*minmax\(\s*5rem/);
  assert.match(css, /--cdt-table-cols:\s*minmax\(\s*9rem/);
  // La grille du tableau consomme le jeton, jamais des pourcentages bruts :
  // sinon le téléphone perd ses largeurs minimales (date tronquée, rails tassés).
  const constants = readFileSync('src/features/editor/editorConstants.ts', 'utf8');
  assert.match(constants, /TABLE_GRID_CLASS = 'editor-table-grid'/);
  assert.match(table, /TABLE_GRID_CLASS/);
  assert.ok(!/grid-cols-\[18%/.test(table), 'Aucune colonne en pourcentage codé en dur');
});

test('séance : deux remarques DIFFÉRENTES restent séparées', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Chapitre', items: [
    { type: 'exercice', title: 'Ex 1', date: '2026-09-05', remark: 'Absents : Ali' },
    { type: 'exercice', title: 'Ex 2', date: '2026-09-05', remark: 'Devoir rendu' },
  ] }];
  const session = groupLessonRows(buildLessonRows(data)).renderRows.find(row => row.kind === 'session')!;
  // On ne peut pas afficher une remarque à la place de l'autre : chacune
  // garde sa ligne.
  assert.equal(session.items[0].dateMerge?.shouldMergeRemark, false);
  assert.equal(session.items[0].dateMerge?.sharedRemark, undefined);
});

test('virtualisation : la fenêtre reste bornée après 600 000 pixels de défilement', () => {
  const offsets = Array.from({ length: 10001 }, (_, i) => i * 72);
  for (const top of [0, -5000, -600000]) {
    const view = listViewport(top, 720000, 900);
    assert.ok(view.height <= 900);
    const range = visibleRange(offsets, view.top, view.height, 16);
    assert.ok(range.end - range.start + 1 <= 47);
  }
  assert.deepEqual(visibleRange([0], 0, 900, 16), { start: 0, end: -1 });
  assert.equal(listViewport(1200, 720000, 900).height, 0);
});

test('math : les cinq formes de délimiteurs sont reconnues et préservées', () => {
  for (const formula of ['$x*y*z$', '$$x*y*z$$', String.raw`\(x*y*z\)`, String.raw`\[x*y*z\]`, String.raw`\begin{aligned}x&=1\\y&=2\end{aligned}`]) {
    assert.equal(hasMathSyntax(formula), true);
    assert.deepEqual(splitMathText(formula), [{ text: formula, math: true }]);
    const html = renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(formula)));
    assert.ok(!html.includes('<em>'));
    assert.ok(!html.includes('\uE000'));
  }
  assert.equal(hasMathSyntax(String.raw`Prix : \$20`), false);
  assert.equal(hasMathSyntax('Texte simple'), false);
});

test('chargement KaTeX : seuls les cahiers contenant réellement une formule attendent le moteur', () => {
  assert.equal(hasMathContent([{ type: 'chapter', title: 'Fonctions numériques' }]), false);
  assert.equal(hasMathContent([{ type: 'chapter', title: 'Fonctions', sections: [{ name: 'Limites', items: [
    { type: 'définition', title: 'Limite de $f(x)$', description: '' },
  ] }] }]), true);
  assert.equal(hasMathContent({ lessonsData: [{ type: 'exemple', description: String.raw`\[x^2+1\]` }] }), true);
});

test('math et listes : formule et texte restent ensemble dans la puce', () => {
  const source = '- Calculer $x^2$ puis **conclure**.\n1. Vérifier \\(a*b*c\\).';
  const html = renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(source)));
  assert.ok(html.includes('Calculer <span class="math-text">'), 'La formule suit le texte');
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2, 'Les deux formules sont composées par KaTeX');
  assert.match(html, /puis <strong[^>]*>conclure<\/strong>\.<\/bdi><\/span>/);
  assert.ok(!html.includes('<em>'));
});

test('environnements : les listes LaTeX ne partent plus vers KaTeX', () => {
  const source = String.raw`Consigne :
\begin{enumerate}
\item Identifier $n$ et $p$ puis reconnaître $X\sim\mathcal B(n,p)$.
\item Calculer les probabilités binomiales demandées.
\end{enumerate}`;

  // Une liste n'est pas une formule : KaTeX répondait « Unknown environment ».
  assert.equal(hasMathSyntax(String.raw`\begin{enumerate}\item texte\end{enumerate}`), false);
  // Les formules à l'intérieur restent détectées (sinon plus rien ne serait typographié).
  assert.equal(hasMathSyntax(source), true);
  const parts = splitMathText(source);
  assert.equal(parts.filter(part => part.math).length, 3);
  assert.ok(parts.some(part => !part.math && part.text.includes('\\begin{enumerate}')));
  assert.ok(parts.some(part => !part.math && part.text.includes('Identifier')));

  // Et la liste est mise en page : chapeau, numéros, formules, aucun reste de LaTeX.
  const html = renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(source)));
  assert.match(html, /Consigne :/);
  assert.match(html, /1\./);
  assert.match(html, /2\./);
  assert.ok(html.includes(String.raw`X\sim\mathcal B(n,p)`));
  assert.ok(!html.includes('\\item'));
  assert.ok(!html.includes('\\begin{enumerate}'));

  // itemize → puces, description → terme en gras.
  const bullet = renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(String.raw`\begin{itemize}\item Un\item Deux\end{itemize}`)));
  assert.match(bullet, /•/);
  assert.ok(!bullet.includes('\\begin{itemize}'));
  const described = renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(String.raw`\begin{description}\item[Définition] Une fonction continue.\end{description}`)));
  assert.match(described, /<strong[^>]*>Définition<\/strong>/);

  // Un environnement mathématique garde son statut.
  assert.equal(hasMathSyntax(String.raw`\begin{aligned}x&=1\\y&=2\end{aligned}`), true);
  assert.equal(hasMathSyntax(String.raw`\begin{cases}x=1\\y=2\end{cases}`), true);
});

test('mise en page : les commandes LaTeX de document sont traitées par la mise en page', () => {
  const render = (text: string) => renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(text)));

  // Emphases : les marqueurs natifs du moteur.
  assert.match(render(String.raw`\textbf{Gras}`), /<strong[^>]*>Gras<\/strong>/);
  assert.match(render(String.raw`\textit{Italique}`), /<em[^>]*>Italique<\/em>/);
  assert.match(render(String.raw`\emph{Aussi}`), /<em[^>]*>Aussi<\/em>/);
  assert.match(render(String.raw`\underline{Souligné}`), /<u[^>]*>Souligné<\/u>/);
  assert.match(render(String.raw`\textbf{\emph{Les deux}}`), /<strong[^>]*>.*<em[^>]*>Les deux<\/em>/);

  // Liste sans environnement : « \item » orphelin reste une puce.
  assert.match(render(String.raw`\item Un\item Deux`), /•/);

  // Fins de ligne, paragraphes, espacements : plus aucun antislash imprimé.
  for (const source of [String.raw`a\\b`, String.raw`a\newline b`, String.raw`a\par b`, String.raw`a\bigskip b`, String.raw`a\vspace{2mm}b`]) {
    assert.ok(!render(source).includes('\\'), `Antislash résiduel pour ${source}`);
  }
  assert.equal(render(String.raw`\noindent Texte`).replace(/<[^>]+>/g, '').trim(), 'Texte');
  const centered = render(String.raw`\begin{center}Centré\end{center}`);
  assert.ok(centered.includes('Centré') && !centered.includes('\\begin'));

  // Échappements et symboles usuels d'un texte français.
  assert.ok(render(String.raw`50\% des élèves`).includes('50% des élèves'));
  assert.ok(render(String.raw`A \& B`).includes('A &amp; B')); // React échappe &
  assert.ok(render(String.raw`Suite\ldots{} fin`).includes('…'));

  // Dans une formule, rien n'est traduit : c'est KaTeX qui compose, donc plus
  // aucun antislash ne doit ressortir dans le texte affiché.
  for (const source of [String.raw`$\textbf{v}$`, String.raw`$a\\b$`, String.raw`$\itshape{ABC}$`]) {
    const markup = render(source);
    assert.ok(markup.includes('class="katex"'), `Formule non composée : ${source}`);
    assert.ok(!markup.includes('katex-error'), `Formule refusée par le moteur : ${source}`);
  }

  // Macros de confort : déclarées côté KaTeX (les graphies \itshape, \itsize,
  // \itesize n'existent dans aucun moteur : elles viennent du terrain).
  const katexConfig = readFileSync('src/lib/config/katex.ts', 'utf8');
  for (const macro of ['sout', 'itshape', 'itsize', 'itesize', 'ang', 'unit', 'abs', 'norme', 'vect']) {
    assert.match(katexConfig, new RegExp(`\\b${macro}`), `Macro ${macro} inconnue du moteur`);
  }
  // Aucune macro n'est confiée à KaTeX : il ré-analyserait le remplacement
  // et partirait en récursion infinie (sonde du 27/09).
  assert.ok(!/macros:\s*KATEX/.test(katexConfig), 'Aucune macro confiée à KaTeX');
  assert.match(katexConfig, /expandComfortMacros/, 'Les commandes de confort sont étendues avant le rendu');
  if (false) {
  }

  // KaTeX ne sait PAS couper une formule d'affichage : seule une formule plus
  // large que sa colonne devient défilable, et rien d'autre ne défile.
  const css = readIndexCss();
  assert.match(css, /\.katex-display[^{}]*\{[^}]*overflow-x:\s*auto/, 'Une formule display débordante défile');
  assert.ok(
    !/\.editor-item-body[^{}]*\{[^}]*overflow-x:\s*auto/.test(css),
    'La zone de description elle-même ne défile pas'
  );
  // La colonne des marqueurs est PLAFONNÉE : un libellé long se replie dans sa
  // colonne au lieu de ramener celle du texte à zéro (mesuré : 291 px contre
  // 0 px, texte illisible — une lettre par ligne).
  assert.match(
    css,
    /\.editor-list\s*\{[^}]*grid-template-columns:\s*fit-content\(45%\)\s*minmax\(0,\s*1fr\)/,
    'Colonne des marqueurs plafonnée'
  );
  // Un marqueur ne se coupe JAMAIS en deux lignes : la cellule hérite de
  // `overflow-wrap: anywhere` ([data-row-content]), donc sans `nowrap`
  // « 1. » se brisait en « 1 » puis « . » au début de la ligne suivante
  // (mesuré sur téléphone : marqueur sur 2 lignes, largeur 6 px).
  assert.match(
    css,
    /\.editor-item-marker\s*\{[^}]*white-space:\s*nowrap/,
    'Un marqueur de liste reste sur une seule ligne'
  );
  // Seul le LIBELLÉ d'une liste de définitions se replie : sa largeur minimale
  // (le mot le plus long) ne doit pas dépasser le plafond, sinon la colonne de
  // texte tombe à zéro (mesuré : 173 lignes d'une seule lettre).
  assert.match(
    css,
    /\.editor-item-marker-label\s*\{[^}]*overflow-wrap:\s*anywhere/,
    'Le libellé se replie pour ne pas écraser le texte'
  );
  // Les marqueurs de structure (A. / 1. / i.) sont des cellules FLEX : sans
  // `shrink-0`, le repli d'un titre long les comprimait jusqu'à couper le point.
  const contentRendererSource = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');
  const structureMarkers = contentRendererSource.match(/<bdi dir="ltr" className="(?:editor-section-letter )?shrink-0 whitespace-nowrap">/g) ?? [];
  assert.equal(structureMarkers.length, 3, 'Section, sous-section et sous-sous-section : marqueurs insécables');
});

test('listes : items multi-lignes, imbrication et grandes formules', () => {
  const render = (text: string) => renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(text)));
  const contentSpans = (html: string) => html.match(/<span class="editor-item-body[^"]*">([\s\S]*?)<\/span>/g) ?? [];
  const firstSpan = (html: string): string => contentSpans(html)[0] ?? '';

  // 1. Un item s'étale sur plusieurs lignes SANS sortir de sa colonne de
  //    contenu : la suite reste alignée sous le texte, pas sous le numéro.
  const continued = render(String.raw`\begin{enumerate}\item Première ligne \\ Deuxième ligne.\item Second.\end{enumerate}`);
  const firstItem = firstSpan(continued);
  assert.ok(firstItem.includes('Première ligne'), 'Le début de l\'item manque');
  assert.ok(firstItem.includes('Deuxième ligne.'), 'La continuation est sortie de l\'item');
  // La zone de description ne défile JAMAIS : les formules trop larges sont
  // coupées par KaTeX (displayOverflow: 'linebreak', vérifié plus bas).
  assert.ok(!continued.includes('overflow-x-auto'), 'Aucune barre de défilement dans la description');

  // 2. Une formule display au milieu d'un item garde SA ligne, dans l'item.
  const display = render(String.raw`\begin{enumerate}\item Soit :` + '\n' + String.raw`$$\int_0^1 x^2\,dx=\frac{1}{3}$$` + '\n' + String.raw`Puis conclure.\item Second.\end{enumerate}`);
  const displayItem = firstSpan(display);
  assert.match(displayItem, /Soit :/, 'Le texte avant la formule est conservé');
  assert.match(displayItem, /class="katex-display"/, 'La formule display est composée en bloc');
  assert.match(display, /Puis conclure\./, 'Le texte après la formule suit la formule');

  // 3. Imbrication : la sous-liste reste DANS son item parent (avant, le texte
  //    du premier sous-item était collé au parent et la liste était aplatie).
  const nested = render(String.raw`\begin{itemize}\item Point A\begin{enumerate}\item Détail 1\item Détail 2\end{enumerate}\item Point B\end{itemize}`);
  assert.ok(!nested.includes('Point A1.'), 'Le sous-item ne doit plus être collé au parent');
  assert.ok(nested.includes('Point A'), 'Le parent manque');
  assert.ok(nested.includes('Détail 1') && nested.includes('Détail 2'), 'Les sous-items manquent');
  assert.ok(nested.includes('Point B'), 'Le second item parent manque');
  assert.equal(contentSpans(nested).length, 4, 'Deux items parents + deux sous-items');
  // Le niveau imbriqué est LETTRÉ : des sous-questions se lisent a., b., c.
  assert.match(nested, /a\.[\s\S]*?Détail 1/);
  assert.match(nested, /b\.[\s\S]*?Détail 2/);

  // 4. Aucune ligne vide n'est nécessaire entre deux \item.
  const tight = render(String.raw`\begin{enumerate}\item Un\item Deux\item Trois\end{enumerate}`);
  assert.match(tight, /1\.[\s\S]*?Un[\s\S]*?2\.[\s\S]*?Deux[\s\S]*?3\.[\s\S]*?Trois/);

  // 5. Les puces tapées à la main absorbent aussi leurs suites (Markdown/LaTeX).
  const plain = render('- point un\nSuite du point\n- point deux');
  const plainItems = contentSpans(plain);
  assert.equal(plainItems.length, 2);
  assert.ok(plainItems[0].includes('Suite du point'), 'La continuation manuelle doit rester dans la puce');

  // 6. Tolérance : une fermeture orpheline ne coupe plus la lecture du texte.
  const orphan = render(String.raw`Avant\end{quote}Après`);
  assert.ok(orphan.includes('Après'), 'La fermeture orpheline ne doit rien faire disparaître');

  // 7. Liste imbriquée sans « \item » porteur (LaTeX invalide) : l'item
  //    manquant est créé, le contenu n'est jamais perdu.
  const headless = render(String.raw`\begin{itemize}\begin{enumerate}\item Orphelin\end{enumerate}\end{itemize}`);
  assert.ok(headless.includes('Orphelin'), 'Le contenu d\'une liste sans porteur doit être conservé');
  assert.equal(contentSpans(headless).length, 2, 'Item porteur créé + sous-item');

  // 8. Alignement : UNE grille par liste — la colonne des marqueurs se règle
  //    sur le plus large d'entre eux, donc tous les textes démarrent sur la
  //    même verticale (« 10. » ne décale pas son texte par rapport à « 1. »).
  const listGrids = (html: string) => html.match(/class="editor-list[^"]*"/g) ?? [];
  assert.equal(listGrids(continued).length, 1, 'Une seule grille pour toute la liste');
  assert.match(continued, /class="editor-item-marker"/);
  const nestedGrids = listGrids(nested);
  assert.equal(nestedGrids.length, 2, 'La sous-liste a sa propre grille');
  const described = render(String.raw`\begin{description}\item[Co] A\item[Beaucoup plus longue] B\end{description}`);
  assert.equal(listGrids(described).length, 1, 'Les libellés partagent la même grille');
  assert.match(described, /<strong[^>]*>Beaucoup plus longue<\/strong>/);
  // Le libellé est la SEULE cellule autorisée à se replier : les marqueurs
  // courts (numéros, puces) restent insécables pour que le point ne passe
  // jamais seul à la ligne suivante.
  assert.match(described, /class="editor-item-marker editor-item-marker-label"/, 'Le libellé porte sa propre classe');
  assert.match(continued, /class="editor-item-marker">1\./, 'Un marqueur court reste insécable');
  assert.ok(
    !/class="editor-item-marker editor-item-marker-label"[^>]*>1\./.test(continued),
    'Un numéro n’est pas traité comme un libellé'
  );
  // Les items tapés à la main sont groupés de la même façon.
  assert.equal(listGrids(plain).length, 1, 'Puces manuelles : une seule grille');

  // 9. Une formule display n'ajoute pas de ligne vide dans l'item : le numéro
  //    reste collé à la première ligne au lieu de flotter au-dessus.
  assert.ok(!firstSpan(display).includes('\n'), 'Aucune ligne vide autour de la formule display');

  // 10. Sous-questions : un niveau imbriqué est LETTRÉ (a., b.), le suivant
  //     numéroté en chiffres romains (i., ii.) — puce au premier niveau.
  const subQuestions = render(String.raw`\begin{itemize}\item Question\begin{itemize}\item Sous-question\item Autre sous-question\end{itemize}\end{itemize}`);
  assert.match(subQuestions, /a\.[\s\S]*?Sous-question/, 'Le niveau 2 doit être lettré');
  assert.match(subQuestions, /b\.[\s\S]*?Autre sous-question/);
  assert.equal((subQuestions.match(/>•<\/span>/g) ?? []).length, 1, 'Une seule puce : au premier niveau');
  const thirdLevel = render(String.raw`\begin{enumerate}\item A\begin{enumerate}\item B\begin{enumerate}\item C\item D\end{enumerate}\end{enumerate}\end{enumerate}`);
  assert.match(thirdLevel, /a\.[\s\S]*?i\.[\s\S]*?C/, 'Niveau 3 : chiffres romains');
  assert.match(thirdLevel, /ii\.[\s\S]*?D/);
  const manyItems = render(String.raw`\begin{enumerate}\item Racine\begin{enumerate}` + Array.from({ length: 28 }, (_, index) => '\\item Suite ' + (index + 1)).join('') + String.raw`\end{enumerate}\end{enumerate}`);
  assert.match(manyItems, /aa\.[\s\S]*?Suite 27/, 'Au-delà de z : aa, comme LaTeX');

  // 11. Une formule EN LIGNE ne supprime pas le retour à la ligne du texte :
  //     seule une formule display occupe sa propre ligne.
  const inlineKeepsBreak = render('Voir $x$ ici\nPuis la suite.');
  assert.ok(inlineKeepsBreak.includes('Voir ') && inlineKeepsBreak.includes(' ici</bdi>\n<bdi dir="ltr">Puis la suite.'), 'Le saut de ligne du texte doit rester');

  // 12. Numérotation arabo-indienne (`١.`) : reconnue comme une liste, donc le
  //     texte replié reste aligné sous le texte et non au début de la ligne.
  const arabicNumbered = render('١. Une première ligne très longue qui se replie sur la suivante\n٢. Deuxième point.');
  assert.equal(listGrids(arabicNumbered).length, 1, 'Une grille pour la liste arabo-indienne');
  assert.match(arabicNumbered, /class="editor-item-marker">١\./, 'Le marqueur arabo-indien vit dans sa colonne');
  assert.equal(contentSpans(arabicNumbered).length, 2, 'Deux items arabo-indiens reconnus');
  // …mais un décimal reste du texte (`1.5 kg`) : le point doit être suivi d'une espace.
  assert.equal(listGrids(render('1.5 kg de farine\n2.5 L d’eau')).length, 0, 'Un décimal n’est pas un item');
});

test('ordre chronologique : la date d un contenu ne recule pas devant la seance precedente', () => {
  const lessons: LessonsData = [{
    type: 'chapter',
    title: 'Suites',
    items: [
      { type: 'cours', title: 'Séance 1', date: '2026-02-12' },
      { type: 'cours', title: 'Séance 2', date: '2026-02-13' },
      { type: 'cours', title: 'Séance 3', date: '2026-02-12' },
    ],
  }];
  const order = buildContentDateOrder(lessons);
  const rows = buildLessonRows(lessons).filter(row => row.elementType === 'item');
  const third = order.get(rows[2].key);
  assert.equal(third?.previous, '2026-02-13');
  const warnings = dateOrderWarnings('2026-02-12', third, 'fr');
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].type, 'out-of-order');
  assert.ok(!warnings[0].message.includes('dateWarning.'));
  assert.match(warnings[0].message, /13 février 2026/);
  assert.equal(dateOrderWarnings('2026-02-13', third, 'fr').length, 0);
  assert.equal(dateOrderWarnings('2026-02-14', order.get(rows[1].key), 'fr').length, 1);
  assert.equal(dateOrderWarnings('2026-02-12', order.get(rows[0].key), 'fr').length, 0);
});

test('ordre chronologique : un contenu sans date ne rompt pas la chaine, un devoir en est exclu', () => {
  const lessons: LessonsData = [{
    type: 'chapter',
    title: 'Suites',
    items: [
      { type: 'cours', title: 'Séance 1', date: '2026-02-12' },
      { type: 'cours', title: 'Séance 2' },
      { type: 'devoir_maison', title: 'DM', date: '2026-02-20' },
      { type: 'cours', title: 'Séance 3', date: '2026-02-13' },
    ],
  }];
  const order = buildContentDateOrder(lessons);
  const rows = buildLessonRows(lessons).filter(row => row.elementType === 'item');
  assert.equal(order.has(rows[1].key), false);
  assert.equal(order.get(rows[2].key)?.previous, '2026-02-12');
  assert.equal(dateOrderWarnings('2026-02-13', order.get(rows[2].key), 'ar').length, 0);
  assert.equal(dateOrderWarnings('2026-02-10', order.get(rows[2].key), 'en').length, 1);
  assert.equal(dateOrderWarnings('2026-02-25', { following: '2026-02-20' }, 'en').length, 1);
  assert.equal(dateOrderWarnings('2026-02-11', undefined, 'fr').length, 0);
});

test('emploi du temps : le nom de classe est abrégé en niveau · filière · groupe', () => {
  assert.equal(abbreviateClassName('2Bacpc3', 'fr'), '2B·PC·3');
  assert.equal(abbreviateClassName('2ème Bac Sciences Physiques 3', 'fr'), '2B·PC·3');
  assert.equal(abbreviateClassName('2BSMA-A', 'fr'), '2B·SM-A');
  assert.equal(abbreviateClassName('2ème Bac Sciences Mathématiques A', 'fr'), '2B·SM-A');
  assert.equal(abbreviateClassName('1AC 1', 'fr'), '1AC·1');
  assert.equal(abbreviateClassName('3AC 2', 'fr'), '3AC·2');
  assert.equal(abbreviateClassName('Tronc Commun Scientifique', 'fr'), 'TC·S');
  assert.equal(abbreviateClassName('1ère Bac Sciences Expérimentales', 'fr'), '1B·SE');
  assert.equal(abbreviateClassName('2ème Bac Sciences Économiques 1', 'fr'), '2B·SE·1');
  assert.equal(abbreviateClassName('MPSI', 'fr'), 'MPSI');
  // Un nom libre n'est jamais perdu : il reste lisible tel quel.
  assert.equal(abbreviateClassName('Ma classe', 'fr'), 'Ma classe');
  assert.equal(abbreviateClassName('قسم الثالثة إعدادي 2', 'ar'), '3إ 2');
});

test('emploi du temps : libellé riche sur une ligne (palier + filière + groupe)', () => {
  const label = (name: string, locale: 'fr' | 'ar') => scheduleClassLabel(classIdentityFor(name, locale), locale);
  assert.equal(label('2ème Bac Sciences Physiques 3', 'fr'), '2ème Bac PC 3');
  assert.equal(label('2ème Bac Sciences Mathématiques A 1', 'fr'), '2ème Bac SM-A 1');
  assert.equal(label('1AC 2', 'fr'), '1er Collège 2');
  // Le palier porte déjà « Tronc commun » : pas de redondance « TC-S ».
  assert.equal(label('Tronc Commun Scientifique', 'fr'), 'Tronc commun S');
  // Arabe : ordinal chiffré (« 2 باك ») et initiales à points de l'intitulé officiel
  // (article « ال » et conjonction « و » ignorés : علوم الحياة والأرض → ع.ح.ا).
  assert.equal(label('قسم الثانية باك علوم فيزيائية 3', 'ar'), '2 باك ع.ف 3');
  assert.equal(label('قسم الثانية باك علوم الحياة والأرض 1', 'ar'), '2 باك ع.ح.ا 1');
  assert.equal(label('قسم الثالثة إعدادي 2', 'ar'), '3 إع 2');
  // Nom libre : repli sur l'abréviation compacte, jamais vide.
  assert.equal(label('Ma classe', 'fr'), 'Ma classe');
});

test('libellés de matière : masqués tant que l enseignant n en a qu une', () => {
  const maths = { subject: 'Mathématiques' };
  // Une seule matière : la ligne répéterait la même chose dans toute la grille.
  assert.equal(teachesSeveralSubjects([maths, maths]), false);
  assert.equal(teachesSeveralSubjects([maths]), false);
  assert.equal(teachesSeveralSubjects([]), false);
  assert.equal(teachesSeveralSubjects([], 'Amina'), false);
  // La casse, les accents et les espaces ne créent pas une fausse deuxième matière.
  assert.equal(teachesSeveralSubjects([maths, { subject: ' mathematiques ' }]), false);
  // Dès deux matières réellement portées par les cahiers, les libellés reviennent.
  assert.equal(teachesSeveralSubjects([maths, { subject: 'Physique-Chimie' }]), true);
  assert.equal(teachesSeveralSubjects([maths, { subject: 'SVT' }]), true);
});

test('collectTeacherSubjects : périmètre de l enseignant, déduplication, tri', () => {
  const classes = [
    { subject: 'Physique-Chimie', teacherName: 'Amina Berrada' },
    { subject: 'Mathématiques', teacherName: 'Amina  BERRADA' },
    { subject: 'Mathématiques', teacherName: 'Amina Berrada' },
    { subject: 'SVT', teacherName: 'Youssef Alami' },
  ];
  // Même enseignant (espaces multiples et casse neutralisés) : deux matières.
  assert.deepEqual(collectTeacherSubjects(classes, 'Amina Berrada'), ['Mathématiques', 'Physique-Chimie']);
  assert.deepEqual(collectTeacherSubjects(classes, 'Youssef Alami'), ['SVT']);
  assert.equal(teachesSeveralSubjects(classes, 'Amina Berrada'), true);
  assert.equal(teachesSeveralSubjects(classes, 'Youssef Alami'), false);
  // Nom inconnu : repli sur toutes les classes, comme sur un appareil partagé.
  assert.deepEqual(collectTeacherSubjects(classes, 'Inconnu'), ['Mathématiques', 'Physique-Chimie', 'SVT']);
  // Sans nom, le périmètre reste l'ensemble des classes.
  assert.equal(collectTeacherSubjects(classes).length, 3);
  // Doublons (casse/accents) dédupliqués — la première graphie rencontrée est
  // retenue — et tri alphabétique stable.
  assert.deepEqual(collectTeacherSubjects([{ subject: 'svt' }, { subject: 'SVT' }, { subject: ' mathématiques ' }]), ['mathématiques', 'svt']);
});

test('codes matières courts : tout le vocabulaire a un sigle lisible', () => {
  for (const subject of SUBJECTS) assert.ok(SUBJECT_ABBREV_MAP[subject], subject);
  assert.equal(SUBJECT_ABBREV_MAP['Physique-Chimie'], 'PC');
  assert.ok(SUBJECT_ABBREV_MAP['Sciences de la Vie et de la Terre'].length <= 4);
  assert.ok(SUBJECT_ABBREV_MAP['Mathématiques'].length <= 6);
});

test('formateurs Intl : une seule instance partagee par locale et options', () => {
  // Le rendu d'un tableau de seances appelait Intl une fois par ligne ET par
  // rendu ; l'instance est desormais partagee (cout paye une seule fois).
  assert.equal(dateTimeFormat('fr', { day: 'numeric' }), dateTimeFormat('fr', { day: 'numeric' }));
  assert.notEqual(dateTimeFormat('fr'), dateTimeFormat('ar'));
  assert.equal(numberFormat('ar', { minimumIntegerDigits: 2 }).format(4), '04');
  assert.equal(
    dateTimeFormat('fr', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
      .format(new Date('2026-02-13T00:00:00Z')),
    '13/02/2026',
  );
});

test('retrait hierarchique : un cran par niveau, renforce en paysage tactile', () => {
  // Le runner s'execute depuis la racine du depot.
  const css = readIndexCss();
  const renderer = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');
  for (const level of ['1', '2', '3']) {
    assert.match(css, new RegExp('\\.editor-indent-' + level + ' \\{ margin-inline-start: var\\(--editor-indent-' + level + '\\)'));
  }
  // Aucun filet vertical : le plan ne tient qu'aux crans de marge.
  assert.doesNotMatch(css, /editor-indent-rail/);
  // Le portrait reste sobre, le paysage tactile creuse davantage.
  assert.match(css, /--editor-indent-3: 14px/);
  const landscape = css.slice(css.indexOf('(pointer: coarse) and (orientation: landscape)'));
  assert.match(landscape, /--editor-indent-1: 22px/);
  assert.match(landscape, /--editor-indent-3: 62px/);
  assert.match(landscape, /--editor-lesson-indent: 16px/);
  // Chaque niveau du plan porte son propre cran, rien d'autre.
  assert.match(renderer, /editor-type-section editor-indent-1 font-semibold/);
  assert.match(renderer, /editor-type-subsection editor-indent-2 font-semibold/);
  assert.match(renderer, /editor-type-subsubsection editor-indent-3 italic/);
  assert.doesNotMatch(renderer, /editor-indent-rail/);
  // La description redevient un bloc adouci, sans barre verticale.
  assert.doesNotMatch(renderer, /border-s-\[2px\]/);
  // Les lignes de contenu s'alignent sur le même plan, sans filet.
  assert.match(renderer, /const lessonIndentClass = indices\.subsubsectionIndex !== undefined/);
  assert.match(renderer, /\$\{lessonIndentClass\}/);
  // Le papier partage exactement le meme plan, en millimetres.
  const print = [
  'src/features/editor/print.css',
  'src/features/editor/printRows.css',
  'src/features/editor/printRules.css',
].map(path => readFileSync(path, 'utf8')).join('\n');
  assert.match(print, /--editor-indent-1: 4mm/);
  assert.match(print, /--editor-indent-3: 12mm/);
  // Sur le papier non plus : ni rail, ni barre de description.
  assert.doesNotMatch(print, /border-inline-start/);
  assert.match(renderer, /print-lesson-item \$\{lessonIndentClass\}/);
  assert.match(renderer, /\$\{lessonIndentClass\}/);
  // Vérification sur le balisage réellement produit, pas seulement la source.
  const description = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ContentRenderer, { data: { type: 'exercice', title: 'Titre', description: 'Une description.' }, indices: { chapterIndex: 0 }, elementType: 'item', showDescriptions: true }),
  }));
  assert.ok(description.includes('editor-type-description'));
  assert.ok(!description.includes('border-s-'), 'La description ne doit plus porter de barre verticale');
  assert.ok(!description.includes('editor-indent-rail'));
});

test('numerotation des contenus : un compteur par type, remis a zero par chapitre', () => {
  const notebook: LessonsData = [
    {
      type: 'chapter', title: 'Chapitre 1', items: [
        { type: 'définition', title: 'Suite', description: '' },
        { type: 'définition', title: 'Limite', description: '' },
        { type: 'exemple', title: 'Calcul', description: '' },
        { type: 'devoir_maison', title: 'Devoir maison 1', description: '' },
        { type: 'définition', title: 'Continuité', description: '' },
      ],
    },
    {
      type: 'chapter', title: 'Chapitre 2', items: [
        { type: 'définition', title: 'Dérivée', description: '' },
        { type: 'définition', title: 'Primitive', description: '', number: '7' },
        { type: 'définition', title: 'Intégrale', description: '' },
      ],
    },
  ] as unknown as LessonsData;
  const numbers = buildContentNumbers(notebook);
  const values = [...numbers.values()];
  // Deux définitions du chapitre 1, puis l'exemple, puis la troisième définition ;
  // le compteur repart à 1 dans le chapitre 2 et le numéro saisi (7) avance le suivant.
  assert.deepEqual(values, ['1', '2', '1', '3', '1', '7', '8']);
  assert.equal(values.length, numbers.size);
  // L'évaluation ne consomme aucun numéro de contenu.
  assert.ok(!values.includes('Devoir'));
});

test('numerotation des contenus : desactivee, la carte reste vide', () => {
  const notebook = [{ type: 'chapter', title: 'C', items: [{ type: 'définition', title: 'D', description: '' }] }] as unknown as LessonsData;
  assert.equal(buildContentNumbers(notebook, false).size, 0);
  assert.equal(buildContentNumbers(notebook, true).size, 1);
});

test('pastilles de type : une forme commune, une famille de couleur par nature', () => {
  const shape = contentBadgeClass('théorème');
  assert.doesNotMatch(shape, /ring-1/, 'un lavis seul, sans anneau');
  assert.match(shape, /rounded-none/);
  // La géométrie vit dans `.content-badge` (index.css), partagée par l'éditeur,
  // la modale de séance et les réglages : sigle en chasse fixe (JetBrains Mono),
  // 10 px de corps, 5 px de rembourrage en ligne, 30 px de largeur au minimum,
  // chiffres à chasse fixe. Non layerisée, donc elle tient même lorsqu'un bouton
  // voisin porte ses propres utilitaires de rembourrage.
  assert.match(shape, /content-badge/);
  const css = readIndexCss();
  const rule = css.slice(css.indexOf('.content-badge {'), css.indexOf('}', css.indexOf('.content-badge {')));
  assert.match(rule, /min-width: 30px/);
  assert.match(rule, /padding: 2px 5px/);
  assert.match(rule, /font-family: var\(--font-mono\)/);
  assert.match(rule, /font-size: 10px/);
  assert.match(rule, /line-height: 1/);
  assert.match(rule, /font-variant-numeric: tabular-nums/);
  assert.ok(!css.slice(css.indexOf('.content-badge {')).includes('@layer'), 'la règle partagée reste hors @layer');
  // Théorème : famille terracotta / brique crimson ; deux types différents ne partagent pas
  // la même pastille, mais partagent exactement la même forme.
  assert.equal(contentBadgeClass('théorème').includes('#fbece8'), true);
  // Palette « Lumière d'Albâtre » : EX et EXO en sauge, PROPR brique, DÉF bleu
  // encre, REM ambre doré (joyau d'écran) ; le papier garde sa famille.
  assert.equal(contentBadgeClass('exemple').includes('#eaf5ee'), true);
  assert.equal(contentBadgeClass('propriété').includes('text-[#9e3b28]'), true);
  assert.equal(contentBadgeClass('définition').includes('text-[#245580]'), true);
  assert.equal(contentBadgeClass('remarque').includes('#fbf4e4'), true);
  assert.equal(contentBadgeClass('exercice').includes('#eaf5ee'), true);
  assert.equal(shape.replace(/bg-\[[^\]]+\]|text-\[[^\]]+\]|border-\[[^\]]+\]|dark:[^ ]+/g, ''), contentBadgeClass('exemple').replace(/bg-\[[^\]]+\]|text-\[[^\]]+\]|border-\[[^\]]+\]|dark:[^ ]+/g, ''));
  // Type inconnu : repli neutre, jamais de pastille vide.
  assert.equal(contentBadgeClass('inconnu'), contentBadgeClass());
  assert.equal(contentBadgeClass(undefined).includes('bg-muted'), true);
});

test('titre d’un devoir : rouge profond et voix éditoriale, écran comme papier', () => {
  const content = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');
  // Le repère de l'année, pas une action : une seule paire de types le porte.
  assert.match(content, /const isAssessment = item\.type === 'devoir_maison' \|\| item\.type === 'controle_continu'/, 'seuls les devoirs portent la voix du document');
  assert.match(content, /titleColorClass = isAssessment \? 'editor-type-evaluation' : config\.color/, 'les corrections gardent leur couleur de famille');
  assert.match(content, /flex items-center \$\{titleColorClass\} \$\{indentClass\}/, 'écran');
  assert.match(content, /'text-red-700' : titleColorClass/, 'papier : le chapitre garde son rouge, le devoir prend la teinte éditoriale');
  const css = readIndexCss();
  const start = css.indexOf('.editor-type-evaluation {');
  const rule = css.slice(start, css.indexOf('}', start));
  assert.match(rule, /font-family: var\(--font-display\)/, 'fonte des titres, pas la fonte du corps');
  assert.match(rule, /color: #9f1239/, 'rouge profond, contrasté sur fond clair');
  assert.match(css, /\.dark \.editor-type-evaluation \{ color: #f0a3b4; \}/, 'teinte adoucie en mode sombre');
});

test('numerotation : la pastille porte le numero calcule, la saisie reste maitresse', () => {
  const notebook = [
    {
      type: 'chapter', title: 'Chapitre 1', sections: [
        { name: 'Section A', items: [
          { type: 'définition', title: 'Premiere definition', description: '' },
          { type: 'définition', title: 'Deuxieme definition', description: '' },
          { type: 'proposition', title: 'Une proposition', description: '' },
          { type: 'activité', title: 'Activite decouverte', description: '' },
          { type: 'exercice', title: 'Exercice', description: '', number: '7' },
          { type: 'devoir_maison', title: 'Devoir maison 1', description: '' },
        ] },
      ],
    },
  ] as unknown as LessonsData;
  const numbers = buildContentNumbers(notebook);
  const rows = buildLessonRows(notebook).filter(row => row.elementType === 'item');
  const renderFor = (index: number) => renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ContentRenderer as never, {
      data: rows[index].data,
      indices: rows[index].indices,
      elementType: 'item',
      contentNumber: numbers.get(indicesKey(rows[index].indices)),
    } as never),
  }));
  // La pastille rend le sigle ET le numero, sur la meme ligne.
  assert.match(renderFor(0), /editor-kind-badge[\s\S]*?>DÉF<[\s\S]*?>1</);
  assert.match(renderFor(1), />2</);
  // Un compteur par type : la proposition repart a 1.
  assert.match(renderFor(2), /PROP[\s\S]*?>1</);
  // Activite et exercice sont numerotes comme le reste du manuel.
  assert.match(renderFor(3), /ACT[\s\S]*?>1</);
  // Un numero saisi a la main s'affiche meme sans entree dans la carte.
  assert.equal(numbers.get(indicesKey(rows[4].indices)), '7');
  assert.match(renderFor(4), /editor-kind-badge[\s\S]*?>7</);
});

test('numerotation : une evaluation garde son numero dans son titre, sans pastille', () => {
  const devoir = { type: 'devoir_maison', title: 'Devoir maison 1', description: '' };
  const rows = buildLessonRows([{ type: 'chapter', title: 'C', items: [devoir] }] as unknown as LessonsData);
  const numbers = buildContentNumbers([{ type: 'chapter', title: 'C', items: [devoir] }] as unknown as LessonsData);
  assert.equal(numbers.size, 0);
  const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ContentRenderer as never, { data: rows[1].data, indices: rows[1].indices, elementType: 'devoir_maison' } as never),
  }));
  assert.ok(!html.includes('editor-kind-badge'));
});

test('identite de classe : palier et filiere deduits du nom, sans jamais rien perdre', () => {
  const physics = classIdentityFor('2ème Bac Sciences Physiques 3', 'fr');
  assert.equal(physics.tierLabel, '2ème Bac');
  assert.equal(physics.stream, 'Sciences Physiques');
  assert.equal(physics.streamFullName, 'Sciences Physiques');
  assert.equal(physics.group, '3');

  assert.equal(classIdentityFor('Tronc Commun Scientifique', 'fr').tierLabel, 'Tronc commun');
  assert.equal(classIdentityFor('Tronc Commun Scientifique', 'fr').stream, 'Scientifique');
  assert.equal(classIdentityFor('1er Bac Sciences Expérimentales', 'fr').stream, 'Sciences Expérimentales');
  assert.equal(classIdentityFor('2ème Bac Sciences Mathématiques A', 'fr').stream, 'Sciences Mathématiques A');
  assert.equal(classIdentityFor('2ème Bac Sciences de la Vie et de la Terre Groupe 2', 'fr').stream, 'Sciences de la Vie et de la Terre');
  assert.equal(classIdentityFor('2ème Bac Sciences de la Vie et de la Terre Groupe 2', 'fr').group, '2');
  assert.equal(classIdentityFor('1er Bac Lettres et Sciences Humaines', 'fr').stream, 'Lettres et Sciences Humaines');

  // Collège et prépa : aucun badge, l'intitulé d'origine reste affiché.
  assert.equal(classIdentityFor('1AC', 'fr').tierLabel, null);
  assert.equal(classIdentityFor('1AC', 'fr').stream, null);
  assert.equal(classIdentityFor('1re année MPSI', 'fr').tierLabel, null);
  // Le groupe reste extrait, même quand il n'y a pas de badge.
  assert.equal(classIdentityFor('3AC 2', 'fr').group, '2');

  // Noms compactes : même décomposition que l'emploi du temps.
  assert.equal(classIdentityFor('2Bacpc3', 'fr').stream, 'Sciences Physiques');
  assert.equal(classIdentityFor('2Bacpc3', 'fr').group, '3');
  assert.equal(classIdentityFor('2BSMA-A', 'fr').stream, 'Sciences Mathématiques A');

  // Localisation : le badge suit la langue de l'interface, meme quand le nom
  // enregistre est l'intitule officiel francais.
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques', 'ar').tierLabel, 'الثانية بكالوريا');
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques', 'ar').stream, 'علوم فيزيائية');
  assert.equal(classIdentityFor('Tronc Commun Scientifique', 'ar').stream, 'العلمي');
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques', 'en').tierLabel, '2nd Bac');
  assert.equal(classIdentityFor('قسم الثالثة إعدادي 2', 'ar').tierLabel, 'الثالثة إعدادي');

  // Tout niveau du lycée porte un badge et une filière ; le collège et la
  // prépa gardent leur affichage habituel, sans badge inventé.
  for (const level of CLASS_LEVELS_BY_CYCLE.lycee) {
    const identity = classIdentityFor(level, 'fr');
    assert.ok(identity.tierLabel, level);
    assert.ok(identity.stream, level);
  }
  for (const level of [...CLASS_LEVELS_BY_CYCLE.college, ...CLASS_LEVELS_BY_CYCLE.prepa]) {
    assert.equal(classIdentityFor(level, 'fr').tierLabel, null, level);
  }

  // Nom libre : aucun badge invente, et le nom reste intact.
  const free = classIdentityFor('Ma classe', 'fr');
  assert.equal(free.tierLabel, null);
  assert.equal(free.full, 'Ma classe');
});

test('carte de classe : palier et filiere dans le titre, numero de groupe a part', () => {
  const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ClassCard as never, {
      classInfo: { id: 'c1', name: '2ème Bac Sciences Physiques 3', subject: 'Physique-Chimie' },
      onSelect: () => {},
      onConfigure: () => {},
    } as never),
  }));
  // La carte n'affiche plus de pastille de palier : le titre porte le niveau,
  // la filière ET le tout reste aligné quelle que soit la longueur du libellé.
  assert.ok(!html.includes('data-level-badge'));
  assert.ok(html.includes('2ème Bac'));
  assert.ok(html.includes('Sciences Physiques'));
  assert.ok(html.includes('keep-group-watermark'));
  // Le nom officiel reste annonce : aucune information n'est perdue a l'ecran.
  assert.ok(html.includes('2ème Bac Sciences Physiques 3'));
});

test('carte de classe : college et prepa gardent leur nom, avec le groupe separe une fois', () => {
  const render = (name: string) => renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(ClassCard as never, {
      classInfo: { id: 'c2', name },
      onSelect: () => {},
      onConfigure: () => {},
    } as never),
  }));
  for (const name of ['1AC 1', '3AC', '1re année MPSI']) {
    const html = render(name);
    assert.ok(!html.includes('data-level-badge'), name);
    assert.equal(html.includes('keep-group-watermark'), name === '1AC 1', name);
  }
});

test('noms de cartes : niveau, filiere et groupe apparaissent chacun une seule fois', () => {
  const cases = [
    ['1er Bac 3', 'fr', { tier: null, title: '1er Bac', group: '3', fullName: '1er Bac 3' }],
    ['Tronc Commun Scientifique 2', 'ar', { tier: 'الجذع المشترك', title: 'العلمي', group: '2', fullName: 'الجذع المشترك العلمي 2' }],
    ['Tronc Commun Scientifique 2', 'en', { tier: 'Common Core', title: 'Science', group: '2', fullName: 'Common Core Science 2' }],
    ['2ème Bac Sciences Physiques Sciences Physiques 3', 'fr', { tier: '2ème Bac', title: 'Sciences Physiques', group: '3', fullName: '2ème Bac Sciences Physiques 3' }],
    ['1AC1', 'fr', { tier: null, title: '1ère Année Collégiale', group: '1', fullName: '1ère Année Collégiale 1' }],
    ['Ma classe', 'fr', { tier: null, title: 'Ma classe', group: null, fullName: 'Ma classe' }],
  ] as const;
  for (const [name, locale, expected] of cases) {
    assert.deepEqual(classCardLabelFor(classIdentityFor(name, locale), locale), expected, name);
  }
  assert.equal(classCardLabelFor(classIdentityFor('قسم الجذع المشترك العلمي ٢', 'ar'), 'ar').fullName, 'الجذع المشترك العلمي ٢');
  assert.equal(classIdentityFor('TCS2', 'fr').stream, 'Scientifique');
  assert.equal(classIdentityFor('2ème Bac Sciences Mathématiques A 2').stream, 'Sciences Mathématiques A');
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques Sciences Physiques BIOF 3').stream, 'Sciences Physiques BIOF');
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques Option 12 bilingue').stream, 'Sciences Physiques Option 12 bilingue');
  assert.equal(classIdentityFor('2ème Bac Sciences Physiques groupe A').stream, 'Sciences Physiques');
});

test('titres accessibles : un seul nom par titre, sans perdre le groupe', () => {
  for (const name of ['1er Bac 3', '2ème Bac Sciences Physiques Sciences Physiques 3', '1AC1']) {
    const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
      React.createElement(ClassCard as never, { classInfo: { id: 'unique-title', name }, onSelect: () => {}, onConfigure: () => {} } as never),
    }));
    const heading = html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? '';
    assert.equal((heading.match(/class="sr-only"/g) ?? []).length, 1, name);
    assert.ok(!heading.includes('Sciences Physiques Sciences Physiques'), name);
    const label = classCardLabelFor(classIdentityFor(name, 'fr'), 'fr');
    assert.ok(html.includes(`aria-label="Ouvrir ${label.fullName}"`), name);
    assert.ok(!label.title.endsWith(` ${label.group}`), name);
  }
});

test('robustesse : un JSON importé abîmé ne casse aucun rendu', () => {
  // Cas mesuré : une leçon importée sans titre faisait
  // `item.title || config.name` → `undefined` → `splitMathText(undefined)` →
  // « Cannot read properties of undefined (reading 'matchAll') ».
  const render = (value: unknown) => renderToStaticMarkup(React.createElement('div', null, ...renderDescriptionWithBold(value)));
  const abimes: unknown[] = [undefined, null, 42, 0, true, false, {}, [], ['texte'], () => 'x'];

  for (const value of abimes) {
    const etiquette = String(value);
    assert.doesNotThrow(() => renderDescriptionWithBold(value), `description abîmée : ${etiquette}`);
    assert.doesNotThrow(() => splitMathText(value), `découpage abîmé : ${etiquette}`);
    assert.doesNotThrow(() => render(value), `rendu abîmé : ${etiquette}`);
    assert.ok(!render(value).includes('[object Object]'), `objet affiché : ${etiquette}`);
    assert.equal(hasMathSyntax(value), false, `formule fantôme : ${etiquette}`);
    assert.equal(detectTextDirection(value), null, `direction fantôme : ${etiquette}`);
    assert.equal(textDirectionAttribute(value), undefined, `attribut fantôme : ${etiquette}`);
    assert.equal(titleDirection(value, 'ltr'), 'ltr', `langue fantôme : ${etiquette}`);
  }

  // Un nombre reste affichable (page, numéro, année saisis en JSON).
  assert.ok(render(2026).includes('2026'));
  // Les vraies valeurs sont toujours détectées.
  assert.equal(detectTextDirection('الدوال العددية'), 'rtl');
  assert.equal(detectTextDirection('Fonctions numériques'), 'ltr');
  assert.equal(textDirectionAttribute('Continuité en un point'), 'ltr');
  assert.equal(titleDirection('١. الدرس : الدوال', 'ltr'), 'rtl');

  // Import : ni exception, ni objet dans les données, ni entrée fantôme.
  const importe = prepareImportedLessons([
    { type: 'chapter', items: 'pas un tableau', sections: [{ name: 42, title: {}, items: [null, 7, { title: undefined }] }] },
    { name: 'Chapitre sans titre', description: { objet: true } },
    'texte brut',
    null,
    17,
  ]);
  assert.ok(Array.isArray(importe.lessonsData));
  assert.ok(importe.lessonsData.length > 0, 'Le chapitre valide doit survivre');
  assert.ok(importe.lessonsData.every(chapitre => chapitre && typeof chapitre === 'object'));
  assert.ok(!JSON.stringify(importe.lessonsData).includes('"undefined"'));
  assert.ok(!JSON.stringify(importe.lessonsData).includes('[object Object]'));
  for (const chapitre of importe.lessonsData) {
    assert.doesNotThrow(() => render(chapitre.title));
  }

  // Le plantage exact signalé : un chapitre importé SANS titre ni nom. L'écran
  // faisait `item.title || config.name` → `undefined` → `splitMathText(undefined)`
  // → « Cannot read properties of undefined (reading 'matchAll') ».
  const bloc = (data: Record<string, unknown>, elementType: 'item' | 'chapter' | 'section', isPrint = false) => renderToStaticMarkup(
    React.createElement(LocaleProvider, { locale: 'fr', children:
      React.createElement(ContentRenderer, { data, indices: { chapterIndex: 0 }, elementType, isPrint, showDescriptions: true }),
    }),
  );
  for (const elementType of ['chapter', 'section', 'item'] as const) {
    const abime = { type: elementType, title: {}, name: [], description: 42, page: {}, number: {}, date: {}, remark: [] };
    assert.doesNotThrow(() => bloc({ type: elementType }, elementType), `bloc ${elementType} sans titre`);
    assert.doesNotThrow(() => bloc(abime, elementType), `bloc ${elementType} abîmé`);
    assert.ok(!bloc(abime, elementType).includes('[object Object]'), `objet affiché (${elementType})`);
    assert.doesNotThrow(() => bloc(abime, elementType, true), `impression ${elementType} abîmée`);
  }
  assert.doesNotThrow(() => bloc({ type: {} }, 'chapter'), 'type non textuel');

  // Noms de classe, de filière et de matière : mêmes valeurs abîmées (ils
  // arrivent du même JSON importé), aucun plantage et aucun objet affiché.
  for (const value of abimes) {
    const etiquette = String(value);
    assert.doesNotThrow(() => subjectKey(value), `clé de matière : ${etiquette}`);
    assert.doesNotThrow(() => abbreviateClassName(value as never, 'fr'), `abréviation : ${etiquette}`);
    assert.doesNotThrow(() => classCardLabelFor(classIdentityFor(value as never, 'fr'), 'fr'), `libellé : ${etiquette}`);
    assert.doesNotThrow(() => teachesSeveralSubjects([{ subject: value, teacherName: value }] as never), `matières : ${etiquette}`);
    assert.doesNotThrow(() => collectTeacherSubjects([{ subject: value, teacherName: value }] as never, value as never), `périmètre : ${etiquette}`);
    assert.ok(!abbreviateClassName(value as never, 'fr').includes('[object Object]'), `objet affiché : ${etiquette}`);
  }
});

test('impression : un titre contenant une formule part en KaTeX, jamais en TeX brut', () => {
  // « Document non prêt : vérifiez les formules et réessayez » : le garde-fou de
  // preparePrintContent refuse toute formule non composée restée dans le document
  // papier. Les titres d'item ET de chapitre/évaluation étaient rendus en texte
  // brut (MaybeKaTeX rend ses enfants tels quels dès qu'ils sont un arbre riche),
  // donc une seule formule dans un titre bloquait TOUTE l'impression.
  const render = (data: Record<string, unknown>, elementType: 'item' | 'chapter' | 'section') => renderToStaticMarkup(
    React.createElement(LocaleProvider, { locale: 'fr', children:
      React.createElement(ContentRenderer as never, {
        data,
        indices: { chapterIndex: 0, itemIndex: 0 },
        elementType,
        isPrint: true,
        showDescriptions: true,
        descriptionTypes: ['cours', 'exercice', 'devoir_maison'],
      } as never),
    }),
  );
  // Équivalent du contrôle réel : hors balises, plus aucun délimiteur $…$
  // (KaTeX consomme les délimiteurs et ne les réémet pas).
  const plainText = (html: string) => html.replace(/<[^>]+>/g, ' ');
  const cases: Array<[string, Record<string, unknown>, 'item' | 'chapter']> = [
    ['item', { type: 'exercice', title: 'Limite $x^2$ au voisinage', description: 'Calculer.' }, 'item'],
    ['item sans description', { type: 'cours', title: 'On pose $f(x)=x^2$', description: 'On a $f(x)=x^2$.' }, 'item'],
    ['chapitre', { type: 'chapter', title: String.raw`Chapitre 3 : Étude de $f(x)=\frac{1}{x}$` }, 'chapter'],
    ['évaluation', { type: 'devoir_maison', title: 'Devoir $n^2$' }, 'chapter'],
  ];
  for (const [label, data, elementType] of cases) {
    const html = render(data, elementType);
    assert.ok(html.includes('class="katex"'), `${label} : la formule doit être composée par KaTeX sur le papier`);
    assert.equal(hasMathSyntax(plainText(html)), false, `${label} : aucun TeX brut ne doit rester sur le papier`);
  }
});

test('selection : ouvrir l editeur de contenu ne vide plus la selection', () => {
  const editorSource = readFileSync('src/features/editor/Editor.tsx', 'utf8');
  const open = editorSource.slice(editorSource.indexOf('const handleOpenContentEditor'), editorSource.indexOf('const handleOpenDateModal'));
  assert.equal(open.includes('createSelectionState'), false);
  assert.ok(open.includes("draft.activeModal = 'editContent'"));
  const rowSource = readFileSync('src/features/editor/TableRow.tsx', 'utf8');
  const start = rowSource.indexOf('const handleContentDoubleClickCapture');
  const dbl = rowSource.slice(start, start + 1200);
  const revert = dbl.indexOf('onToggleSelect(indices);');
  const openEditor = dbl.indexOf('onDoubleClickEdit(indices);');
  assert.ok(revert > -1, 'le double-clic retablit la bascule du premier clic');
  assert.ok(openEditor > revert, 'la bascule est retablie AVANT l ouverture de la modale');
  assert.ok(dbl.includes('.cursor-text'), 'memes exclusions que le clic de selection');
});

test('seance fusionnee : la ligne selectionnee et la ligne editee restent distinctes', () => {
  const data: LessonsData = [{ type: 'chapter', title: 'Cours', items: [
    { type: 'exercice', title: 'Premiere ligne', date: '2026-09-14' },
    { type: 'exercice', title: 'Deuxieme ligne', date: '2026-09-14' },
  ] }];
  const { flatData: rows } = groupLessonRows(buildLessonRows(data));
  const noop = () => {};
  const render = (selectedKeys: ReadonlySet<string>, editingKey?: string) => renderToStaticMarkup(
    React.createElement(LocaleProvider, { locale: 'fr', children:
      React.createElement(MainTable, { lessonsData: data, visibleRows: rows, onClearSearch: noop,
        contentDirection: 'ltr', onOpenAddContentModal: noop, selectedKeys, onToggleSelect: noop,
        onOpenContentEditor: noop, newlyAddedIds: [], showDescriptions: true, editingKey }),
    }),
  );
  const count = (html: string, token: string) => html.split(token).length - 1;
  const SELECTED = 'data-row-state="selected"';
  const EDITING = 'data-row-state="editing"';

  // Une seule des deux lignes de la seance est selectionnee : un seul etat sur
  // une seule ligne, et la seance reste en neutre (avant : deux gris
  // identiques, impossible de dire laquelle etait visee).
  const selection = render(new Set([indicesKey(rows[1].indices)]));
  assert.equal(count(selection, SELECTED), 1);
  assert.equal(count(selection, EDITING), 0);
  assert.equal(selection.includes('bg-zinc-100'), false);

  // Cible de l'editeur, sans selection : etat dedie, jamais confondu avec elle.
  const editing = render(new Set<string>(), indicesKey(rows[1].indices));
  assert.equal(count(editing, EDITING), 1);
  assert.equal(count(editing, SELECTED), 0);

  // Les deux etats se cumulent dans UN attribut, donc sans se confondre.
  const both = render(new Set([indicesKey(rows[1].indices)]), indicesKey(rows[1].indices));
  assert.equal(count(both, 'data-row-state="selected editing"'), 1);

  // Aucun etat : aucun attribut du tout.
  const neutral = render(new Set<string>());
  assert.equal(count(neutral, 'data-row-state'), 0);

  // Le visuel vit dans son module, en registre MINIMAL (Keep / Vercel) : deux
  // aplats calibres, un filet de 1 px pour l'edition, ni rail ni ombre.
  const rowSource = readFileSync('src/features/editor/TableRow.tsx', 'utf8');
  assert.ok(rowSource.includes("import './editorRowStates.css';"));
  const css = readFileSync('src/features/editor/editorRowStates.css', 'utf8');
  assert.ok(css.includes('var(--workspace-active-ink) 14%'), 'aplat de selection');
  assert.ok(css.includes('var(--workspace-active-ink) 20%'), 'aplat d edition, un cran plus dense');
  assert.ok(css.includes('outline: 1px solid'), 'filet de 1 px, sans changer la boite');
  assert.equal(css.includes('box-shadow'), false, 'aucune ombre');
  assert.equal(css.includes('::before'), false, 'aucun rail a gauche');
  assert.equal(css.includes('linear-gradient'), false, 'aucun degrade');
  assert.ok(css.includes('.editor-row {'), 'transition portee par la ligne');

  // La seance qui porte une selection reste sur la surface de la carte :
  // l'accent ne teinte que les lignes visees.
  const groupClass = selection.match(/data-session-group="true"[^>]*class="([^"]*)"/)?.[1] ?? '';
  assert.ok(groupClass.includes('bg-card'), 'la seance garde la surface de la carte');
  assert.equal(groupClass.includes('bg-muted'), false, 'la seance ne porte plus de teinte');
});
