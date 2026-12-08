export class LocalSyncDataError extends Error {
  readonly key?: string;

  constructor(message: string, key?: string) {
    super(message);
    this.name = 'LocalSyncDataError';
    this.key = key;
  }
}
