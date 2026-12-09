import assert from 'node:assert/strict';
import test from 'node:test';
import { createNotebookActivityMemory } from '../../src/domain/assistant/notebookActivity';
import { contentSuggestionMessage } from '../../src/features/assistant/contentSuggestionCopy';
import { resolveContentSuggestion } from '../../src/domain/assistant/contentSuggestion';
import type { ClassInfo } from '../../src/types';

test('confirmed edits, session assignments and drag ordering have distinct reactions', () => {
  const memory = createNotebookActivityMemory();
  for (const [operation, kind] of [['add-item', 'content'], ['edit-merged-content', 'content'], ['assign-date', 'dates'], ['reorder', 'order'], ['move-content', 'order'], ['manage-lessons', 'content']] as const) {
    memory.record('teacher-a', 'class', operation, operation, 'edit', 10);
    assert.equal(memory.read('teacher-a', 'class', operation, 11)?.kind, kind);
  }
  memory.record('teacher-a', 'class', 'r', 'remove-content', 'edit', 12);
  assert.equal(memory.read('teacher-a', 'class', 'r', 13), undefined, 'removing content is not a movement');
});

test('undo, redo and load do not invent a newly completed operation', () => {
  for (const action of ['undo', 'redo', 'reset']) {
    const memory = createNotebookActivityMemory();
    memory.record('owner', 'class', 'old', 'assign-date', 'edit', 10);
    memory.record('owner', 'class', 'new', 'assign-date', action, 11);
    assert.equal(memory.read('owner', 'class', 'new', 12), undefined);
  }
});

test('session memory is bounded and invalidated by account switch, cloud revision, elapsed time or clock rollback', () => {
  for (const [scope, revision, now] of [['other-owner', 'r', 11], ['owner', 'new-cloud-r', 11], ['owner', 'r', 1_800_011], ['owner', 'r', 9]] as const) {
    const memory = createNotebookActivityMemory();
    memory.record('owner', 'class', 'r', 'reorder', 'edit', 10);
    assert.equal(memory.read(scope, 'class', revision, now), undefined);
  }
  const bounded = createNotebookActivityMemory();
  for (let index = 0; index < 25; index++) bounded.record('owner', String(index), 'r', 'edit-content', 'edit', index);
  assert.equal(bounded.read('owner', '0', 'r', 30), undefined);
  assert.equal(bounded.read('owner', '24', 'r', 30)?.kind, 'content');
});

test('repeat saves of the same revision never restart the attention lifetime', () => {
  const memory = createNotebookActivityMemory();
  memory.record('owner', 'class', 'r', 'edit-content', 'edit', 10);
  memory.record('owner', 'class', 'r', 'edit-content', 'edit', 1000);
  assert.equal(memory.read('owner', 'class', 'r', 1001)?.at, 10);
});

test('a class edited in the last 30 minutes postpones the offer instead of triggering it', () => {
  const target = { id: 'a', name: 'MPSI 2', createdAt: '' } as unknown as ClassInfo;
  const brief = () => [{ type: 'chapter', title: 'Cours' }] as never;
  const memory = createNotebookActivityMemory();
  memory.record('owner', 'a', 'r', 'edit-content', 'edit', 0);
  const at = (now: number) => resolveContentSuggestion({ classes: [target], now, readLessons: brief,
    readActivity: id => memory.read('owner', id, 'r', now) });
  assert.equal(at(60_000), undefined, 'pendant le travail, aucune sollicitation');
  assert.equal(at(31 * 60_000)?.target.id, 'a', 'l’offre revient une fois le travail terminé');
});

test('legacy local data with an unsupported origin stays neutral rather than crashing or guessing', () => {
  const target = { id: 'a', name: 'Classe A', createdAt: '', notebookContentOrigin: 'unexpected' } as unknown as ClassInfo;
  const suggestion = resolveContentSuggestion({ classes: [target], now: 10, readLessons: () => [{ type: 'chapter', title: 'Cours' }] });
  assert.equal(suggestion?.origin, 'unknown');
  assert.ok(suggestion && contentSuggestionMessage(suggestion, 'fr', '2026-10-22').detail);
});
