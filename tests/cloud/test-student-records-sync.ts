import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppConfig, PedagogicalEvent } from '../../src/types';
import { REMARK_EVENT_TYPE } from '../../src/domain/evaluations/notebookCheckRemarks';
import { useEvaluationActions } from '../../src/features/evaluations/hooks/useEvaluationActions';
import { extractSyncableSettings, mergeStudentFollowUpRecords } from '../../src/infrastructure/sync/syncSettings';
import { assertValidSyncSettings } from '../../api/_lib/validate';

/*
 * Les listes d'élèves s'enregistrent en continu : « annuler mes changements » et une liste vidée
 * doivent tenir face au cloud, qui garde encore la version envoyée entre-temps.
 */
const OLD = '2026-10-09T09:00:00.000Z';
const students: PedagogicalEvent['students'] = { names: ['Amal', 'Badr'], notebookConditions: { Amal: 'good' }, updatedAt: OLD };
const notebookCheck = (record?: PedagogicalEvent['students']): PedagogicalEvent => ({
  id: 'e1', type: REMARK_EVENT_TYPE, title: 'Contrôle des cahiers', date: '2026-10-09', createdAt: OLD, status: 'planned', students: record,
});

const device = (initial: Partial<AppConfig>) => {
  let config = { establishmentName: '', defaultTeacherName: '', printShowDescriptions: true, ...initial } as AppConfig;
  return {
    get config() { return config; },
    actions: () => useEvaluationActions('c', config, patch => { config = { ...config, ...patch }; }),
  };
};

test('annuler rend exactement l’enregistrement d’ouverture, et le cloud ne ramène pas la saisie annulée', () => {
  const phone = device({ pedagogicalEvents: { c: [notebookCheck(students)] } });
  assert.equal(phone.actions().saveEventStudents('e1', ['Amal', 'Badr', 'Chama']), true);
  const sent = structuredClone(phone.config);
  assert.equal(phone.actions().restoreEventStudents('e1', students), true);
  const merged = mergeStudentFollowUpRecords(phone.config, sent).pedagogicalEvents!.c[0].students!;
  const { updatedAt, ...content } = merged;
  const { updatedAt: before, ...opened } = students!;
  assert.deepEqual(content, opened);
  assert.ok(updatedAt > before, 'le retour en arrière est horodaté');
});

test('une liste vidée reste vide après la fusion avec un appareil en retard', () => {
  const cloud = { pedagogicalEvents: { c: [notebookCheck(students)] },
    assessmentParticipants: { c: { oral1: { names: ['Amal'], oralOutcomes: { Amal: 'mastered' }, updatedAt: OLD } } } } as unknown as Partial<AppConfig>;
  const phone = device(structuredClone(cloud));
  phone.actions().saveEventStudents('e1', []);
  phone.actions().saveOral('oral1', [], {});
  const merged = mergeStudentFollowUpRecords(phone.config, cloud);
  assert.deepEqual(merged.pedagogicalEvents!.c[0].students!.names, []);
  assert.deepEqual(merged.assessmentParticipants!.c.oral1.names, []);
});

test('annuler un premier relevé d’absences ne veut jamais dire « aucun absent »', () => {
  const phone = device({});
  phone.actions().saveAbsences('ds1', []);
  assert.equal(phone.config.assessmentAbsences!.c.ds1.cleared, undefined, '« aucun absent » est une information');
  phone.actions().restoreAbsences('ds1', undefined);
  assert.equal(phone.config.assessmentAbsences!.c.ds1.cleared, true, 'rien n’est constaté');
});

test('une activité supprimée ailleurs est signalée, jamais « enregistrée »', () => {
  const phone = device({ pedagogicalEvents: { c: [] } });
  assert.equal(phone.actions().saveEventStudents('e1', ['Amal']), false);
  assert.equal(phone.actions().restoreEventStudents('e1', students), false);
  assert.equal(phone.actions().saveEventDocument('e1', 'Sujet'), false);
  assert.deepEqual(phone.config.pedagogicalEvents!.c, []);
});

test('le serveur accepte les listes vidées ou annulées : les réglages continuent de se synchroniser', () => {
  const phone = device({ pedagogicalEvents: { c: [notebookCheck(students)] } });
  phone.actions().restoreEventStudents('e1', undefined);
  phone.actions().restoreParticipants('oral1', undefined);
  phone.actions().saveHomework('dm1', [], {});
  phone.actions().restoreAbsences('ds1', undefined);
  const payload = JSON.parse(JSON.stringify(extractSyncableSettings(phone.config)));
  assert.doesNotThrow(() => assertValidSyncSettings(payload, new Set(['c'])));
  assert.equal(payload.assessmentAbsences.c.ds1.cleared, true, 'l’information « rien n’est constaté » voyage avec les réglages');
});
