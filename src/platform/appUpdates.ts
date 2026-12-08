export function startAppUpdateChecks(): () => void {
  // No-op in local/preview runtime; prevents unnecessary version polling loops.
  return () => {};
}
