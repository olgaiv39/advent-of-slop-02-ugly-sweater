const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const {createServer}=require('node:http');
const {cpus,platform,release,arch}=require('node:os');
const {performance}=require('node:perf_hooks');
const path=require('node:path');
const fixtures=require('./browser-fixtures.json');

async function serve(){
  const root=path.resolve(__dirname,'../dist');
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
      assert(file.startsWith(root+path.sep));
      const bytes=await readFile(file);
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(bytes);
    }catch{res.writeHead(404).end();}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  return {url:'http://127.0.0.1:'+server.address().port+'/',close(){server.closeAllConnections();server.close();}};
}

(async()=>{
  const repetitions=Number(process.argv[2]||24);
  assert(Number.isInteger(repetitions)&&repetitions>0&&repetitions<=100);
  const {distribution}=await import('./summary.mjs');
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const local=process.env.PLAY_URL?null:await serve();
  const url=process.env.PLAY_URL||local.url;
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--mute-audio']});
  const rows=[],charts=[];
  try{
    for(let i=-2;i<repetitions;i++){
      const label=i%2===0?'save':'share';
      const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,reducedMotion:'reduce'});
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',err=>errors.push(String(err)));
      const record=()=>page.evaluate(()=>{
        const value=window.lifeBench;
        return {tasks:value.longTasks.slice(),wait:value.yieldDelay.slice(),pending:textContent('#life-pending'),
          heap:performance.memory?.usedJSHeapSize??null};
        function textContent(id){return document.querySelector(id)?.textContent;}
      });
      await page.addInitScript(({saved,kind})=>{
        if(kind==='save')localStorage.setItem('knit-happens-design-v1',saved);
        window.lifeBench={longTasks:[],yieldDelay:[],painted:[]};
        if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
          const observer=new PerformanceObserver(list=>window.lifeBench.longTasks.push(...list.getEntries().map(e=>({at:e.startTime,duration:e.duration}))));
          observer.observe({type:'longtask',buffered:true});
        }
        if(globalThis.scheduler?.yield){
          const original=scheduler.yield.bind(scheduler);
          scheduler.yield=async()=>{
            const at=performance.now();
            await original();
            window.lifeBench.yieldDelay.push(performance.now()-at);
          };
        }
        const observer=new MutationObserver(()=>{
          const label=document.querySelector('#generation')?.textContent;
          if(label&&label!==window.lifeBench.painted.at(-1)?.label)window.lifeBench.painted.push({label,at:performance.now()});
        });
        observer.observe(document,{subtree:true,characterData:true,childList:true});
      },{saved:fixtures[512].saved,kind:label});
      const wait=target=>page.waitForFunction(t=>document.querySelector('#generation')?.textContent==='Generation '+t &&
        document.querySelector('#life-pending')?.hidden,target);
      const add=async(name,started,target)=>{
        const stats=await record();
        if(i>=0)rows.push({name,iteration:i,latencyMs:performance.now()-started,target, ...stats});
        await page.evaluate(()=>{window.lifeBench.longTasks=[];window.lifeBench.yieldDelay=[];});
      };
      const navigation=performance.now();
      await page.goto(url+(label==='share'?fixtures[512].hash:''));
      await wait(512);
      await add('restore-'+label,navigation,512);
      const seek=async(target,name)=>{
        const at=performance.now();
        await page.evaluate(hash=>{location.hash=hash;},fixtures[target].hash);
        await wait(target);
        await add(name,at,target);
      };
      const chart=async()=>{
        await page.locator('#tab-finish').click();
        const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export=chart]').click()]);
        const bytes=await readFile(await download.path());
        assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
        return createHash('sha256').update(bytes).digest('hex');
      };
      const coldHash=i===0||i===1?await chart():null;
      await page.locator('#tab-pattern').click();
      await seek(327,'backward');
      await seek(511,'forward');
      const step=performance.now();
      await page.locator('#life-step').click();
      await wait(512);
      await add('one-step',step,512);
      await seek(4,'backward');
      const burst=performance.now();
      await page.evaluate(async hashes=>{
        for(const hash of hashes){
          location.hash=hash;
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      },[255,511,128,512].map(at=>fixtures[at].hash));
      await wait(512);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await wait(512);
      await add('burst',burst,512);
      if(coldHash){
        const after=await chart();
        assert.equal(after,coldHash,'published chart after restored and competing generation requests');
        charts.push({label,coldHash,after});
      }
      assert.deepEqual(errors,[]);
      await ctx.close();
    }
  }finally{await browser.close();local?.close();}
  const summary=Object.fromEntries([...new Set(rows.map(r=>r.name))].map(name=>{
    const group=rows.filter(row=>row.name===name);
    return [name,{latencyMs:distribution(group.map(row=>row.latencyMs)),longTasks:group.reduce((sum,row)=>sum+row.tasks.length,0),
      yieldDelayMs:distribution(group.flatMap(row=>row.wait))}];
  }));
  console.log(JSON.stringify({schema:1,repetitions,environment:{chrome:browser.version(),node:process.version,pidHost:platform(),
    release:release(),arch:arch(),cpu:cpus()[0]?.model,viewport:[1440,900]},summary,charts,rows}));
})().catch(err=>{console.error(err);process.exitCode=1;});
