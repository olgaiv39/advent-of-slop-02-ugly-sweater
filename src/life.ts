export const LIFE_SIZE = 48;
export const MAX_GENERATION = 512;
export const CHECKPOINT_INTERVAL = 16;

function lifeKernel(size: number) {
  const lower = Uint16Array.from({ length: size }, (_, i) => (i + size - 1) % size);
  const upper = Uint16Array.from({ length: size }, (_, i) => (i + 1) % size);
  return (cells: Uint8Array, next: Uint8Array) => {
    for (let y = 0; y < size; y++) {
      const north = lower[y]! * size, row = y * size, south = upper[y]! * size;
      for (let x = 0; x < size; x++) {
        const west = lower[x]!, east = upper[x]!;
        const count = cells[north + west]! + cells[north + x]! + cells[north + east]!
          + cells[row + west]! + cells[row + east]!
          + cells[south + west]! + cells[south + x]! + cells[south + east]!;
        const at = row + x;
        next[at] = Number(count === 3 || (count === 2 && cells[at] === 1));
      }
    }
  };
}

export function stepLife(cells: Uint8Array, size: number) {
  const result = new Uint8Array(cells.length);
  lifeKernel(size)(cells, result);
  return result;
}

const step = lifeKernel(LIFE_SIZE);

export class LifeSession {
  #current: Uint8Array<ArrayBuffer>;
  #scratch = new Uint8Array(LIFE_SIZE ** 2);
  #generation = 0;
  #steps = 0;
  // The supported range has exactly 33 checkpoint slots, including generation zero.
  #checkpoints: (Uint8Array | undefined)[] = new Array(MAX_GENERATION / CHECKPOINT_INTERVAL + 1);

  constructor(initial: Uint8Array) {
    if (initial.length !== LIFE_SIZE ** 2) throw new RangeError('Invalid Life board size.');
    this.#current = initial.slice();
    this.#checkpoints[0] = initial.slice();
  }

  get generation() { return this.#generation; }
  get steps() { return this.#steps; }
  get checkpointCount() { return this.#checkpoints.filter(Boolean).length; }

  prepare(target: number) {
    if (!Number.isInteger(target) || target < 0 || target > MAX_GENERATION) {
      throw new RangeError('Invalid Life generation.');
    }
    for (let i = Math.floor(target / CHECKPOINT_INTERVAL); i >= 0; i--) {
      const checkpointGeneration = i * CHECKPOINT_INTERVAL;
      if (this.#generation <= target && checkpointGeneration <= this.#generation) break;
      const checkpoint = this.#checkpoints[i];
      if (checkpoint) {
        this.#current.set(checkpoint);
        this.#generation = checkpointGeneration;
        break;
      }
    }
  }

  advance() {
    if (this.#generation === MAX_GENERATION) return;
    step(this.#current, this.#scratch);
    const previous = this.#current;
    this.#current = this.#scratch;
    this.#scratch = previous;
    this.#steps++;
    this.#generation++;
    if (this.#generation % CHECKPOINT_INTERVAL === 0) {
      this.#checkpoints[this.#generation / CHECKPOINT_INTERVAL] ??= this.#current.slice();
    }
  }

  snapshot() { return this.#current.slice(); }

  seek(target: number) {
    this.prepare(target);
    while (this.#generation < target) this.advance();
    return this.snapshot();
  }
}
