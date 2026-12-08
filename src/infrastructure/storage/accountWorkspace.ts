export const WORKSPACE_SCOPE_KEY = 'cdt_workspace_scope_v1';
export const WORKSPACE_SNAPSHOT_PREFIX = 'cdt_workspace_snapshot_v1_';

export interface WorkspaceScope {
  owner: string | null;
  revision: number;
}

export class WorkspaceSwitchError extends Error {
  constructor(message = 'Le compte actif a changé.') {
    super(message);
    this.name = 'WorkspaceSwitchError';
  }
}

const writers = new Set<() => void>();

export function registerWorkspaceWriter(flush: () => void): () => void {
  writers.add(flush);
  return () => {
    writers.delete(flush);
  };
}

export function readWorkspaceScope(storage?: Storage): WorkspaceScope | null {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(WORKSPACE_SCOPE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceScope>;
    if (typeof parsed.revision !== 'number') return null;
    return {
      owner: typeof parsed.owner === 'string' ? parsed.owner : null,
      revision: parsed.revision,
    };
  } catch {
    return null;
  }
}

export function workspaceIsCurrent(scope: WorkspaceScope | null | undefined): boolean {
  const current = readWorkspaceScope();
  if (!scope && !current) return true;
  if (!scope || !current) return false;
  return scope.owner === current.owner && scope.revision === current.revision;
}

export function captureWorkspaceLease(): () => boolean {
  const initial = readWorkspaceScope();
  return () => workspaceIsCurrent(initial);
}

const OWNED_PREFIXES = [
  'classData_v1_',
  'editJournal_v1_',
  'printMeta_v1_',
  'editor_actions_ignored_v1_',
  'cdt_sync_',
];
const OWNED_KEYS = ['classManager_v1', 'appConfig_v1', 'syncMeta_v1', 'syncPending_v1'];

function snapshotCurrentWorkspace(): Record<string, string> {
  const data: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return data;
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (OWNED_KEYS.includes(key) || OWNED_PREFIXES.some(prefix => key.startsWith(prefix))) {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    }
  }
  return data;
}

function clearWorkspaceKeys(): void {
  if (typeof localStorage === 'undefined') return;
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (OWNED_KEYS.includes(key) || OWNED_PREFIXES.some(prefix => key.startsWith(prefix))) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) localStorage.removeItem(key);
}

export function switchAccountWorkspace(
  nextOwner: string | null,
  options?: { legacyOwner?: string },
): WorkspaceScope {
  for (const flush of writers) {
    try { flush(); } catch { /* ignore */ }
  }
  const current = readWorkspaceScope();
  const previousOwner = current?.owner ?? options?.legacyOwner ?? null;

  if (typeof localStorage !== 'undefined' && previousOwner !== nextOwner) {
    if (previousOwner) {
      try {
        localStorage.setItem(WORKSPACE_SNAPSHOT_PREFIX + previousOwner, JSON.stringify(snapshotCurrentWorkspace()));
      } catch {
        // best effort snapshot
      }
    }
    if (previousOwner !== null || nextOwner === null) {
      clearWorkspaceKeys();
    }
    if (nextOwner) {
      try {
        const raw = localStorage.getItem(WORKSPACE_SNAPSHOT_PREFIX + nextOwner);
        if (raw) {
          const restored = JSON.parse(raw) as Record<string, string>;
          for (const [k, v] of Object.entries(restored)) {
            if (typeof v === 'string') localStorage.setItem(k, v);
          }
        }
      } catch {
        // start fresh
      }
    }
  }

  const nextScope: WorkspaceScope = {
    owner: nextOwner,
    revision: (current?.revision ?? 0) + 1,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(WORKSPACE_SCOPE_KEY, JSON.stringify(nextScope));
    } catch {
      // ignore
    }
  }
  return nextScope;
}
