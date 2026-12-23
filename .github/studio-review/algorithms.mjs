import assert from 'node:assert/strict';
import { defaults, elementary, generate, preset, readCode, shareCode, stepLife, validate } from '../../src/patterns.ts';

const row = elementary(30, 0, 0, 7, 3);
assert.deepEqual(Array.from({ length: 3 }, (_, i) => [...row.slice(i * 7, i * 7 + 7)].join('')), ['0001000', '0011100', '0110010']);
for (const rule of [0, 30, 54, 90, 110, 150, 255]) {
  const size = 17;
  const cells = elementary(rule, 1, 21, size, 56);
  assert.deepEqual(cells, elementary(rule, 1, 21, size, 56));
  for (let y = 1; y < 56; y++) for (let x = 0; x < size; x++) {
    const previous = (y - 1) * size;
    const values = [(x + size - 1) % size, x, (x + 1) % size].map(u => cells[previous + u]);
    const expected = Number(rule.toString(2).padStart(8, '0')[7 - parseInt(values.join(''), 2)]);
    assert.equal(cells[y * size + x], expected);
  }
}
const blinker = new Uint8Array(49);
for (const i of [23,24,25]) blinker[i] = 1;
const vertical = stepLife(blinker, 7);
assert.deepEqual([...vertical.keys()].filter(i => vertical[i]), [17,24,31]);
assert.deepEqual(stepLife(vertical, 7), blinker);
const wrapped = new Uint8Array(25);
for (const i of [5,9,6]) wrapped[i] = 1;
assert.equal(stepLife(wrapped, 5)[0], 1);
assert.deepEqual(stepLife(new Uint8Array(49), 7), new Uint8Array(49));
for (const i of Array.from({length: 9}, (_, i) => i)) {
  const d = preset(i);
  assert.deepEqual(readCode(shareCode(d)), d);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(d))), d);
  assert.deepEqual(generate(d).cells, generate(d).cells);
}
const base = defaults();
for (const mode of [0, 1, 2, 3, 4, 5]) {
  const low = generate({ ...base, mode });
  const high = generate({ ...base, mode, ugly: 100 });
  assert.notDeepEqual(low.cells, high.cells);
  assert(high.score > low.score, 'Ugliness metric for mode ' + mode);
}
for (const fractal of [0, 1, 2, 3]) {
  const d = { ...base, mode: 3, fractal };
  assert.notDeepEqual(generate({ ...d, depth: 2 }).cells, generate({ ...d, depth: 5 }).cells);
}
assert.throws(() => validate({ ...base, rule: 256 }));
assert.throws(() => validate({ ...base, colors: ['alert(1)'] }));
assert.throws(() => readCode('not-valid'));
console.log('Rules 0, 30, 54, 90, 110, 150, 255, Life oscillator/wrap, four fractals, determinism, score and round trips passed.');
