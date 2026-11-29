/** Where a value is remembered between visits (the loadout, the career, the settings). */
export interface JsonStore<T> {
  /** The saved value as stored (unvalidated), or null. */
  load(): unknown;
  save(value: T): void;
}

/** Browser storage as JSON under one key; fails quietly when storage is unavailable (private mode, blocked). */
export class JsonLocalStore<T> implements JsonStore<T> {
  constructor(private readonly key: string) {}

  load(): unknown {
    try {
      const raw = localStorage.getItem(this.key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  save(value: T): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(value));
    } catch {
      /* storage unavailable */
    }
  }
}
