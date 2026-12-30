export function latestRequest() {
  let revision = 0;
  return {
    begin: () => ++revision,
    cancel: () => { revision++; },
    isCurrent: (request: number) => request === revision,
  };
}

export class PointerStroke {
  #pointer: number | undefined;
  #before: number[] | undefined;

  start(pointer: number, tile: number[]) {
    if (this.#pointer !== undefined) return false;
    this.#pointer = pointer;
    this.#before = tile.slice();
    return true;
  }

  owns(pointer: number) { return this.#pointer === pointer; }

  finish(pointer: number) {
    if (!this.owns(pointer)) return undefined;
    const before = this.#before;
    this.#pointer = this.#before = undefined;
    return before;
  }
}
