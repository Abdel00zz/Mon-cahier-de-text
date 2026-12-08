export interface TextSnapshot {
  value: string;
  start: number;
  end: number;
}

export class TextHistory {
  private stack: TextSnapshot[];
  private cursor: number;
  private maxEntries: number;

  constructor(initialValue: string, maxEntries = 100) {
    this.maxEntries = maxEntries;
    this.stack = [{ value: initialValue, start: initialValue.length, end: initialValue.length }];
    this.cursor = 0;
  }

  record(snapshot: TextSnapshot): void {
    const current = this.stack[this.cursor];
    if (current && current.value === snapshot.value) return;
    this.stack = this.stack.slice(0, this.cursor + 1);
    this.stack.push({ ...snapshot });
    if (this.stack.length > this.maxEntries) {
      this.stack.shift();
    }
    this.cursor = this.stack.length - 1;
  }

  undo(): TextSnapshot | null {
    if (this.cursor <= 0) return null;
    this.cursor -= 1;
    return { ...this.stack[this.cursor] };
  }

  redo(): TextSnapshot | null {
    if (this.cursor >= this.stack.length - 1) return null;
    this.cursor += 1;
    return { ...this.stack[this.cursor] };
  }

  reset(value: string): void {
    this.stack = [{ value, start: value.length, end: value.length }];
    this.cursor = 0;
  }
}
