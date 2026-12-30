import { LifeSession } from './life.ts';

type Schedule = () => Promise<void>;
const budgetMs = 4;
const maxBatch = 64;

function yieldTask() {
  const scheduler = (globalThis as { scheduler?: { yield?: Schedule } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise<void>(resolve => setTimeout(resolve, 0));
}

export class LifeReplay {
  #pending: (() => void) | undefined;
  #waiting = false;
  #key: string | undefined;
  #session: LifeSession | undefined;

  cancel() { this.#pending = undefined; }

  #resume = () => {
    this.#waiting = false;
    const pending = this.#pending;
    this.#pending = undefined;
    pending?.();
  };

  #continue(batch: () => void, yieldNow: Schedule) {
    // Replace the continuation without queueing another task for obsolete work.
    this.#pending = batch;
    if (!this.#waiting) {
      this.#waiting = true;
      void yieldNow().then(this.#resume);
    }
  }

  clear() {
    this.cancel();
    this.#session = undefined;
    this.#key = undefined;
  }

  request(key: string, initial: () => Uint8Array, target: number, publish: (board: Uint8Array) => void,
    yieldNow = yieldTask, now = () => performance.now()): void {
    this.cancel();
    if (!this.#session || this.#key !== key) {
      this.#session = new LifeSession(initial());
      this.#key = key;
    }
    const session = this.#session;
    session.prepare(target);
    const batch = () => {
      const deadline = now() + budgetMs;
      for (let count = 0; session.generation < target && count < maxBatch; count++) {
        session.advance();
        if (now() >= deadline) break;
      }
      if (session.generation === target) publish(session.snapshot());
      else this.#continue(batch, yieldNow);
    };
    batch();
  }
}
