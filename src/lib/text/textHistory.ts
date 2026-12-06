export interface TextSnapshot {
  value: string;
  start: number;
  end: number;
}

export class TextHistory {
  private entries: TextSnapshot[];
  private cursor: number;
  private readonly maxEntries: number;

  constructor(initialValue = '', maxEntries = 100) {
    this.maxEntries = Math.max(10, maxEntries);
    this.entries = [{ value: initialValue, start: initialValue.length, end: initialValue.length }];
    this.cursor = 0;
  }

  record(snapshot: TextSnapshot): void {
    const current = this.entries[this.cursor];
    if (current && current.value === snapshot.value) {
      this.entries[this.cursor] = { ...snapshot };
      return;
    }
    this.entries = this.entries.slice(0, this.cursor + 1);
    this.entries.push({ ...snapshot });
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    this.cursor = this.entries.length - 1;
  }

  undo(): TextSnapshot | null {
    if (this.cursor <= 0) return null;
    this.cursor -= 1;
    return { ...this.entries[this.cursor] };
  }

  redo(): TextSnapshot | null {
    if (this.cursor >= this.entries.length - 1) return null;
    this.cursor += 1;
    return { ...this.entries[this.cursor] };
  }

  reset(nextValue: string): void {
    this.entries = [{ value: nextValue, start: nextValue.length, end: nextValue.length }];
    this.cursor = 0;
  }
}
