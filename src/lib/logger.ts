const isDev = (): boolean => {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
  }
};

export const logger = {
  debug: (...args: unknown[]): void => {
    if (isDev()) console.debug(...args);
  },
  info: (...args: unknown[]): void => {
    if (isDev()) console.info(...args);
  },
  warn: (...args: unknown[]): void => {
    console.warn(...args);
  },
  error: (...args: unknown[]): void => {
    console.error(...args);
  },
};
