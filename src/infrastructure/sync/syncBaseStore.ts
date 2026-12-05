/**
 * Ancêtres communs de la fusion à trois voies : pour chaque cahier (et pour
 * les réglages), la dernière version identique sur cet appareil et dans le
 * cloud. Rangés dans IndexedDB, hors du quota du localStorage qui garde les
 * données vivantes. Au mieux : sans ancêtre (navigateur privé, stockage
 * effacé), la synchronisation revient à la règle « la plus récente gagne,
 * l'autre version est archivée », jamais à une perte silencieuse.
 */
const DATABASE = 'cdt-sync-base';
const STORE = 'bases';

let opening: Promise<IDBDatabase | null> | null = null;

const database = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (opening) return opening;
  const pending = new Promise<IDBDatabase | null>(resolve => {
    try {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).then(db => {
    if (!db) opening = null;
    return db;
  });
  opening = pending;
  return pending;
};

const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> => {
  const db = await database();
  if (!db) return undefined;
  return new Promise(resolve => {
    try {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
};

const keyOf = (owner: string, subject: string) => `${owner}\u0000${subject}`;

/** Ancêtre d'un cahier (`class:<id>`) ou des réglages (`settings`), lié au compte. */
export const readSyncBase = <T>(owner: string, subject: string): Promise<T | undefined> =>
  run<T>('readonly', store => store.get(keyOf(owner, subject)));

export const writeSyncBase = (owner: string, subject: string, value: unknown): void => {
  void run('readwrite', store => store.put(structuredClone(value), keyOf(owner, subject)));
};
