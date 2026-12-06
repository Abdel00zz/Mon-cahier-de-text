import type { AppConfig, ClassInfo } from '../../types';
import { readCachedConfig } from '../storage/configStorage';
import { CLASS_STORAGE_KEY, readStoredClasses } from '../storage/localClassStorage';
import { parseLocalJson } from '../storage/localJson';
import { readStoredNotebook, type StoredNotebook } from '../storage/notebookStorage';

export interface LocalSyncSnapshot {
  classes: ClassInfo[];
  config: AppConfig;
  notebooks: Map<string, StoredNotebook>;
}

export function readLocalSyncSnapshot(
  storage: Storage = localStorage,
  options?: { includeNotebooks?: boolean },
): LocalSyncSnapshot {
  const classesRaw = storage.getItem(CLASS_STORAGE_KEY);
  const classes = classesRaw === null
    ? []
    : storage === localStorage
      ? readStoredClasses()
      : (() => {
          const parsed = parseLocalJson<unknown>(classesRaw, CLASS_STORAGE_KEY, []);
          return Array.isArray(parsed) ? (parsed as ClassInfo[]) : [];
        })();

  const baseConfig = readCachedConfig();
  const configRaw = storage.getItem('appConfig_v1');
  const parsedConfig = configRaw === null
    ? null
    : parseLocalJson<Partial<AppConfig> | null>(configRaw, 'appConfig_v1', null);
  const merged = parsedConfig && typeof parsedConfig === 'object'
    ? { ...baseConfig, ...parsedConfig }
    : baseConfig;
  const config: AppConfig = {
    establishmentName: '',
    defaultTeacherName: '',
    printShowDescriptions: true,
    ...merged,
  };

  const notebooks = new Map<string, StoredNotebook>();
  if (options?.includeNotebooks !== false) {
    for (const classInfo of classes) {
      if (storage === localStorage) {
        notebooks.set(classInfo.id, readStoredNotebook(classInfo.id));
      } else {
        const key = `classData_v1_${classInfo.id}`;
        const raw = storage.getItem(key);
        if (!raw) {
          notebooks.set(classInfo.id, { lessonsData: [] });
        } else {
          const parsed = parseLocalJson<{ lessonsData?: StoredNotebook['lessonsData']; contentDirection?: unknown }>(
            raw,
            key,
            {},
          );
          notebooks.set(classInfo.id, {
            lessonsData: Array.isArray(parsed?.lessonsData) ? parsed.lessonsData : [],
            ...(parsed?.contentDirection === 'rtl' || parsed?.contentDirection === 'ltr'
              ? { contentDirection: parsed.contentDirection }
              : {}),
          });
        }
      }
    }
  }

  return { classes, config, notebooks };
}
