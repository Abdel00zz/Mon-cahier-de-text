import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { companionEyebrow } from '../../src/features/assistant/companionEyebrow';

test('l’intitulé du robot ne répète jamais son titre', () => {
  assert.equal(companionEyebrow('تثبيت التطبيق', 'تثبيت التطبيق'), null);
  assert.equal(companionEyebrow('Installation', 'Installation de l’app'), null, 'contenu dans le titre');
  assert.equal(companionEyebrow('  NOTIFICATIONS ', 'Notifications'), null, 'casse et espaces ignorés');
  assert.equal(companionEyebrow('Évaluation', 'evaluation à venir'), null, 'accents ignorés');
  assert.equal(companionEyebrow('الإِشعارات', 'تفعيل الإشعارات'), null, 'voyelles arabes ignorées');
  assert.equal(companionEyebrow('', 'Titre'), null);
  assert.equal(companionEyebrow(undefined, 'Titre'), null);
  assert.equal(companionEyebrow('اختياري', 'دفترك على الشاشة الرئيسية'), 'اختياري');
});

test('« Plus tard » ferme la ligne : à droite en français, à gauche en arabe', () => {
  const source = readFileSync('src/features/assistant/AssistantPopover.tsx', 'utf8');
  const link = source.indexOf('className="assistant-panel__link"');
  const dismiss = source.indexOf('className="assistant-panel__dismiss"');
  assert.ok(link > 0 && dismiss > link, 'le lien secondaire est rendu avant « Plus tard »');
  assert.match(source, /companionEyebrow\(message\.context, message\.title\)/u);
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b/iu, 'pas de couleur codée en dur');

  const css = readFileSync('src/features/assistant/companion.css', 'utf8');
  const root = postcss.parse(css);
  root.walkRules('.assistant-panel__navigation', rule => {
    rule.walkDecls('justify-content', decl => assert.equal(decl.value, 'flex-end'));
  });
  assert.match(css, /\.assistant-panel__navigation \.assistant-panel__link \{[^}]*margin-inline-end: auto/u);
});

test('la feuille du robot suit le thème : ni hexadécimal, ni sélecteur dupliqué, ni marge physique', () => {
  const css = readFileSync('src/features/assistant/companion.css', 'utf8');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/iu);
  assert.doesNotMatch(css, /\brgba?\(/u);
  assert.doesNotMatch(css, /space-between;\s*gap: 4px/u);
  const seen = new Map<string, number>();
  postcss.parse(css).walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes/u.test((rule.parent as postcss.AtRule).name)) return;
    const context = rule.parent?.type === 'atrule' ? `@${(rule.parent as postcss.AtRule).params} ` : '';
    const key = context + rule.selector.replace(/\s+/gu, ' ');
    seen.set(key, (seen.get(key) ?? 0) + 1);
    rule.walkDecls(decl => assert.doesNotMatch(decl.prop, /^(padding|margin)-(left|right)$/u, `${rule.selector} : ${decl.prop}`));
  });
  const duplicated = [...seen].filter(([, count]) => count > 1).map(([selector]) => selector);
  assert.deepEqual(duplicated, []);
});
