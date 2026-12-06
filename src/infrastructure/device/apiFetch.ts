export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment');
  }
  const mergedInit: RequestInit = {
    credentials: init?.credentials ?? 'same-origin',
    ...init,
  };
  return fetch(input, mergedInit);
}
