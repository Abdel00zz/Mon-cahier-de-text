import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SETTINGS_SECTIONS, readSettingsTarget } from '../../src/features/settings/settingsSections';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import { ProfileTab } from '../../src/features/settings/components/ProfileTab';
import { SUBJECTS, formatLocalizedSubjectDisplayName } from '../../src/constants';
import { ServicesSection } from '../../src/features/settings/components/ServicesSection';

test('all seven settings sections retain direct links and legacy aliases', () => {
  assert.equal(SETTINGS_SECTIONS.length, 7);
  assert.equal(SETTINGS_SECTIONS.length % 2, 1, 'avec la carte Guide, la grille mobile reste paire');
  for (const { id } of SETTINGS_SECTIONS) assert.equal(readSettingsTarget(id), id);
  assert.equal(readSettingsTarget('archives'), 'compte');
  assert.equal(readSettingsTarget('donnees'), 'compte');
  for (const value of ['__proto__', 'toString', '', 'unknown', null]) assert.equal(readSettingsTarget(value), undefined);
});

test('collapsed subject choices keep every selected subject visible in both languages', () => {
  const subject = SUBJECTS[SUBJECTS.length - 1];
  for (const locale of ['fr', 'ar'] as const) {
    const html = renderToStaticMarkup(createElement(LocaleProvider, { locale, children:
      createElement(ProfileTab, {
        config: { establishmentName: '', defaultTeacherName: '', printShowDescriptions: true, selectedSubjects: [subject] },
        onDraft: () => {}, onToggleSubject: () => {}, onToggleCycle: () => {},
      }),
    }));
    assert.ok(html.includes(formatLocalizedSubjectDisplayName(subject, locale)), 'selected subject beyond the initial six stays visible');
    assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /role="group" aria-labelledby=/);
  }
});


test('la section Services décrit le service et le partage, sans jamais afficher de prix', () => {
  for (const locale of ['fr', 'ar'] as const) {
    const html = renderToStaticMarkup(createElement(LocaleProvider, { locale, children: createElement(ServicesSection) }));
    assert.doesNotMatch(html, /\d+\s*(?:DH|MAD|€)|درهم|gratuit|مجان/iu);
    assert.equal((html.match(/<li /g) ?? []).length, 3, 'trois points concrets');
    assert.match(html, /wa\.me\/\d+/u, 'le bouton WhatsApp apparaît quand un numéro est configuré');
    assert.match(html, locale === 'ar' ? /إرسال الرابط/u : /Envoyer le lien/u);
  }
});
