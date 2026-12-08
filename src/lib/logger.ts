const isDev = typeof import.meta !== 'undefined' && Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);

export const logger = {
  debug: (...args: unknown[]) => {
    if (isDev) console.debug('[cdt]', ...args);
  },
  info: (...args: unknown[]) => {
    if (isDev) console.info('[cdt]', ...args);
  },
  warn: (...args: unknown[]) => {
    console.warn('[cdt]', ...args);
  },
  error: (...args: unknown[]) => {
    console.error('[cdt]', ...args);
  },
};
