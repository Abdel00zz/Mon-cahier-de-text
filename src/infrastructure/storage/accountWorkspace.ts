export const WORKSPACE_SCOPE_KEY = 'cdt_workspace_scope_v1';
export const WORKSPACE_SNAPSHOT_PREFIX = 'cdt_workspace_snapshot_v1_';

export interface WorkspaceScope {
  owner: string | null;
  revision: number;
  updatedAt?: string;
}

export class WorkspaceSwitchError extends Error {
  constructor(message = 'Impossible de changer de compte pendant une sauvegarde en cours.') {
    super(message);
    this.name = 'WorkspaceSwitchError';
  }
}

const SINGLETON_KEYS = [
  'appConfig_v1',
  'classManager_v1',
  'syncMeta_v1',
  'pendingSync_v1',
  'selected_cycle_v1',
  'dashboard_class_display_v1',
  'app_first_launch_v1',
] as const;

const PREFIX_KEYS = [
  'classData_v1_',
  'editJournal_v1_',
  'printMeta_v1_',
  'editor_actions_ignored_v1_',
  'cdt_notebook_origin_v1_',
] as const;

const workspaceWriters = new Set<() => boolean>();

export function registerWorkspaceWriter(writer: () => boolean): () => void {
  workspaceWriters.add(writer);
  return () => {
    workspaceWriters.delete(writer);
  };
}

export function readWorkspaceScope(storage: Storage = localStorage): WorkspaceScope | null {
  try {
    const raw = storage.getItem(WORKSPACE_SCOPE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceScope>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed.owner !== null && typeof parsed.owner !== 'string') ||
      typeof parsed.revision !== 'number'
    ) {
      return null;
    }
    return {
      owner: parsed.owner,
      revision: parsed.revision,
      ...(typeof parsed.updatedAt === 'string' ? { updatedAt: parsed.updatedAt } : {}),
    };
  } catch {
    return null;
  }
}

export function captureWorkspaceLease(): () => boolean {
  const revision = readWorkspaceScope()?.revision ?? 0;
  return () => (readWorkspaceScope()?.revision ?? 0) === revision;
}

export function workspaceIsCurrent(scope: WorkspaceScope | null | undefined): boolean {
  if (!scope) return false;
  const active = readWorkspaceScope();
  return active !== null && active.revision === scope.revision && active.owner === scope.owner;
}

function isWorkspaceDataKey(key: string): boolean {
  if ((SINGLETON_KEYS as readonly string[]).includes(key)) return true;
  return PREFIX_KEYS.some(prefix => key.startsWith(prefix));
}

function collectWorkspaceSnapshot(storage: Storage): Record<string, string> {
  const entries: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !isWorkspaceDataKey(key)) continue;
    const val = storage.getItem(key);
    if (val !== null) entries[key] = val;
  }
  return entries;
}

function clearWorkspaceKeys(storage: Storage): void {
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && isWorkspaceDataKey(key)) toRemove.push(key);
  }
  for (const key of toRemove) storage.removeItem(key);
}

export function switchAccountWorkspace(
  nextOwner: string | null,
  options?: { legacyOwner?: string; storage?: Storage },
): WorkspaceScope {
  const storage = options?.storage ?? localStorage;

  for (const writer of workspaceWriters) {
    try {
      if (!writer()) throw new WorkspaceSwitchError();
    } catch (error) {
      if (error instanceof WorkspaceSwitchError) throw error;
      throw new WorkspaceSwitchError(error instanceof Error ? error.message : undefined);
    }
  }

  const current = readWorkspaceScope(storage);
  const previousOwner = current?.owner ?? options?.legacyOwner ?? null;

  if (previousOwner && previousOwner !== nextOwner) {
    const snapshot = collectWorkspaceSnapshot(storage);
    if (Object.keys(snapshot).length > 0) {
      try {
        storage.setItem(`${WORKSPACE_SNAPSHOT_PREFIX}${previousOwner}`, JSON.stringify(snapshot));
      } catch {
        throw new WorkspaceSwitchError('Espace de stockage insuffisant pour conserver les données locales.');
      }
    }
    clearWorkspaceKeys(storage);
  } else if (previousOwner === null && nextOwner !== null) {
    const targetSnapshot = storage.getItem(`${WORKSPACE_SNAPSHOT_PREFIX}${nextOwner}`);
    if (targetSnapshot) {
      clearWorkspaceKeys(storage);
    }
  }

  if (nextOwner && previousOwner !== nextOwner) {
    const savedRaw = storage.getItem(`${WORKSPACE_SNAPSHOT_PREFIX}${nextOwner}`);
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [key, value] of Object.entries(parsed)) {
            if (isWorkspaceDataKey(key) && typeof value === 'string') {
              storage.setItem(key, value);
            }
          }
        }
      } catch {
        /* ignore corrupted snapshot and start fresh */
      }
    }
  }

  const nextScope: WorkspaceScope = {
    owner: nextOwner,
    revision: (current?.revision ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  storage.setItem(WORKSPACE_SCOPE_KEY, JSON.stringify(nextScope));
  return nextScope;
}
