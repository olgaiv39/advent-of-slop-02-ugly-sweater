import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpus,platform,release,arch } from 'node:os';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LifeReplay } from '../src/life-scheduler.ts';
import { LifeSession } from '../src/life.ts';
import { lifeStart, shareCode } from '../src/patterns.ts';
import { evolve, boardOf, liveSet, coordinates, fixtureBoard } from '../tests/fixtures/life-oracle.mjs';
import { distribution } from './summary.mjs';

const side=48;
const digest=board=>createHash('sha256').update(board).digest('hex');
const task=()=>new Promise(resolve=>setImmediate(resolve));
export function boards(seed) {
  function fixed(coords){return boardOf(coordinates(side,coords),side);}
  return {
    empty:new Uint8Array(side*side),
    stable:fixed([[0,0],[1,0],[0,1],[1,1]]),
    periodic:fixed([[0,2],[1,2],[47,2]]),
    sparse:fixtureBoard(side,seed,.09),
    dense:fixtureBoard(side,seed ^ 0x184ce3,.62),
    authored:lifeStart(1,73),
  };
}
export function reference(initial, last=512) {
  const snapshots=[initial.slice()];
  let live=liveSet(initial);
  for(let i=1;i<=last;i++){
    live=evolve(live,side);
    snapshots.push(boardOf(live,side));
  }
  return snapshots;
}
function makeSession(initial, expected) {
  const replay=new LifeReplay();
  const trace={published:[],slices:[],delays:[],steps:0};
  let start=null;
  const finish=()=>{
    if(start!==null)trace.slices.push(performance.now()-start);
    start=null;
  };
  return {
    trace,
    request(target,done){
      finish();
      replay.request('fixed',()=>initial,target,board=>{
        const elapsed=performance.now();
        finish();
        trace.published.push(target);
        assert.deepEqual(board,expected[target],'independent board at '+target);
        done?.({elapsed,hash:digest(board)});
      },()=>{
        finish();
        const queued=performance.now();
        return task().then(()=>trace.delays.push(performance.now()-queued));
      },()=>{
        const time=performance.now();
        if(start===null)start=time;else trace.steps++;
        return time;
      });
    }
  };
}
async function workflow(name,initial,expected) {
  const session=makeSession(initial,expected);
  const request=target=>new Promise(resolve=>session.request(target,resolve));
  let targets;
  if(name==='warm-forward'){await request(511);targets=[512];}
  else if(name==='checkpoint-rewind'){await request(512);targets=[327];}
  else if(name==='mixed'){await request(410);targets=[96,411,273,512];}
  else if(name==='burst')targets=[512,156,501,220,511];
  else targets=[512];
  const initialTrace={steps:session.trace.steps,slices:session.trace.slices.length,delays:session.trace.delays.length,
    commits:session.trace.published.length};
  const started=performance.now();
  let end;
  if(name==='burst'){
    for(const obsolete of targets.slice(0,-1))session.request(obsolete);
    end=await request(targets.at(-1));
    await task();
    assert.deepEqual(session.trace.published,[511],'no obsolete burst publication');
  }else{
    for(const target of targets)end=await request(target);
    assert.deepEqual(session.trace.published.slice(initialTrace.commits),targets);
  }
  return {name,targets,latencyMs:end.elapsed-started,hash:end.hash,
    advances:session.trace.steps-initialTrace.steps,published:session.trace.published.slice(initialTrace.commits),
    cancelled:targets.length-(session.trace.published.length-initialTrace.commits),
    slicesMs:session.trace.slices.slice(initialTrace.slices),yieldDelayMs:session.trace.delays.slice(initialTrace.delays)};
}
export async function evaluate(seed,repetitions) {
  const rows=[];
  const storage=[];
  for(const [name,board] of Object.entries(boards(seed))){
    const expected=reference(board);
    for(const workload of ['cold','warm-forward','checkpoint-rewind','mixed','burst']){
      for(let warmup=0;warmup<2;warmup++)await workflow(workload,board,expected);
      for(let index=0;index<repetitions;index++)rows.push({board:name,index,...await workflow(workload,board,expected)});
    }
    const model=new LifeSession(board);
    model.seek(512);
    const before=model.steps;
    assert.deepEqual(model.seek(327),expected[327]);
    assert(model.checkpointCount<=33);
    storage.push({board:name,checkpoints:model.checkpointCount,rewindSteps:model.steps-before,checkpointBytes:model.checkpointCount*side*side,
      currentAndScratchBytes:2*side*side});
  }
  const summary=Object.fromEntries(['cold','warm-forward','checkpoint-rewind','mixed','burst'].map(name=>{
    const groups=rows.filter(row=>row.name===name);
    return [name,{latencyMs:distribution(groups.map(row=>row.latencyMs)),slicesMs:distribution(groups.flatMap(row=>row.slicesMs)),
      yieldDelayMs:distribution(groups.flatMap(row=>row.yieldDelayMs)),advances:distribution(groups.map(row=>row.advances)),
      cancelled:groups.reduce((sum,row)=>sum+row.cancelled,0)}];
  }));
  return {schema:1,seed,repetitions,environment:{node:process.version,v8:process.versions.v8,cpu:cpus()[0]?.model,arch:arch(),os:platform(),release:release()},
    summary,storage,rows};
}
export function links() {
  const saved=JSON.parse(readFileSync(new URL('../tests/fixtures/historical-v1.json',import.meta.url), 'utf8'));
  const high=JSON.parse(saved.configurations.find(row=>row.name==='published high generation').save);
  return Object.fromEntries([4,128,255,327,511,512].map(at=>{
    const design={...high,gen:at};
    return [at,{saved:JSON.stringify(design),hash:'#d='+shareCode(design)}];
  }));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [seed='32002193',reps='24']=process.argv.slice(2);
  if(seed==='--links')process.stdout.write(JSON.stringify(links(),null,2)+'\n');
  else{
    assert(Number.isInteger(+seed)&&+seed>0&&+seed<=0xffffffff&&Number.isInteger(+reps)&&+reps>0&&+reps<=100);
    process.stdout.write(JSON.stringify(await evaluate(+seed,+reps))+'\n');
  }
}
