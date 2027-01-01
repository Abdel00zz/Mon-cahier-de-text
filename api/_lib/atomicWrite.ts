import { randomUUID } from 'node:crypto';
import { HttpError } from './http.js';
import { KEYS, isFirestoreStore, type RedisClient } from './redis.js';

/** Every account writer must acquire this revision BEFORE reading its inputs.
 * No expiring lock: a delayed request can never commit over a newer revision.
 * The revision survives account deletion to prevent ABA on recreation.
 */
const accountRevisionKey = (phone: string) => `revision:account:${phone}`;

/** Révision du compte, changée par chaque écriture : un appareil la compare pour savoir s'il doit se mettre à jour. */
export const readAccountRevision = async (redis: RedisClient, phone: string): Promise<string> =>
    await redis.get<string>(accountRevisionKey(phone)) ?? '';

export const beginAccountWrite = async (redis: RedisClient, phone: string) => {
    const revisionKey = accountRevisionKey(phone);
    const revision = await readAccountRevision(redis, phone);
    const nextRevision = randomUUID();
    const commands: string[][] = [];
    return {
        /** Révision lue au début de l'écriture : celle que l'appareil avait peut-être déjà vue. */
        baseRevision: revision,
        set(key: string, value: unknown) { commands.push(['SET', key, JSON.stringify(value)]); },
        del(key: string) { commands.push(['DEL', key]); },
        hset(key: string, fields: Record<string, unknown>) {
            for (const [field, value] of Object.entries(fields)) commands.push(['HSET', key, field, JSON.stringify(value)]);
        },
        hdel(key: string, field: string) { commands.push(['HDEL', key, field]); },
        /** Applique les écritures et rend la nouvelle révision du compte. */
        async exec(): Promise<string> {
            if (isFirestoreStore(redis)) {
                await redis.atomic(async view => {
                    if ((await view.get<string>(revisionKey) ?? '') !== revision) throw new HttpError(409, 'Données modifiées pendant la sauvegarde. Rechargez puis réessayez.', 'WRITE_CONFLICT');
                    if (!await view.get(KEYS.user(phone))) throw new HttpError(404, 'Compte supprimé.');
                    for (const [command, key, field, value] of commands) {
                        if (command === 'SET') await view.set(key, JSON.parse(field));
                        else if (command === 'DEL') await view.del(key);
                        else if (command === 'HSET') await view.hset(key, { [field]: JSON.parse(value) });
                        else if (command === 'HDEL') await view.hdel(key, field);
                    }
                    await view.set(revisionKey, nextRevision);
                });
                return nextRevision;
            }
            const result = await redis.eval<unknown[], number>(`
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
if redis.call('EXISTS', KEYS[2]) == 0 then return -1 end
local commands = cjson.decode(ARGV[3])
-- Validate types before any write: Redis Lua does not roll back runtime errors.
for _, command in ipairs(commands) do
  local kind = redis.call('TYPE', command[2]).ok
  if (command[1] == 'HSET' or command[1] == 'HDEL') and kind ~= 'none' and kind ~= 'hash' then
    return redis.error_reply('Invalid hash type')
  end
end
for _, command in ipairs(commands) do redis.call(unpack(command)) end
redis.call('SET', KEYS[1], ARGV[2])
return 1`, [revisionKey, KEYS.user(phone)], [revision, nextRevision, JSON.stringify(commands)]);
            if (result === -1) throw new HttpError(404, 'Compte supprimé.');
            if (result !== 1) throw new HttpError(409, 'Données modifiées pendant la sauvegarde. Rechargez puis réessayez.', 'WRITE_CONFLICT');
            return nextRevision;
        },
    };
};

const REPLAY_DELAYS_MS = [60, 200];

/**
 * Deux écritures du même compte qui se croisent (fin d'accueil et synchronisation, message lu et
 * synchronisation, direction et professeur) : la seconde est rejouée sur l'état à jour, au lieu de
 * renvoyer un conflit à l'écran. `run` relit donc tout et n'agit qu'après `exec()` : un refus
 * n'a rien écrit. Les contrôles de version propres à l'action sont refaits à chaque passage.
 */
export const replayOnConflict = async <T>(run: () => Promise<T>): Promise<T> => {
    for (const delay of REPLAY_DELAYS_MS) {
        try { return await run(); }
        catch (error) {
            if (!(error instanceof HttpError) || error.code !== 'WRITE_CONFLICT') throw error;
            await new Promise(resolve => setTimeout(resolve, delay + Math.random() * delay));
        }
    }
    return run();
};

/** Bundled documents have a nonzero initial version even before the first SET. */
export const saveVersionedDocument = async (
    redis: RedisClient, key: string, expectedVersion: number,
    value: { version: number }, initialVersion: number = 0,
): Promise<void> => {
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || value.version !== expectedVersion + 1) {
        throw new HttpError(400, 'Version invalide.');
    }
    if (isFirestoreStore(redis)) {
        return redis.atomic(async view => {
            const current = await view.get<{ version: number }>(key);
            if ((current?.version ?? initialVersion) !== expectedVersion) throw new HttpError(409, 'Ce document a été modifié par une autre session. Rechargez avant de publier.');
            await view.set(key, value);
        });
    }
    const result = await redis.eval<unknown[], number>(`
local raw = redis.call('GET', KEYS[1])
local version = tonumber(ARGV[3])
if raw then version = cjson.decode(raw).version end
if version ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`, [key], [expectedVersion, JSON.stringify(value), initialVersion]);
    if (result !== 1) throw new HttpError(409, 'Ce document a été modifié par une autre session. Rechargez avant de publier.');
};
