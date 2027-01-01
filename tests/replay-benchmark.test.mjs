import assert from 'node:assert/strict';
import test from 'node:test';
import { LifeReplay } from '../src/life-scheduler.ts';
import { LifeSession } from '../src/life.ts';
import { boards, reference } from '../benchmarks/replay.mjs';
import { distribution } from '../benchmarks/summary.mjs';
import { coordinates } from './fixtures/life-oracle.mjs';

test('benchmark oracle independently reproduces a toroidal period-two oscillator',()=>{
  const board=boards(32002193).periodic;
  const snapshots=reference(board,2);
  assert.deepEqual(snapshots[0],snapshots[2]);
  assert.deepEqual(new Set([...snapshots[1].keys()].filter(i=>snapshots[1][i])),coordinates(48,[[0,1],[0,2],[0,3]]));
  assert.deepEqual(distribution([100,1,3,7]),{n:4,median:5,p90:100,p95:100,p99:null,max:100});
});

test('benchmark controls stale seeks and checks bounded generation restoration',async()=>{
  const initial=boards(32932661).dense;
  const expected=reference(initial,512);
  const replay=new LifeReplay();
  const callbacks=[];
  const published=[];
  const yieldNow=()=>new Promise(resolve=>callbacks.push(resolve));
  replay.request('test',()=>initial,512,()=>published.push('stale'),yieldNow,()=>0);
  replay.request('test',()=>initial,511,board=>published.push(board),yieldNow,()=>0);
  while(callbacks.length){callbacks.shift()();await Promise.resolve();}
  assert.deepEqual(published,[expected[511]]);
  const warm=new LifeSession(initial);
  assert.deepEqual(warm.seek(512),expected[512]);
  const before=warm.steps;
  assert.deepEqual(warm.seek(327),expected[327]);
  assert.equal(warm.steps-before,7);
  assert.throws(()=>warm.seek(513),RangeError);
});
