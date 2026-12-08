export function memoize<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
  keyOf?: (...args: Args) => string,
  maxSize = 256,
): (...args: Args) => Result {
  const cache = new Map<string, Result>();
  return (...args: Args): Result => {
    const key = keyOf ? keyOf(...args) : JSON.stringify(args);
    if (cache.has(key)) return cache.get(key)!;
    const value = fn(...args);
    if (cache.size >= maxSize) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, value);
    return value;
  };
}
