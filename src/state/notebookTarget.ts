/** Ligne à montrer à la prochaine ouverture d'un cahier, avec l'explication qui l'accompagne. */
interface NotebookTarget { classId: string; key: string; note?: string }

const VALID_FOR_MS = 30_000;
let pending: (NotebookTarget & { requestedAt: number }) | null = null;

export function requestNotebookTarget(target: NotebookTarget, now = Date.now()): void {
  pending = { ...target, requestedAt: now };
}

/** Lue une seule fois : rouvrir le cahier plus tard reprend la suite du cours, pas une ancienne erreur. */
export function takeNotebookTarget(classId: string, now = Date.now()): NotebookTarget | null {
  const target = pending;
  pending = null;
  if (!target || target.classId !== classId || now - target.requestedAt > VALID_FOR_MS) return null;
  return { classId, key: target.key, ...(target.note ? { note: target.note } : {}) };
}
