import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MobileTabBar } from '../../src/components/navigation/MobileTabBar';
import { DesktopSidebar } from '../../src/components/navigation/DesktopSidebar';
import { NAV_COPY, navigationSwipeTarget } from '../../src/components/navigation/navigationConfig';
import { readAppRoute, classRoute } from '../../src/app/navigation/appRoutes';
import { notificationTarget } from '../../src/domain/notifications/notificationPresentation';
import type { ClassInfo } from '../../src/types';

test('navigation FR/AR/EN : classes et paramètres en haut, aide accessible en bas', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    const props = { activeTab: 'dashboard' as const, goTo: () => {}, copy: NAV_COPY[locale], isRtl: locale === 'ar' };
    const mobile = renderToStaticMarkup(createElement(MobileTabBar, props));
    const modalMobile = renderToStaticMarkup(createElement(MobileTabBar, { ...props, presentation: 'modal' }));
    assert.equal((mobile.match(/<button\b/g) ?? []).length, 3);
    assert.ok(mobile.includes(NAV_COPY[locale].dashboard));
    assert.ok(mobile.includes(NAV_COPY[locale].settings));
    assert.equal((mobile.match(/aria-current="page"/g) ?? []).length, 1);
    assert.match(modalMobile, /mobile-tab-bar--modal/, 'la barre de la fenêtre est embarquée dans sa pile de focus');
    const desktop = renderToStaticMarkup(createElement(DesktopSidebar, { ...props, expanded: true, toggle: () => {}, teacherName: 'Professeur test' }));
    assert.equal((desktop.match(/<button\b/g) ?? []).length, 4); // expand/collapse, classes, settings, help
    assert.ok(desktop.includes('Professeur test'));
    assert.ok(desktop.indexOf(`aria-label="${NAV_COPY[locale].dashboard}"`) < desktop.indexOf(`aria-label="${NAV_COPY[locale].settings}"`));
    assert.ok(desktop.indexOf(`aria-label="${NAV_COPY[locale].settings}"`) < desktop.indexOf(`aria-label="${NAV_COPY[locale].help}"`));
    assert.doesNotMatch(desktop, /<hr\b|role="separator"|border-t/);
    assert.equal((desktop.match(/aria-current="page"/g) ?? []).length, 1);
    for (const html of [mobile, desktop]) {
      assert.doesNotMatch(html, /Suivi pédagogique|Teaching Overview|التتبع التربوي/);
      const help = html.match(new RegExp('<button[^>]*aria-label="' + NAV_COPY[locale].help + '"[\\s\\S]*?</button>'))?.[0];
      if (html === desktop) {
        assert.ok(help?.includes('size-7'), 'Help icon is enlarged on desktop');
      } else {
        assert.equal((mobile.match(/size-\[22px\]/g) ?? []).length, 3, 'Mobile icons share the same 22px frame');
      }
    }
  }
});

test('mobile navigation requires a deliberate swipe, mirrors RTL and never opens help by swiping', () => {
  assert.equal(navigationSwipeTarget('dashboard', -90, 8, 240, false), 'settings');
  assert.equal(navigationSwipeTarget('dashboard', 90, 8, 240, true), 'settings');
  assert.equal(navigationSwipeTarget('settings', 90, 8, 240, false), 'dashboard');
  for (const [dx, dy, duration] of [[20, 1, 200], [-80, 75, 200], [-90, 0, 900], [-90, 0, -1]]) {
    assert.equal(navigationSwipeTarget('dashboard', dx, dy, duration, false), undefined);
  }
  assert.equal(navigationSwipeTarget('settings', -90, 0, 200, false), undefined);
  assert.equal(navigationSwipeTarget('help', -90, 0, 200, false), undefined);
});

test('mobile bottom navigation stays compact, safe-area aware and visually restrained', () => {
  const styles = readFileSync('src/components/navigation/navigation.css', 'utf8');
  const performanceStyles = readFileSync('src/styles/mobile-performance.css', 'utf8');
  assert.match(styles, /\.mobile-tab-bar\s*\{[^}]*position:\s*fixed;[^}]*bottom:\s*0;/s);
  assert.match(styles, /border-top:\s*1px solid var\(--ui-glass-border\)/);
  assert.match(styles, /border-radius:\s*0/);
  assert.match(styles, /padding:\s*5px 8px calc\(5px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(styles, /--mobile-tab-accent:\s*hsl\(var\(--primary\)\)/);
  assert.match(styles, /--mobile-tab-accent-wash:\s*hsl\(var\(--primary\) \/ \.09\)/);
  assert.match(styles, /min-height:\s*60px/);
  assert.match(styles, /\.mobile-tab-bar--modal \{[^}]*position:\s*relative/, 'la barre de la modale reste dans son flux');
  assert.match(styles, /@media \(max-width: 1023px\) \{\s*\.modal-bottom-navigation \{ display: block !important; \}/,
    'la barre intégrée apparaît dans la fenêtre sur téléphone et tablette');
  // Pastille active de 64 × 32 autour de l'icône, comme sur le rail.
  assert.match(styles, /\.workspace-nav-button--mobile \.workspace-nav-active \{\s*inset: 4px auto auto 50%; width: 64px; height: 32px;/);
  assert.match(styles, /padding-bottom:\s*calc\(4\.5rem \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(performanceStyles, /html:root \.mobile-tab-bar\s*\{[^}]*backdrop-filter:\s*blur\(8px\)/s);
});

test('anciens liens, identifiants mal encodés et classes absentes reviennent aux classes', () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const location = { hash: '#/notifications' };
  const info = { id: 'classe é', name: 'Classe test', teacherName: '', subject: 'Mathématiques', createdAt: '', color: '' } as ClassInfo;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => key === 'classManager_v1' ? JSON.stringify([info]) : null } });
  try {
    for (const hash of ['#/notifications', '#/notifications?axis=classes', '#/classe/%E0%A4%A', '#/classe/absente']) {
      location.hash = hash;
      assert.equal(readAppRoute().view, 'dashboard');
    }
    location.hash = classRoute(info.id);
    assert.equal(readAppRoute().activeClass?.id, info.id);
    location.hash = '#/parametres';
    assert.equal(readAppRoute().view, 'settings');
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else Reflect.deleteProperty(globalThis, 'window');
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage); else Reflect.deleteProperty(globalThis, 'localStorage');
  }
  assert.equal(notificationTarget('/#/notifications'), '/#/');
  assert.equal(notificationTarget('/#/classe/a'), '/#/classe/a');
  assert.equal(notificationTarget('https://outside.test'), '/#/');
});
