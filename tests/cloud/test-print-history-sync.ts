import assert from 'node:assert/strict';
import test from 'node:test';
import { getNewDates, readPrintMeta, sessionPrintSignatures, recordPrint, savePrintPrefs, toSyncedPrintRecord } from '../../src/infrastructure/printing/printMeta';
import { mergePrintHistory, mergePrintRecord, encodePrinted } from '../../src/domain/notebook/printHistory';
import { extractSyncableSettings, mergeSyncableSettings } from '../../src/infrastructure/sync/syncSettings';
import { touchesSyncableSettings } from '../../src/infrastructure/sync/settingsPush';
import { removeDeletedClassReferences } from '../../src/infrastructure/sync/pullHelpers';
import { assertValidSyncSettings } from '../../api/_lib/validate';
import type { LessonsData } from '../../src/types';
import { readFileSync } from 'node:fs';

const sourceOf = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const notebook: LessonsData = [{ type: 'chapter', title: 'Limites', sections: [
  { name: 'Définition', date: '2026-10-01', items: [] },
  { name: 'Propriétés', date: '2026-10-08', items: [] },
] }] as any;

/** Un appareil = un localStorage distinct. */
function device(context: test.TestContext) {
  const data = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const api = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  context.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else Reflect.deleteProperty(globalThis, 'localStorage'); });
  return { use: () => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: api }) };
}

test('historique synchronisé : une séance imprimée sur la tablette n’est plus « nouvelle » sur le téléphone', context => {
  const tablet = device(context);
  const phone = device(context);

  tablet.use();
  const signatures = Object.fromEntries(Object.entries(
    sessionPrintSignatures(notebook),
  ).filter(([date]) => date === '2026-10-01'));
  assert.ok(recordPrint('c1', signatures, undefined, '2026-10-02T08:00:00.000Z'));
  savePrintPrefs('c1', { textSize: 'l', lineSpacing: 'aere', pageNumbers: false, headerMode: 'all' }, undefined, '2026-10-02T08:00:00.000Z');
  const cloud = { c1: toSyncedPrintRecord(readPrintMeta('c1'))! };

  phone.use();
  assert.deepEqual(getNewDates(notebook, 'c1'), ['2026-10-01', '2026-10-08'], 'sans le cloud, tout est nouveau');
  const merged = readPrintMeta('c1', cloud.c1);
  assert.deepEqual(getNewDates(notebook, 'c1', merged), ['2026-10-08']);
  assert.deepEqual(merged.prefs, { textSize: 'l', lineSpacing: 'aere', pageNumbers: false, headerMode: 'all' }, 'la mise en page suit l’enseignant');
  assert.equal(merged.lastPrintedAt, '2026-10-02T08:00:00.000Z');
});

test('historique synchronisé : fusion sans perte, commutative et idempotente', () => {
  const a = { printed: { '2026-10-01': encodePrinted('aaaaaaaaaaaaaaaa', '2026-10-02T08:00:00Z') }, lastPrintedAt: '2026-10-02T08:00:00Z' };
  const b = { printed: {
    '2026-10-01': encodePrinted('bbbbbbbbbbbbbbbb', '2026-10-05T08:00:00Z'),
    '2026-10-08': encodePrinted('cccccccccccccccc', '2026-10-09T08:00:00Z'),
  }, prefs: { textSize: 's', lineSpacing: 'compact', pageNumbers: true, headerMode: 'none' } as const, prefsAt: '2026-10-09T08:00:00Z' };
  const ab = mergePrintRecord(a, b)!;
  assert.deepEqual(ab, mergePrintRecord(b, a));
  assert.deepEqual(mergePrintRecord(ab, ab), ab);
  assert.match(ab.printed['2026-10-01'], /^b{16}@/, 'la réimpression la plus récente remplace l’ancienne signature');
  assert.ok(ab.printed['2026-10-08']);
  assert.equal(ab.prefs?.textSize, 's');
});

test('historique synchronisé : voyage avec les réglages et déclenche un envoi cloud', () => {
  const printHistory = { c1: { printed: { '2026-10-01': encodePrinted('aaaaaaaaaaaaaaaa', '2026-10-02T08:00:00Z') } } };
  assert.deepEqual(extractSyncableSettings({ printHistory }).printHistory, printHistory);
  assert.ok(touchesSyncableSettings(['printHistory']));
  // Des réglages distants plus récents n'effacent pas une impression locale.
  const local = { printHistory: { c1: { printed: { '2026-10-08': encodePrinted('cccccccccccccccc', '2026-10-09T08:00:00Z') } } } };
  const merged = mergeSyncableSettings(local, { printHistory } as any);
  assert.deepEqual(Object.keys(merged.printHistory!.c1.printed).sort(), ['2026-10-01', '2026-10-08']);
  assert.equal(removeDeletedClassReferences(merged, new Set(['c1'])).config.printHistory?.c1, undefined);
});

test('API : l’historique est nettoyé, borné et une classe supprimée ne bloque pas l’envoi', () => {
  const merged = mergePrintHistory(undefined, {
    c1: { printed: { '2026-10-01': encodePrinted('aaaaaaaaaaaaaaaa', '2026-10-02T08:00:00Z'), bad: 'not-a-signature' } },
    deleted: { printed: { '2026-10-01': encodePrinted('aaaaaaaaaaaaaaaa', 1) } },
  }, new Set(['c1']))!;
  assert.deepEqual(Object.keys(merged), ['c1']);
  assert.deepEqual(Object.keys(merged.c1.printed), ['2026-10-01']);
  assert.equal(mergePrintHistory(undefined, undefined), undefined);
  // La validation de l'API ne rejette pas un envoi qui porte une classe supprimée.
  assert.doesNotThrow(() => assertValidSyncSettings({ printHistory: { deleted: {} } }, new Set(['c1'])));
  assert.match(sourceOf('api/sync.ts'), /mergePrintHistory\(existing\.settings\?\.printHistory, submittedSettings\?\.printHistory, validClassIds\)/);
});
