export function latestClassOpening(current?: string, candidate?: string): string {
  const currentMs = current ? Date.parse(current) : Number.NaN;
  const candidateMs = candidate ? Date.parse(candidate) : Number.NaN;
  if (Number.isFinite(currentMs) && Number.isFinite(candidateMs)) {
    return currentMs >= candidateMs ? current! : candidate!;
  }
  if (Number.isFinite(candidateMs)) return candidate!;
  if (Number.isFinite(currentMs)) return current!;
  return candidate ?? current ?? new Date().toISOString();
}
