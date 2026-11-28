import fs from 'node:fs';import path from 'node:path';import {chromium} from '../node_modules/playwright-core/index.mjs';
const argv=process.argv.slice(2),value=k=>argv.find(a=>a.startsWith(k+'='))?.slice(k.length+1);
const connection=JSON.parse(fs.readFileSync(value('--connection'),'utf8')),seconds=Number(value('--seconds')||300),output=path.resolve(value('--output')||'docs/verification/stress-report.json');
async function api(route,method='GET',body){const r=await fetch(`http://127.0.0.1:${connection.port}${route}`,{method,headers:{Authorization:`Bearer ${connection.token}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(await r.text());return r.json()}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const targets=(value('--targets')||'deepseek,kimi,ollama,antigravity,hermes').split(','),report={started:new Date().toISOString(),requestedSeconds:seconds,targets:[],samples:[],errors:[]};
fs.mkdirSync(path.dirname(output),{recursive:true});
const started=performance.now();
for(const [index,id] of targets.entries()){
 const record={id,started:new Date().toISOString(),iterations:0,errors:[],animation:[]};report.targets.push(record);let browser,session;
 try{
  await api('/api/config','PATCH',{enabled:true,motion:true,orb:true,wallpaper:'theme',settings:{fullMotion:true},perApp:{[id]:{enabled:true,themeId:null}}});
  let state=await api('/api/state'),h=state.hosts.hosts.find(h=>h.platformId===id);
  if(!h){await api(`/api/platforms/${id}/launch`,'POST',{confirm:true,restart:false});for(let i=0;i<60&&!h;i++){await wait(500);state=await api('/api/state');h=state.hosts.hosts.find(h=>h.platformId===id)}}
  if(!h)throw Error('No CDP dashboard attached');
  browser=await chromium.connectOverCDP(`http://127.0.0.1:${h.port}`);const context=browser.contexts()[0];let page;
  for(let attempt=0;attempt<10&&!page;attempt++){
   for(const candidate of context.pages()){const s=await context.newCDPSession(candidate);const info=await s.send('Target.getTargetInfo');if(info.targetInfo.targetId===h.key.split(':').slice(1).join(':')){page=candidate;session=s;break}await s.detach()}
   if(!page)await wait(300);
  }
  if(!page)throw Error('Dashboard target not found');try{const w=await session.send('Browser.getWindowForTarget',{targetId:h.key.split(':').slice(1).join(':')});await session.send('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})}catch{}await page.bringToFront();
  async function panel(fn,args=[]){const tree=await session.send('DOM.getDocument',{depth:-1,pierce:true});let shadow;function walk(n){if(n.attributes?.includes('livery-panel-host'))shadow=n.shadowRoots?.[0];for(const k of ['children','shadowRoots'])for(const x of n[k]||[])walk(x)}walk(tree.root);if(!shadow)throw Error('Corner panel missing');const obj=await session.send('DOM.resolveNode',{nodeId:shadow.nodeId});const r=await session.send('Runtime.callFunctionOn',{objectId:obj.object.objectId,functionDeclaration:fn,arguments:args.map(value=>({value})),returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  const deadline=started+seconds*1000*(index+1)/targets.length;
  const themeNames=['Clear','Aurora','Tokyo Night','Daylight'];
  while(performance.now()<deadline){
   await panel(`function(){if(this.querySelector('.orb').getAttribute('aria-expanded')!=='true')this.querySelector('.orb').click();return true}`);await wait(1100);
   await panel(`function(){[...this.querySelectorAll('.tabs button')].find(e=>e.textContent==='Themes').click();return true}`);
   const name=themeNames[record.iterations%themeNames.length];await panel(`function(name){const e=[...this.querySelectorAll('.theme')].find(e=>e.querySelector('.text').textContent===name);if(!e)throw Error('Missing theme '+name);e.click();return true}`,[name]);await wait(250);
   const status=await page.evaluate(()=>window.__LIVERY__?.status());if(!status||status.error||!status.panel.open)throw Error('Runtime/panel failure '+JSON.stringify(status));if(status.blur>2)throw Error('More than three blur layers including the open panel');
   const perf=await api('/api/perf');report.samples.push({time:new Date().toISOString(),id,engine:perf.engine,status});
   await panel(`function(){this.querySelector('.close').click();return true}`);await wait(1100);const closed=await page.evaluate(()=>window.__LIVERY__?.status());if(closed?.panel.open)throw Error('Panel did not close');record.animation.push(closed.panel.animation);
   record.iterations++;await wait(500);
  }
  const png=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});fs.writeFileSync(path.join(path.dirname(output),`${id}-stress-final.png`),Buffer.from(png.data,'base64'));
  record.passed=true;
  // These test dashboards were explicitly authorized to close after their checks.
  if(argv.includes('--close-checked'))await session.send('Browser.close').catch(()=>{});
 }catch(e){record.errors.push(e.message);report.errors.push(`${id}: ${e.message}`);record.passed=false}
 finally{await session?.detach().catch(()=>{});await browser?.close().catch(()=>{});record.finished=new Date().toISOString();fs.writeFileSync(output,JSON.stringify(report,null,2));console.log(`${id}: ${record.passed?'passed':'failed'} · ${record.iterations} open/theme/close cycles`)}
}
report.elapsedSeconds=(performance.now()-started)/1000;report.finished=new Date().toISOString();report.engineAverageCpu=report.samples.reduce((n,s)=>n+s.engine.cpu,0)/Math.max(1,report.samples.length);report.engineMaxMB=Math.max(0,...report.samples.map(s=>s.engine.rssMB));fs.writeFileSync(output,JSON.stringify(report,null,2));console.log(`Stress check: ${report.elapsedSeconds.toFixed(1)} seconds, ${report.errors.length} errors. ${output}`);if(report.errors.length)process.exitCode=1;
