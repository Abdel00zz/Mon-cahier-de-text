import { createNotebookActivityMemory, type NotebookActivity } from '@/domain/assistant/notebookActivity';
import { readWorkspaceScope } from './accountWorkspace';

const memory = createNotebookActivityMemory();
const classRevisions = new Map<string, string>();
let revCounter = 0;

function activeScope(): string {
  return readWorkspaceScope()?.owner ?? 'local';
}

export function rememberNotebookActivity(
  classId: string,
  operationType: string | undefined,
  historyAction: string,
): void {
  const scope = activeScope();
  const rev = `rev-${++revCounter}`;
  classRevisions.set(classId, rev);
  memory.record(scope, classId, rev, operationType, historyAction, Date.now());
}

export function readNotebookActivity(classId: string): NotebookActivity | undefined {
  const rev = classRevisions.get(classId);
  return memory.read(activeScope(), classId, rev, Date.now());
}
