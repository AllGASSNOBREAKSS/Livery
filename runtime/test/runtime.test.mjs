import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import { LiveryEngine } from '../../engine/core.mjs';

async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}
test('real CDP: early-document bootstrap, binding events, panel, pause/resume, and clean removal', {timeout:45000}, async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'livery-runtime-'));
 const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"require-trusted-types-for 'script'"});res.end('<!doctype html><html><head><title>Kimi fixture</title><style>body{margin:0;background:#161616;color:white;font:16px sans-serif}.app{height:100vh;display:flex}.sidebar{width:240px;height:100vh;background:#222}.main{flex:1;background:#181818;position:relative}.chat-input{position:absolute;bottom:30px;left:20%;width:60%;height:100px;background:#222}textarea{width:90%}pre{background:#111;color:#eee}</style></head><body><div class="app has-sidebar"><aside class="sidebar"><nav><a href="#">Chats</a></nav></aside><main class="main"><p>Readable conversation</p><pre>const untouched = true;</pre><div class="chat-input"><textarea placeholder="Ask"></textarea></div></main></div></body></html>')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const debugPort=await port();const browser=await chromium.launch({channel:'msedge',headless:true,args:[`--remote-debugging-port=${debugPort}`]});
 const engine=new LiveryEngine({dataDir:tmp});engine.applyPatch({settings:{fullMotion:true}});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url=`http://127.0.0.1:${server.address().port}`;await page.goto(url);
  const target=(await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find(t=>t.url.startsWith(url));target.platformId='kimi';
  await engine.hosts.attach({port:debugPort},target);
  await page.waitForFunction(()=>window.__LIVERY__?.status().roles>=3);
  assert.equal(await page.locator('#livery-panel-host').count(),1);
  assert.ok(engine.hosts.list()[0].surfaces.total>=3,'Runtime.bindingCalled must reach the engine');
  assert.equal(await page.locator('.app').getAttribute('data-livery-blur'),null,'Kimi root must never blur');
  assert.equal(await page.locator('pre').getAttribute('data-livery-role'),null);
  await page.reload();await page.waitForFunction(()=>!!document.getElementById('livery-panel-host'));
  assert.equal((await page.evaluate(()=>window.__LIVERY__.status())).error,null,'bootstrap must work before documentElement exists');
  engine.applyPatch({perApp:{kimi:{enabled:false}}});await page.waitForFunction(()=>!window.__LIVERY__);
  assert.equal(await page.locator('[data-livery-role]').count(),0);
  engine.applyPatch({perApp:{kimi:{enabled:true}}});await page.waitForFunction(()=>!!document.getElementById('livery-panel-host'));
  await page.evaluate(()=>window.__LIVERY__.togglePanel());await page.waitForTimeout(900);
  const opened=await page.evaluate(()=>window.__LIVERY__.status());assert.equal(opened.panel.open,true);assert.ok(['webgl','slices'].includes(opened.panel.animation.path),'strict Trusted Types must retain animation');
  assert.ok(opened.blur<=2,'panel reserves a blur surface');
  await page.keyboard.press('Escape');await page.waitForTimeout(750);assert.equal((await page.evaluate(()=>window.__LIVERY__.status())).panel.open,false);
  await page.evaluate(()=>{window.__LIVERY__.togglePanel();setTimeout(()=>window.__LIVERY__.togglePanel(),80)});await page.waitForTimeout(1600);assert.equal((await page.evaluate(()=>window.__LIVERY__.status())).panel.open,false,'a close click during opening must be queued');
  await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl'||type==='webgl2'?null:original.call(this,type,...args)}});
  await page.reload();await page.waitForFunction(()=>!!document.getElementById('livery-panel-host'));await page.evaluate(()=>window.__LIVERY__.togglePanel());await page.waitForTimeout(850);
  assert.equal((await page.evaluate(()=>window.__LIVERY__.status())).panel.animation.path,'slices','WebGL denial must use the 24-slice genie');
  await engine.hosts.removeAll();assert.equal(await page.locator('[id^="livery-"]').count(),0);assert.deepEqual(errors,[]);
 }finally{await engine.stop({removeInjected:true});await browser.close();await new Promise(r=>server.close(r));fs.rmSync(tmp,{recursive:true,force:true})}
});
