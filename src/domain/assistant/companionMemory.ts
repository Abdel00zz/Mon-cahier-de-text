/**
 * Mémoire du compagnon : ce que l'enseignant a déjà vu ou reporté.
 *
 * Sans elle, chaque rechargement remettait le même message au premier plan.
 * Les clés sont celles du cerveau (`skipKey`) : `task:<id>`, `offer:<classe>`,
 * `calendar:…`, `reply:<id>`, `install-app`, `enable-notifications`, `share`.
 *
 * - « Plus tard » reporte un message pour une durée adaptée à sa nature :
 *   un problème réel revient le lendemain, une proposition facultative bien plus tard.
 * - Un message facultatif vu sur trois journées distinctes sans suite se retire
 *   de lui-même : le robot ne radote pas.
 * - Les problèmes réels ne se retirent jamais seuls ; ils disparaissent une fois corrigés.
 */
interface CompanionMemoryEntry {
  /** Masqué jusqu'à cet instant (ms). */
  until?: number;
  /** Journées distinctes où le message a été affiché. */
  days?: number;
  lastDay?: string;
}
export type CompanionMemory = Readonly<Record<string, CompanionMemoryEntry>>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Toutes les propositions de contenu, quelle que soit la classe. */
export const ALL_OFFERS_KEY = 'offer:*';
const OPTIONAL_VIEW_LIMIT = 3;
/** Recommander l'app à un collègue. */
export const SHARE_KEY = 'share';

function isOptional(key: string): boolean {
  return key.startsWith('offer:') || key.startsWith('calendar:') || key === 'install-app' || key === 'enable-notifications' || key === SHARE_KEY;
}

/** Durée d'un report « Plus tard », selon la nature du message. */
function postponeDuration(key: string): number {
  if (key.startsWith('task:')) return 20 * HOUR;
  if (key.startsWith('calendar:')) return 3 * DAY;
  if (key.startsWith('offer:')) return 30 * DAY;
  if (key === 'install-app' || key === 'enable-notifications') return 21 * DAY;
  if (key.startsWith('reply:')) return 7 * DAY;
  if (key === SHARE_KEY) return 60 * DAY;
  return DAY;
}

export function postponeMessage(memory: CompanionMemory, key: string, now: number): CompanionMemory {
  const until = now + postponeDuration(key);
  const next: Record<string, CompanionMemoryEntry> = { ...memory, [key]: { ...memory[key], until } };
  // Refuser une proposition de contenu, c'est les refuser toutes pour un temps.
  if (key.startsWith('offer:')) next[ALL_OFFERS_KEY] = { until };
  return next;
}

/** Le message a été suivi d'effet (lien envoyé) : il ne revient pas avant six mois. */
export function completeMessage(memory: CompanionMemory, key: string, now: number): CompanionMemory {
  return { ...memory, [key]: { until: now + (key === SHARE_KEY ? 180 * DAY : postponeDuration(key)) } };
}

/** Une ouverture du panneau sur ce message ; une seule comptée par journée. */
export function recordMessageView(memory: CompanionMemory, key: string, day: string, now: number): CompanionMemory {
  const entry = memory[key] ?? {};
  if (entry.lastDay === day) return memory;
  const days = (entry.days ?? 0) + 1;
  const retire = isOptional(key) && days >= OPTIONAL_VIEW_LIMIT;
  const updated: CompanionMemoryEntry = retire ? { until: now + postponeDuration(key) } : { ...entry, days, lastDay: day };
  const next: Record<string, CompanionMemoryEntry> = { ...memory, [key]: updated };
  if (retire && key.startsWith('offer:')) next[ALL_OFFERS_KEY] = { until: updated.until };
  return next;
}

/** Clés actuellement reportées, réparties selon ce que le cerveau sait filtrer. */
export function postponedKeys(memory: CompanionMemory, now: number) {
  const taskIds = new Set<string>();
  const classIds = new Set<string>();
  const messageKeys = new Set<string>();
  let offersPaused = false;
  // Dernière journée où une offre de contenu a été lue : le robot n'enchaîne pas deux sollicitations.
  let lastOfferDay: string | undefined;
  for (const [key, entry] of Object.entries(memory)) {
    if (key.startsWith('offer:') && entry.lastDay && (!lastOfferDay || entry.lastDay > lastOfferDay)) lastOfferDay = entry.lastDay;
    if (!entry.until || entry.until <= now) continue;
    if (key === ALL_OFFERS_KEY) offersPaused = true;
    else if (key.startsWith('task:')) taskIds.add(key.slice(5));
    else if (key.startsWith('offer:')) classIds.add(key.slice(6));
    else messageKeys.add(key);
  }
  return { taskIds, classIds, messageKeys, offersPaused, lastOfferDay };
}

/** Oublie les reports échus et les vues anciennes : la mémoire reste petite. */
export function pruneMemory(memory: CompanionMemory, now: number): CompanionMemory {
  const next: Record<string, CompanionMemoryEntry> = {};
  for (const [key, entry] of Object.entries(memory)) {
    const active = entry.until !== undefined && entry.until > now;
    const recentView = entry.lastDay !== undefined && now - Date.parse(`${entry.lastDay}T12:00:00Z`) < 30 * DAY;
    if (active || recentView) next[key] = active ? entry : { days: entry.days, lastDay: entry.lastDay };
  }
  return next;
}

export function parseMemory(raw: string | null): CompanionMemory {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const next: Record<string, CompanionMemoryEntry> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object' || key.length > 200) continue;
      const { until, days, lastDay } = entry as Record<string, unknown>;
      next[key] = {
        ...(typeof until === 'number' && Number.isFinite(until) ? { until } : {}),
        ...(typeof days === 'number' && days > 0 ? { days: Math.floor(days) } : {}),
        ...(typeof lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastDay) ? { lastDay } : {}),
      };
    }
    return next;
  } catch {
    return {};
  }
}
