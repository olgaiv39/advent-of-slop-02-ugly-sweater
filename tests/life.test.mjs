import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKPOINT_INTERVAL, LIFE_SIZE, LifeSession, MAX_GENERATION, stepLife } from '../src/life.ts';
import { LifeReplay } from '../src/life-scheduler.ts';
import { defaults, generate, lifeSource, lifeStart } from '../src/patterns.ts';
import { boardOf, coordinates, evolve, fixtureBoard, liveSet } from './fixtures/life-oracle.mjs';

const side = LIFE_SIZE;
const empty = new Uint8Array(side ** 2);
const points = coordinates.bind(null, side);
const board = live => boardOf(live, side);

test('Conway fixtures include seam crossings, density extremes and directional motion', () => {
  const block = board(points([[-1,-1],[-1,0],[0,-1],[0,0]]));
  const horizontal = board(points([[4,5],[5,5],[6,5]]));
  const vertical = board(points([[5,4],[5,5],[5,6]]));
  assert.deepEqual(stepLife(empty, side), empty);
  assert.deepEqual(stepLife(board(points([[0,0]])), side), empty);
  assert.deepEqual(stepLife(empty.map(() => 1), side), empty);
  assert.deepEqual(stepLife(block, side), block);
  assert.deepEqual(stepLife(horizontal, side), vertical);
  assert.deepEqual(stepLife(vertical, side), horizontal);
  const glider = [[1,0],[2,1],[0,2],[1,2],[2,2]];
  const start = board(points(glider.map(([x,y]) => [x - 2,y - 2])));
  const destination = board(points(glider.map(([x,y]) => [x - 1,y - 1])));
  assert.deepEqual(new LifeSession(start).seek(4), destination);
  for (let mask = 0; mask < 512; mask++) {
    const input = Uint8Array.from({ length: 9 }, (_, i) => (mask >>> i) & 1);
    assert.deepEqual(stepLife(input, 3), boardOf(evolve(liveSet(input), 3), 3), '3×3 torus mask ' + mask);
  }
});

test('published Life initialization and arbitrary archive seeks match independent trajectories', () => {
  for (const [colony, seed] of [[0,2412],[1,73],[2,0],[3,0xace345]]) {
    const initial = lifeStart(colony, seed);
    if (colony < 3) assert.equal(liveSet(initial).size, [60,192,108][colony]);
    const reference = [initial];
    const session = new LifeSession(initial);
    let live = liveSet(initial);
    for (let gen = 1; gen <= MAX_GENERATION; gen++) {
      live = evolve(live, side);
      reference.push(board(live));
      assert.deepEqual(session.seek(gen), reference[gen], 'colony ' + colony + ' generation ' + gen);
    }
    for (const gen of [512,511,17,382,256,255,255,7,512,0,85,2]) {
      assert.deepEqual(session.seek(gen), reference[gen]);
    }
    assert.equal(session.checkpointCount, MAX_GENERATION / CHECKPOINT_INTERVAL + 1);
  }
});

test('source, returned buffers and checkpoints stay isolated within a fixed budget', () => {
  const seed = fixtureBoard(side, 61);
  const original = seed.slice();
  const session = new LifeSession(seed);
  seed.fill(0);
  assert.deepEqual(session.seek(0), original);
  const maximum = session.seek(512);
  const expected = maximum.slice();
  maximum.fill(255);
  const steps = session.steps;
  assert.deepEqual(session.seek(512), expected);
  assert.equal(session.steps, steps);
  const rewind = session.seek(511);
  assert.equal(session.steps - steps, CHECKPOINT_INTERVAL - 1);
  rewind.fill(255);
  assert.deepEqual(session.seek(512), expected);
  assert.equal(session.steps - steps, CHECKPOINT_INTERVAL - 1);
  assert.deepEqual(session.seek(0), original);
  assert.equal(session.checkpointCount, 33);
  for (const gen of [-1, 513, 2.5, Infinity, NaN]) assert.throws(() => session.seek(gen), RangeError);
  assert.notDeepEqual(new LifeSession(seed).seek(0), original);
});

test('only random colonies need the seed in their binary state identity', () => {
  const first = { ...defaults(), mode: 2, life: 0 };
  const altered = { ...first, seed: 145 };
  assert.equal(lifeSource(first), lifeSource(altered));
  assert.notEqual(lifeSource({ ...first, life: 3 }), lifeSource({ ...altered, life: 3 }));
  assert.notEqual(lifeSource(first), lifeSource({ ...first, life: 1 }));
  assert.deepEqual(lifeStart(0, first.seed), lifeStart(0, altered.seed));
});

function simulatedTasks() {
  const queue = [];
  let clock = 0;
  return {
    nextTask: () => new Promise(resolve => queue.push(resolve)),
    now: () => ++clock,
    get pending() { return queue.length; },
    async drain() {
      while (queue.length) {
        queue.shift()();
        await Promise.resolve();
      }
    },
  };
}

test('replay yields, cancels and publishes only a completed newest target', async () => {
  const scheduler = new LifeReplay();
  const tasks = simulatedTasks();
  const published = [];
  const first = fixtureBoard(side, 51);
  const second = fixtureBoard(side, 94);
  const firstRev = scheduler.request('first', () => first, 512, () => published.push('outdated'), tasks.nextTask, tasks.now);
  assert.equal(firstRev, undefined);
  assert.equal(tasks.pending, 1);
  scheduler.cancel();
  scheduler.request('first', () => assert.fail('same source should be retained'), 1,
    result => published.push(result), tasks.nextTask, tasks.now);
  scheduler.request('second', () => second, 384, () => published.push('obsolete after reset'), tasks.nextTask, tasks.now);
  scheduler.clear();
  scheduler.request('second', () => second, 0, result => published.push(result), tasks.nextTask, tasks.now);
  await tasks.drain();
  assert.deepEqual(published, [stepLife(first, side), second]);
  scheduler.request('second', () => assert.fail('same source should be retained'), 512,
    result => published.push(result), tasks.nextTask, tasks.now);
  assert.equal(published.length, 2);
  assert.equal(tasks.pending, 1);
  await tasks.drain();
  assert.deepEqual(published[2], new LifeSession(second).seek(512));
  scheduler.request('first', () => first, 512, result => published.push(result), tasks.nextTask, tasks.now);
  await tasks.drain();
  assert.deepEqual(published[3], new LifeSession(first).seek(512));
  assert.notDeepEqual(published[3],published[2]);
});

test('Life chart maps the requested board without recomputing another generation', () => {
  const design = { ...defaults(), mode: 2, life: 3, seed: 195, gen: 1 };
  const occupancy = evolve(liveSet(lifeStart(design.life, design.seed)), side);
  const chart = generate(design, board(occupancy));
  for (let y = 0; y < 88; y++) for (let x = 0; x < 80; x++) {
    const u = x >> 1, v = y >> 1;
    const accent = occupancy.has(((v + 47) % side) * side + u) || occupancy.has(v * side + (u + 47) % side);
    assert.equal(chart.cells[y * 80 + x], occupancy.has(v * side + u) ? 1 : accent ? 2 : 0);
  }
});

test('superseded sources share one outstanding task and complete only the final request', async () => {
  const replay = new LifeReplay();
  const tasks = simulatedTasks();
  const published = [];
  for (let seed = 1; seed <= 32; seed++) {
    replay.request(String(seed), () => fixtureBoard(side, seed), 512,
      board => published.push({ seed, board }), tasks.nextTask, tasks.now);
  }
  assert.equal(tasks.pending, 1, 'superseded replay tasks must not accumulate');
  assert.equal(published.length, 0);
  await tasks.drain();
  assert.deepEqual(published, [{ seed: 32, board: new LifeSession(fixtureBoard(side, 32)).seek(512) }]);
  replay.clear();
  const replacement = fixtureBoard(side, 33);
  replay.request('32', () => replacement, 0,
    board => published.push({ seed: 33, board }), tasks.nextTask, tasks.now);
  assert.deepEqual(published.at(-1), { seed: 33, board: replacement });
});

test('budget exhaustion one step before target does not publish an intermediate oscillator', async () => {
  const horizontal = board(points([[4,5],[5,5],[6,5]]));
  const vertical = board(points([[5,4],[5,5],[5,6]]));
  assert.deepEqual(stepLife(horizontal, side), vertical);
  const replay = new LifeReplay();
  const tasks = simulatedTasks();
  const published = [];
  let tick = 0;
  replay.request('blinker', () => horizontal, 2, state => published.push(state), tasks.nextTask, () => tick += 4);
  assert.deepEqual(published, []);
  assert.equal(tasks.pending, 1);
  await tasks.drain();
  assert.deepEqual(published, [horizontal]);
});
