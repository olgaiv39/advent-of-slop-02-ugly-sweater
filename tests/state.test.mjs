import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defaults, generate, readCode, shareCode, validate } from '../src/patterns.ts';
import { DraftStore } from '../src/storage.ts';
import { latestRequest, PointerStroke } from '../src/interactions.ts';

const design = seed => ({ ...defaults(), seed });
const encoded = seed => JSON.stringify(design(seed));
function fixture(raw = null) {
  const state = { raw, readFails: false, writeFails: false, writes: 0 };
  const store = new DraftStore({
    read: () => { if (state.readFails) throw Error('Read failed'); return state.raw; },
    write: data => {
      if (state.writeFails) throw Error('Write failed');
      state.raw = data;
      state.writes++;
    },
  });
  return { state, store };
}

test('all four historical V1 saves and links reproduce their original chart hashes', () => {
  const historical = JSON.parse(readFileSync(new URL('./fixtures/historical-v1.json', import.meta.url), 'utf8'));
  assert.equal(historical.configurations.length, 4);
  for (const item of historical.configurations) {
    const local = validate(JSON.parse(item.save));
    assert.deepEqual(readCode(item.share), local);
    assert.equal(shareCode(local), item.share);
    assert.equal(createHash('sha256').update(generate(local).cells).digest('hex'), item.chart_sha256);
  }
  assert.throws(() => readCode('truncated'), Error);
  assert.throws(() => validate({ ...design(1), gen: 513 }), Error);
});

test('local editing needs no confirmation; passive opens never write', () => {
  const { store, state } = fixture(encoded(101));
  assert.equal(store.load().seed, 101);
  store.flush();
  assert.equal(state.writes, 0);
  store.stage(design(203));
  store.flush();
  assert.equal(state.raw, encoded(203));
  assert.equal(store.dirty, false);
});

test('shared and imported designs need explicit adoption and a second replacement action', () => {
  for (const source of ['shared','imported']) {
    const { state, store } = fixture(encoded(101));
    store.load();
    store.openPreview(source);
    store.flush();
    assert.equal(state.raw, encoded(101));
    store.stage(design(202));
    store.flush();
    assert.equal(state.raw, encoded(101));
    store.saveExplicitly(design(202));
    assert.equal(store.confirming, true);
    assert.equal(state.raw, encoded(101));
    store.cancelReplacement();
    assert.equal(store.openLocal().seed, 101);
    store.openPreview(source);
    store.saveExplicitly(design(202));
    assert.equal(state.raw, encoded(101));
    store.saveExplicitly(design(202));
    assert.equal(state.raw, encoded(202));
    assert.equal(state.writes, 1);
  }
});

test('failed reads and unsupported or malformed records never authorize an automatic save', () => {
  const unavailable = fixture(encoded(101));
  unavailable.state.readFails = true;
  unavailable.store.load();
  unavailable.state.readFails = false;
  unavailable.store.stage(design(202));
  unavailable.store.flush();
  assert.equal(unavailable.state.raw, encoded(101));
  assert.equal(unavailable.store.status, 'unavailable');
  unavailable.store.saveExplicitly(design(202));
  assert.equal(unavailable.store.confirming, true);
  assert.equal(unavailable.state.raw, encoded(101));
  for (const raw of ['{', JSON.stringify({ ...design(101), version: 5 })]) {
    const { state, store } = fixture(raw);
    store.load();
    assert.equal(store.status, 'protected');
    store.stage(design(202));
    store.flush();
    assert.equal(state.raw, raw);
  }
});

test('failed writes keep the latest unsaved design for a guarded retry', () => {
  const { state, store } = fixture(encoded(101));
  store.load();
  state.writeFails = true;
  store.stage(design(202)); store.flush();
  store.stage(design(303)); store.flush();
  assert.equal(store.status, 'failed');
  assert.equal(store.dirty, true);
  assert.equal(state.raw, encoded(101));
  state.writeFails = false;
  store.saveExplicitly(design(303));
  assert.equal(state.raw, encoded(303));
  assert.equal(store.status, 'local');
});

test('stale edits and confirmed replacements revalidate external update and deletion', () => {
  for (const newer of [encoded(303), null]) {
    for (const notify of [false,true]) {
      const { state, store } = fixture(encoded(101));
      store.load();
      store.stage(design(202));
      state.raw = newer;
      if (notify) store.observeStorage();
      store.flush();
      assert.equal(state.raw, newer);
      assert.equal(store.status, 'conflict');
    }
    const { state, store } = fixture(encoded(101));
    store.load();
    store.openPreview('shared');
    store.saveExplicitly(design(202));
    state.raw = newer;
    store.saveExplicitly(design(202));
    assert.equal(state.raw, newer);
    assert.equal(store.status, 'conflict');
  }
});

test('request revisions discard older imports and unrelated edits invalidate the latest read', async () => {
  const requests = latestRequest();
  const seen = [];
  async function importFile(read) {
    const id = requests.begin();
    const result = await read;
    if (requests.isCurrent(id)) seen.push(result);
  }
  let finish;
  const old = importFile(new Promise(resolve => { finish = resolve; }));
  await importFile(Promise.resolve('new'));
  finish('old');
  await old;
  const beforeEdit = importFile(Promise.resolve('before edit'));
  requests.cancel();
  await beforeEdit;
  assert.deepEqual(seen, ['new']);
});

test('only the captured pointer can finish a stroke, once', () => {
  const stroke = new PointerStroke();
  const tile = [0,1,2];
  assert(stroke.start(17, tile));
  tile[0] = 4;
  assert(!stroke.start(18, tile));
  assert.equal(stroke.finish(18), undefined);
  assert.equal(stroke.owns(17), true);
  assert.deepEqual(stroke.finish(17), [0,1,2]);
  assert.equal(stroke.finish(17), undefined);
  assert(stroke.start(18, tile));
  assert.deepEqual(stroke.finish(18), [4,1,2]);
});
