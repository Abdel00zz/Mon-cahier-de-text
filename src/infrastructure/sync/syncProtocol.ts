/**
 * Shared protocol constants for cloud synchronization.
 */
export const PUSH_BATCH_BUDGET_BYTES = 700 * 1024;
export const MAX_SYNC_BODY_BYTES = 950 * 1024;
export const MAX_SYNC_EXPANDED_BYTES = 10 * 1024 * 1024;
export const SYNC_ENCODING = 'gzip';
export const SYNC_REQUEST_TIMEOUT_MS = 30_000;
