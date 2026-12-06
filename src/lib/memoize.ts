const DEFAULT_CACHE_LIMIT = 512;

export function memoize<A, R>(fn: (arg: A) => R, maxEntries = DEFAULT_CACHE_LIMIT): (arg: A) => R {
  const cache = new Map<A, R>();
  return (arg: A): R => {
    if (cache.has(arg)) {
      return cache.get(arg) as R;
    }
    const result = fn(arg);
    if (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(arg, result);
    return result;
  };
}
