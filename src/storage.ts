import { defaults, validate } from './patterns.ts';
import type { Design } from './patterns.ts';

export const STORAGE_KEY = 'knit-happens-design-v1';
type Access = { read: () => string | null; write: (raw: string) => void };
type Status = 'local' | 'shared' | 'imported' | 'protected' | 'conflict' | 'unavailable' | 'failed' | 'replacement-failed';
type DraftRead = { raw: string | null; design?: Design };

export class DraftStore {
  #access: Access;
  #expected: string | null | undefined;
  #pending: string | undefined;
  #confirmation: string | undefined;
  #status: Status = 'local';

  constructor(access: Access) { this.#access = access; }

  get status() { return this.#status; }
  get confirming() { return this.#confirmation !== undefined; }
  get dirty() { return this.#pending !== undefined; }

  #read(): DraftRead {
    const raw = this.#access.read();
    if (raw !== null) {
      try { return { raw, design: validate(JSON.parse(raw)) }; }
      catch { /* Preserve unreadable or unsupported bytes until explicit replacement. */ }
    }
    return { raw };
  }

  load() {
    try {
      const record = this.#read();
      this.#expected = record.raw;
      this.#status = record.raw !== null && !record.design ? 'protected' : 'local';
      return record.design ?? defaults();
    } catch {
      this.#status = 'unavailable';
      return defaults();
    }
  }

  openLocal() {
    try {
      const record = this.#read();
      if (!record.design) return undefined;
      this.#expected = record.raw;
      this.#status = 'local';
      this.#pending = this.#confirmation = undefined;
      return record.design;
    } catch { return undefined; }
  }

  openPreview(source: 'shared' | 'imported') {
    this.#status = source;
    this.#pending = this.#confirmation = undefined;
  }

  protect() { this.#status = 'protected'; }

  stage(design: Design) {
    this.#pending = JSON.stringify(design);
    this.#confirmation = undefined;
  }

  observeStorage() {
    this.#confirmation = undefined;
    if (this.#status === 'shared' || this.#status === 'imported') return;
    try {
      if (this.#access.read() !== this.#expected) this.#status = 'conflict';
    } catch { this.#status = 'unavailable'; }
  }

  #write(raw: string, expected: string | null | undefined) {
    try {
      if (this.#access.read() !== expected) {
        this.#status = 'conflict';
        return;
      }
    } catch {
      this.#status = 'unavailable';
      return;
    }
    try {
      this.#access.write(raw);
      this.#expected = raw;
      this.#pending = undefined;
      this.#status = 'local';
    } catch {
      // Only a failed ordinary save can be retried without fresh replacement approval.
      this.#status = this.#status === 'local' || this.#status === 'failed' ? 'failed' : 'replacement-failed';
    }
  }

  flush() {
    if (this.#pending !== undefined && (this.#status === 'local' || this.#status === 'failed')) {
      this.#write(this.#pending, this.#expected);
    }
  }

  saveExplicitly(design: Design) {
    if (this.#status === 'failed') {
      this.flush();
      return;
    }
    const raw = JSON.stringify(design);
    this.#pending = raw;
    if (this.#confirmation !== undefined) {
      const expected = this.#confirmation;
      this.#confirmation = undefined;
      this.#write(raw, expected);
      return;
    }
    try {
      const expected = this.#access.read();
      if (expected === null || expected === raw) this.#write(raw, expected);
      else this.#confirmation = expected;
    } catch { this.#status = 'unavailable'; }
  }

  cancelReplacement() { this.#confirmation = undefined; }
}
