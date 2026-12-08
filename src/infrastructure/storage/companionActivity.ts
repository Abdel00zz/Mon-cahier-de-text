import { createNotebookActivityMemory, type NotebookActivity } from '../../domain/assistant/notebookActivity';
import { readWorkspaceScope } from './accountWorkspace';

const memory = createNotebookActivityMemory();

function currentScopeKey(): string {
  const scope = readWorkspaceScope();
  return `${scope?.owner ?? 'local'}:${scope?.revision ?? 0}`;
}

export function rememberNotebookActivity(
  classId: string,
  operationOrRevision: string | undefined,
  historyAction?: string,
  extraAction?: string,
  now = Date.now(),
): void {
  const scope = currentScopeKey();
  if (extraAction !== undefined) {
    memory.record(scope, classId, operationOrRevision ?? '', historyAction, extraAction, now);
    return;
  }
  memory.record(scope, classId, '', operationOrRevision, historyAction ?? 'edit', now);
}

export function readNotebookActivity(
  classId: string,
  revision?: string,
  now = Date.now(),
): NotebookActivity | undefined {
  return memory.read(currentScopeKey(), classId, revision, now);
}
