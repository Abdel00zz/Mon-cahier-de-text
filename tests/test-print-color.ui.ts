import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintView } from '../src/features/editor/PrintView';
import { LocaleProvider } from '../src/i18n/LocaleProvider';
import type { AppConfig, ClassInfo, LessonsData } from '../src/types';

test('le PDF applique le choix couleur et conserve les familles des badges dans les deux langues', () => {
  const lessons: LessonsData = [{ type: 'chapter', title: 'Chapitre 1', items: [
    { type: 'définition', title: 'Limite', date: '2026-10-01' },
    { type: 'théorème', title: 'Unicité', date: '2026-10-01' },
    { type: 'exercice', title: 'تطبيق', date: '2026-10-01' },
    { type: 'remarque', title: 'Repère', date: '2026-10-01' },
  ] }];
  const original = JSON.stringify(lessons);
  for (const locale of ['fr', 'ar'] as const) for (const colorContent of [false, true]) {
    const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale, children:
      React.createElement(PrintView, { lessonsData: lessons, classInfo: { id: 'A', name: 'Classe' } as ClassInfo,
        config: {} as AppConfig, contentDirection: locale === 'ar' ? 'rtl' : 'ltr', newlyAddedIds: [], colorContent, preview: true }) }));
    assert.ok(html.includes(`data-print-color="${colorContent ? 'color' : 'mono'}"`));
    for (const tone of ['blue', 'red', 'green', 'neutral']) assert.ok(html.includes(`data-content-tone="${tone}"`));
    assert.ok(html.includes('Limite') && html.includes('تطبيق'));
    if (locale === 'fr') {
      for (const label of ['Établissement :', 'Enseignant :', 'Classe :', 'Matière :', 'Année scolaire :']) {
        assert.ok(html.includes(label), `missing ${label}`);
      }
      assert.ok(!html.includes('Période imprimée'), 'le cahier s’imprime par parties : aucune période de tirage');
    } else {
      for (const label of ['المؤسسة التعليمية :', 'الأستاذ(ة) :', 'القسم / الفوج :', 'المادة الدراسية :', 'السنة الدراسية :']) {
        assert.ok(html.includes(label), `missing ${label}`);
      }
    }
  }
  assert.equal(JSON.stringify(lessons), original);
});

test('les segments de la fenêtre d’impression ne coupent jamais les libellés', () => {
  const css = readFileSync('src/features/editor/modals/PrintModal.css', 'utf8');
  assert.match(css, /\.print-settings-modal \.paper-segments \[role='radio'\] \{[^}]*white-space: nowrap;/, 'libellés sur une seule ligne');
  assert.match(css, /\.print-settings-modal \.paper-segments \[role='radio'\] \{[^}]*min-width: max-content;/, 'largeur minimale du libellé respectée');
  assert.match(css, /@media \(max-width: 639px\)[\s\S]*?\.print-settings-modal \.paper-segments \{ width: 100%; \}/, 'le contrôle passe pleine largeur sur mobile');
});

test('classeur continu : titres déjà imprimés absents du rendu, en-tête réservé à la vraie première page', () => {
  const lessons = [{ type: 'chapter', title: 'Chapitre déjà imprimé', _printContext: true, _printHidden: true, items: [], sections: [
    { name: 'Paragraphe ouvert', _printLabel: 'B', items: [{ type: 'définition', title: 'Nouvelle notion', date: '2026-11-09' }] },
  ] }] as unknown as LessonsData;
  const render = (pageNumberStart: number) => renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', children:
    React.createElement(PrintView, { lessonsData: lessons, classInfo: { id: 'A', name: 'Classe' } as ClassInfo,
      config: {} as AppConfig, contentDirection: 'ltr', newlyAddedIds: [], preview: true, headerMode: 'first', pageNumberStart }) }));
  const continued = render(4);
  assert.ok(!continued.includes('Chapitre déjà imprimé'), 'le titre déjà dans le classeur n’est pas répété');
  assert.ok(continued.includes('Paragraphe ouvert') && continued.includes('Nouvelle notion'));
  assert.ok(!continued.includes('Établissement :'), 'pas d’en-tête au milieu du classeur');
  assert.ok(render(1).includes('Établissement :'), 'en-tête sur la première page du cahier');
});
