export function createStableFetch(nativeFetch: typeof fetch) {
  let wrapper: typeof fetch | null = null;

  const stableFetch: typeof fetch = async (input, init) => {
    if (wrapper) {
      try {
        return await wrapper(input, init);
      } catch {
        wrapper = null;
      }
    }
    return nativeFetch(input, init);
  };

  return {
    fetch: stableFetch,
    adopt(candidate: unknown) {
      if (typeof candidate === 'function' && candidate !== stableFetch && candidate !== nativeFetch) {
        wrapper = candidate as typeof fetch;
      }
    },
  };
}
