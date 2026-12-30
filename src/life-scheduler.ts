import { LifeSession } from './life.ts';

type Schedule = () => Promise<void>;
const budgetMs = 4;
const maxBatch = 64;

function yieldTask() {
  const scheduler = (globalThis as { scheduler?: { yield?: Schedule } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise<void>(resolve => setTimeout(resolve, 0));
}

export class LifeReplay {
  #revision = 0;
  #key: string | undefined;
  #session: LifeSession | undefined;

  cancel() { this.#revision++; }

  clear() {
    this.cancel();
    this.#session = undefined;
    this.#key = undefined;
  }

  request(key: string, initial: () => Uint8Array, target: number, publish: (board: Uint8Array) => void,
    yieldNow = yieldTask, now = () => performance.now()): void {
    const revision = ++this.#revision;
    if (!this.#session || this.#key !== key) {
      this.#session = new LifeSession(initial());
      this.#key = key;
    }
    const session = this.#session;
    session.prepare(target);
    const batch = () => {
      if (revision !== this.#revision) return;
      const deadline = now() + budgetMs;
      for (let count = 0; session.generation < target && count < maxBatch; count++) {
        session.advance();
        if (now() >= deadline) break;
      }
      if (session.generation === target) publish(session.snapshot());
      else void yieldNow().then(batch);
    };
    batch();
  }
}
