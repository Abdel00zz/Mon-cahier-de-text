export function reportAppError(error: unknown, info?: unknown): void {
  console.error('[AppError]', error, info ?? '');
}
