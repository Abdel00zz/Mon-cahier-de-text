type FetchFn = typeof fetch;

export function createStableFetch(nativeFetch: FetchFn) {
  let activeWrapper: FetchFn | null = null;

  const adopt = (candidate: unknown) => {
    if (typeof candidate !== 'function') return;
    if (candidate === stableFetch || candidate === nativeFetch) {
      activeWrapper = null;
      return;
    }
    activeWrapper = candidate as FetchFn;
  };

  const stableFetch: FetchFn = async (input, init) => {
    const wrapper = activeWrapper;
    if (!wrapper) {
      return nativeFetch(input, init);
    }

    try {
      return await wrapper(input, init);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      // If a third-party wrapper throws before or around the request, fall back to native fetch.
      activeWrapper = null;
      return nativeFetch(input, init);
    }
  };

  return {
    fetch: stableFetch,
    adopt,
  };
}
