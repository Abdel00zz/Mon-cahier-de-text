export function latestClassOpening(current?: string, candidate?: string): string {
  const now = candidate ?? new Date().toISOString();
  if (!current) return now;
  const currentMs = Date.parse(current);
  const candidateMs = Date.parse(now);
  if (!Number.isFinite(currentMs)) return now;
  if (!Number.isFinite(candidateMs)) return current;
  return candidateMs >= currentMs ? now : current;
}
