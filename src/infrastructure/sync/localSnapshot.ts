import type { AppConfig, ClassInfo } from '../../types';
import { readCachedConfig } from '../storage/configStorage';
import { readStoredClasses } from '../storage/localClassStorage';
import { readStoredNotebook, type StoredNotebook } from '../storage/notebookStorage';

export interface LocalSyncSnapshot {
    classes: ClassInfo[];
    config: AppConfig;
    notebooks: Map<string, StoredNotebook>;
}

export function readLocalSyncSnapshot(
    storage: Storage = typeof localStorage !== 'undefined' ? localStorage : ({} as Storage),
    options: { includeNotebooks?: boolean } = { includeNotebooks: true },
): LocalSyncSnapshot {
    void storage;
    const classes = readStoredClasses();
    const config = readCachedConfig();
    const notebooks = new Map<string, StoredNotebook>();

    if (options.includeNotebooks !== false) {
        for (const classInfo of classes) {
            notebooks.set(classInfo.id, readStoredNotebook(classInfo.id));
        }
    }

    return { classes, config, notebooks };
}
