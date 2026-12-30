// Scatter one vote from each live cell to every wrapped neighbour.
// The application gathers neighbours at each destination. This implementation
// uses distinct coordinate offsets and set membership for independent comparison.
export function evolve(live, side) {
  const votes = new Map();
  for (const cell of live) {
    const row = Math.floor(cell / side), column = cell % side;
    const north = (row + side - 1) % side, south = (row + 1) % side;
    const west = (column + side - 1) % side, east = (column + 1) % side;
    for (const index of [north * side + west, north * side + column, north * side + east,
      row * side + west, row * side + east, south * side + west, south * side + column, south * side + east]) {
      votes.set(index, (votes.get(index) ?? 0) + 1);
    }
  }
  return new Set([...votes].filter(([cell, count]) => count === 3 || (count === 2 && live.has(cell))).map(([cell]) => cell));
}

export const liveSet = board => new Set([...board.keys()].filter(i => board[i] === 1));
export const boardOf = (live, side) => Uint8Array.from({length: side ** 2}, (_, i) => Number(live.has(i)));
export const coordinates = (side, points) => new Set(points.map(([x, y]) =>
  ((y + side) % side) * side + (x + side) % side));

export function fixtureBoard(side, seed, density = .31) {
  return Uint8Array.from({length: side ** 2}, () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return Number((seed >>> 0) / 4294967296 < density);
  });
}
