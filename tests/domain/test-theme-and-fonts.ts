import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FONT_PRESET,
  FONT_PRESETS,
  FONT_PRESET_LIST,
  getFontPresetMeta,
  normalizeFontPreset,
} from '../../src/constants/fontPresets';
import {
  DEFAULT_THEME_PALETTE,
  THEME_PALETTES,
  normalizeThemePalette,
  paletteSelectionPatch,
} from '../../src/constants/themePalettes';
import { SYNCABLE_KEYS } from '../../src/infrastructure/sync/syncSettings';

test('font preset collection exposes 6 unique modern presets including Inter and Fira Sans', () => {
  assert.equal(FONT_PRESETS.length, 6);
  assert.equal(new Set(FONT_PRESETS).size, 6);
  assert.equal(DEFAULT_FONT_PRESET, 'inter-fira');

  const interFira = getFontPresetMeta('inter-fira');
  assert.match(interFira.latinBody, /Inter/);
  assert.match(interFira.latinBody, /Fira Sans/);
  assert.match(interFira.mono, /JetBrains Mono/);

  const firaHumanist = getFontPresetMeta('fira-humanist');
  assert.match(firaHumanist.latinDisplay, /Fira Sans/);
  assert.match(firaHumanist.arabicDisplay, /Cairo/);

  for (const preset of FONT_PRESET_LIST) {
    assert.ok(preset.latinDisplay.length > 0);
    assert.ok(preset.latinBody.length > 0);
    assert.ok(preset.arabicDisplay.length > 0);
    assert.ok(preset.arabicBody.length > 0);
    assert.ok(preset.mono.includes('JetBrains Mono'));
  }
});

test('normalizeFontPreset handles valid values and falls back cleanly', () => {
  for (const id of FONT_PRESETS) {
    assert.equal(normalizeFontPreset(id), id);
  }
  assert.equal(normalizeFontPreset('unknown-font'), DEFAULT_FONT_PRESET);
  assert.equal(normalizeFontPreset(undefined), DEFAULT_FONT_PRESET);
  assert.equal(normalizeFontPreset(42), DEFAULT_FONT_PRESET);
});

test('theme palettes normalize legacy names and apply dark-first patch for nuit', () => {
  assert.equal(THEME_PALETTES.length, 6);
  assert.equal(normalizeThemePalette('atelier'), DEFAULT_THEME_PALETTE);
  assert.equal(normalizeThemePalette('minerale'), 'minerale');
  assert.deepEqual(paletteSelectionPatch('nuit', 'light'), { palette: 'nuit', theme: 'dark' });
  assert.deepEqual(paletteSelectionPatch('nuit', 'dark'), { palette: 'nuit' });
  assert.deepEqual(paletteSelectionPatch('manuscrit', 'light'), { palette: 'manuscrit' });
});

test('fontPreset and palette are both included in cloud-syncable settings', () => {
  assert.ok(SYNCABLE_KEYS.includes('palette'));
  assert.ok(SYNCABLE_KEYS.includes('fontPreset'));
  assert.ok(SYNCABLE_KEYS.includes('theme'));
});
