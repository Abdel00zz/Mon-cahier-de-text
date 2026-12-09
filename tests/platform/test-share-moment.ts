import assert from 'node:assert/strict';
import test from 'node:test';
import type { LessonsData } from '../../src/types';
import { isShareMoment } from '../../src/domain/assistant/shareMoment';
import { decideCompanion } from '../../src/domain/assistant/companionDecision';
import { SHARE_KEY, completeMessage, postponeMessage, postponedKeys, recordMessageView, type CompanionMemory } from '../../src/domain/assistant/companionMemory';
import { companionShareMessage } from '../../src/features/assistant/companionShareCopy';
import { companionEyebrow } from '../../src/features/assistant/companionEyebrow';

const DAY = 86_400_000;
const today = '2026-12-04';
const now = Date.parse(`${today}T09:00:00Z`);
const notebook = (dates: string[]): LessonsData => [{ type: 'chapter', title: 'Chapitre', sections: [{ type: 'section', title: 'Partie',
  items: dates.map((date, index) => ({ type: 'cours', title: `Cours ${index}`, date })) }] }] as unknown as LessonsData;
const olderClass = { id: 'a', createdAt: new Date(now - 20 * DAY).toISOString() };

test('une semaine bien tenue : classe de deux semaines et trois séances datées sur sept jours', () => {
  const read = (dates: string[]) => () => notebook(dates);
  assert.equal(isShareMoment([olderClass], read(['2026-12-01', '2026-12-02', '2026-12-04']), today, now), true);
  assert.equal(isShareMoment([olderClass], read(['2026-12-01', '2026-12-02']), today, now), false, 'deux séances ne suffisent pas');
  assert.equal(isShareMoment([olderClass], read(['2026-11-20', '2026-11-21', '2026-11-22']), today, now), false, 'hors des sept derniers jours');
  assert.equal(isShareMoment([olderClass], read(['2026-12-01', '2026-12-02', '2026-12-09']), today, now), false, 'une date future ne compte pas');
  const young = { id: 'a', createdAt: new Date(now - 5 * DAY).toISOString() };
  assert.equal(isShareMoment([young], read(['2026-12-01', '2026-12-02', '2026-12-04']), today, now), false, 'classe trop récente');
  assert.equal(isShareMoment([{ id: 'a', createdAt: '' }], read(['2026-12-01', '2026-12-02', '2026-12-04']), today, now), false, 'âge inconnu');
  assert.equal(isShareMoment([olderClass], () => { throw new Error('illisible'); }, today, now), false);
  assert.equal(isShareMoment([olderClass], undefined, today, now), false);
});

test('recommander passe toujours en dernier, et seulement en ligne avec des services à jour', () => {
  const signals: Parameters<typeof decideCompanion>[0] = {
    guidance: { step: 'ready', classId: 'a', className: 'A' }, authenticated: true, online: true, syncStatus: 'synced', transfer: 'ready',
    inboxLoaded: true, inboxFailed: false, messages: [], hasNotebookReader: true, hasShareMoment: true,
  };
  assert.equal(decideCompanion(signals).kind, 'share');
  assert.equal(decideCompanion({ ...signals, hasContentSuggestion: true }).kind, 'offer');
  assert.equal(decideCompanion({ ...signals, pwaInstallRequired: true }).kind, 'install-app');
  assert.equal(decideCompanion({ ...signals, notificationPrompt: 'activate' }).kind, 'enable-notifications');
  assert.equal(decideCompanion({ ...signals, online: false }).kind, 'guidance');
  assert.equal(decideCompanion({ ...signals, syncStatus: 'pending' }).kind, 'guidance');
  assert.equal(decideCompanion({ ...signals, guidance: { step: 'schedule', classId: 'a', className: 'A', remaining: 1 } }).kind, 'guidance');
});

test('« Plus tard » reporte de 60 jours, un lien envoyé de 180 jours, trois vues le retirent', () => {
  const later = postponedKeys(postponeMessage({}, SHARE_KEY, now), now + 59 * DAY);
  assert.ok(later.messageKeys.has(SHARE_KEY));
  assert.equal(postponedKeys(postponeMessage({}, SHARE_KEY, now), now + 61 * DAY).messageKeys.has(SHARE_KEY), false);
  const done = completeMessage({}, SHARE_KEY, now);
  assert.ok(postponedKeys(done, now + 179 * DAY).messageKeys.has(SHARE_KEY));
  assert.equal(postponedKeys(done, now + 181 * DAY).messageKeys.has(SHARE_KEY), false);
  let memory: CompanionMemory = {};
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) memory = recordMessageView(memory, SHARE_KEY, day, now);
  assert.ok(postponedKeys(memory, now + DAY).messageKeys.has(SHARE_KEY), 'facultatif : retiré après trois journées de vues');
});

test('la dernière offre lue est mémorisée pour espacer les sollicitations', () => {
  const memory = recordMessageView(recordMessageView({}, 'offer:a', '2026-11-20', now), 'offer:b', '2026-11-28', now);
  assert.equal(postponedKeys(memory, now).lastOfferDay, '2026-11-28');
});

test('le message de recommandation : constat, puis suggestion, sans prix ni question', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    const message = companionShareMessage(locale);
    assert.ok(message.action);
    assert.ok(companionEyebrow(message.context, message.title));
    assert.doesNotMatch(message.detail, /[?؟]|\d+\s*(?:DH|MAD|€)|درهم|gratuit|free|مجان/iu);
    assert.ok(message.detail.length <= 220);
  }
});
