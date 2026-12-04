import { useSyncExternalStore } from 'react';
import { isNetworkOnline, subscribeNetworkStatus } from '../platform/networkStatus';

/** État réseau réactif (navigateur et WebView native). */
export const useNetworkOnline = (): boolean =>
  useSyncExternalStore(subscribeNetworkStatus, isNetworkOnline, () => true);
