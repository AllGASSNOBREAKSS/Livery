import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {LiveryEngine} from '../../engine/core.mjs';import {LiveryServer} from '../../engine/server/http-server.mjs';
import {THEMES} from '../../shared/themes.ts';

// 1×1 PNG: far below the 1920×1080 minimum.
const TINY_PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64');
// Studio's local copy of first-run choices: lets a test start past the Welcome and Terms dialogs.
const ACCEPTED={firstRunDone:true,termsAccepted:'2026-11-01T10:00:00.000Z',telemetry:true};

/** Engine + server on a temp dir. `settings` go straight into the config. */
async function setup(settings={}){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'livery-ui-')),engine=new LiveryEngine({dataDir:tmp});
 engine.applyPatch({settings:{weAutoDiscover:false,weCustomPaths:[],...settings}});engine.platforms=async()=>[];
 await engine.we.scan({force:true});
 const server=new LiveryServer({engine,token:'ui-test-token',mediaKey:'ui-test-media'});await server.listen(0);
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const close=async()=>{await browser.close();await engine.stop();await server.close();fs.rmSync(tmp,{recursive:true,force:true})};
 return {engine,server,browser,close,url:`http://127.0.0.1:${server.port}/#token=ui-test-token`};
}
/** A page whose Studio starts with the given localStorage values (set before any script runs, once). */
async function pageWith(browser,storage={},viewport={width:1400,height:1000}){
 const ctx=await browser.newContext({viewport});
 await ctx.addInitScript((s)=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');for(const [k,v] of Object.entries(s))localStorage.setItem(k,JSON.stringify(v))},storage);
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {page,errors,ctx};
}
const navOf=page=>name=>page.getByRole('navigation',{name:'Pages'}).getByRole('button',{name,exact:true});

test('Studio: five plain pages, one look, themes and wallpapers apply, and never a white screen',{timeout:90000},async()=>{
 const {engine,server,browser,close,url}=await setup({firstRunDone:true});
 try{const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED});const nav=navOf(page);
  await page.goto(url);
  await page.getByText('Every AI app, your look.',{exact:false}).waitFor();
  assert.equal(await page.getByRole('dialog').count(),0,'no first-run dialog once the terms are accepted');

  // Only five pages, no command bar, no shortcut hints, no removed pages.
  const labels=(await page.getByRole('navigation',{name:'Pages'}).getByRole('button').allInnerTexts()).map(t=>t.trim());
  assert.deepEqual(labels,['Home','Themes','Wallpapers','Apps','Settings']);
  const body=async()=>await page.locator('body').innerText();
  for(const gone of ['Tweaks','Brand lab','Alt 1','Search themes','Smart Mode','surfaces','Ctrl K'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);
  await page.keyboard.press('Control+k');await page.waitForTimeout(200);assert.equal(await page.getByRole('dialog').count(),0,'Ctrl+K must not open a command palette');

  // Swatchbook is the only look: forced on the page and sent to the engine for the corner panel.
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.look),'swatch');
  await page.waitForTimeout(300);assert.equal(engine.config.settings.look,'swatch','look is forced to swatch in the engine');
  assert.equal(await page.getByTestId('dither').count(),1,'one dither layer');

  // Every page has a title and a one-line explanation.
  for(const name of ['Home','Themes','Wallpapers','Apps','Settings']){
   await nav(name).click();await page.getByTestId('page-title').filter({hasText:name}).waitFor();
   const intro=(await page.getByTestId('page-intro').innerText()).trim();assert.ok(intro.length>20&&intro.length<160,`${name} explains itself in one line`);
  }
  await nav('Home').click();

  // Fonts: Coolvetica for everything (file optional, sans fallback); the name "Livery" is Coolvetica bold.
  const fonts=await page.evaluate(()=>{const b=getComputedStyle(document.querySelector('[data-testid=wordmark-text]'));
   return {faces:[...document.fonts].map(f=>f.family.replace(/"/g,'')),brand:b.fontFamily,weight:b.fontWeight,body:getComputedStyle(document.body).fontFamily}});
  assert.ok(fonts.faces.includes('Coolvetica'),'Coolvetica @font-face is declared');
  assert.ok(!fonts.faces.includes('Shadow of the Deads'),'Shadow of the Deads is gone');
  assert.match(fonts.brand,/^"?Coolvetica"?,.*Instrument Sans Variable/,'the name uses Coolvetica with a fallback');
  assert.equal(fonts.weight,'700','the name is bold');
  assert.match(fonts.body,/^"?Coolvetica"?,.*Instrument Sans Variable/,'text uses Coolvetica with a fallback');

  // No visible scrollbars: every scroll container (and the window) hides its scrollbar but still scrolls.
  const scrollbars=async()=>await page.evaluate(()=>{const out={containers:0,visible:[]};
   for(const el of [document.documentElement,document.body,...document.querySelectorAll('body *')]){const cs=getComputedStyle(el);
    if(el===document.documentElement||el===document.body||/(auto|scroll)/.test(cs.overflowY+cs.overflowX)){out.containers++;if(cs.scrollbarWidth!=='none')out.visible.push(el.tagName+'.'+String(el.className).slice(0,60))}}
   return out});
  {const sb=await scrollbars();assert.ok(sb.containers>=3,'scroll containers found');assert.deepEqual(sb.visible,[],'no scroll container shows a scrollbar')}

  // Logo motion: a smooth eased 3D turn with long rests and a light sweep over the cells (10 s cycle). The name has
  // no effects. No glow on borders, cards, panels, titles or buttons; a tiny one on the logo, icons and switches.
  // On with OS reduced motion (ignored at the owner's request), off with Livery's Animations switch.
  const motion=async()=>await page.evaluate(()=>{const spin=getComputedStyle(document.querySelector('[data-testid=mark-spin] .lv-spin'));
   const stage=getComputedStyle(document.querySelector('[data-testid=mark-spin]'));const cell=document.querySelector('[data-testid=mark-spin] .lv-cell');
   const name=getComputedStyle(document.querySelector('[data-testid=wordmark-text]'));
   return {spin:spin.animationName,dur:spin.animationDuration,ease:spin.animationTimingFunction,persp:stage.perspective,glow:stage.filter,cell:cell?getComputedStyle(cell).animationName:'',
    brand:name.animationName,brandTransform:name.transform,brandShadow:name.textShadow}});
  await page.emulateMedia({reducedMotion:'reduce'});
  {const m=await motion();assert.equal(m.spin,'lv-turn');assert.equal(m.dur,'10s');assert.match(m.ease,/cubic-bezier/,'eased');assert.notEqual(m.persp,'none','mark has perspective');
   assert.equal(m.cell,'lv-sweep','light sweeps over the cells');assert.match(m.glow,/drop-shadow/,'tiny glow on the logo');
   assert.equal(m.brand,'none','the name does not move');assert.equal(m.brandTransform,'none');assert.equal(m.brandShadow,'none','the name does not glow')}
  const glow=await page.evaluate(()=>{const out=[];for(const el of document.querySelectorAll('body *')){
    if(el.closest('[data-testid=mark-spin],.lv-glow-icon,[data-slot=switch],[data-testid=dither],[data-testid=live-preview],.lv-tile,[aria-label$=" theme"]'))continue;
    for(const pseudo of [null,'::after','::before']){const cs=getComputedStyle(el,pseudo);
     if(/drop-shadow/.test(cs.filter)||/rgba?\(242, 194, 0[^)]*\) 0px 0px [1-9]/.test(cs.boxShadow))out.push(el.tagName+'.'+String(el.className).slice(0,50)+(pseudo||''))}}
   return {out,edge:document.querySelectorAll('.lv-edge,.lv-edge-soft,.lv-edge-hover').length}});
  assert.deepEqual(glow.out,[],'no accent glow outside the logo, icons and switches');assert.equal(glow.edge,0,'no glowing-edge classes left');
  engine.applyPatch({motion:false});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off',null,{timeout:3000});
  {const m=await motion();assert.equal(m.spin,'none','mark stands still with Animations off');assert.equal(m.cell,'none')}
  engine.applyPatch({motion:true});await page.waitForFunction(()=>document.documentElement.dataset.motion==='on',null,{timeout:3000});
  assert.equal((await motion()).spin,'lv-turn');
  await page.evaluate(()=>document.documentElement.classList.add('lv-hidden'));
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('[data-testid=mark-spin] .lv-spin')).animationPlayState),'paused','paused while hidden');
  await page.evaluate(()=>document.documentElement.classList.remove('lv-hidden'));
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const gone of ['Livery window','Open Claude in Livery','Halo'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);

  // Themes: as many as shared/themes.ts has; one click applies and resets the wallpaper look to the theme defaults.
  await nav('Themes').click();
  await page.getByRole('button',{name:`${THEMES.at(-1).name} theme`,exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:/ theme$/}).count(),THEMES.length);
  await page.getByRole('heading',{name:`All themes · ${THEMES.length}`}).waitFor();
  const pickT=THEMES[THEMES.length>5?5:1];
  await page.getByRole('button',{name:`${pickT.name} theme`,exact:true}).click();
  await page.waitForTimeout(500);assert.equal(engine.config.themeId,pickT.id);assert.equal(engine.config.dim,pickT.dim);
  await page.getByRole('img',{name:`Live preview: ${pickT.name}`,exact:true}).waitFor({timeout:2000});

  // Wallpapers: preview, switch, sliders, three sections, Wallpaper Engine waits for Connect.
  await nav('Wallpapers').click();
  for(const h of ['Wallpaper Engine','My images','Built-in','Current wallpaper'])await page.getByRole('heading',{name:h,exact:true}).waitFor();
  await page.getByRole('button',{name:'Connect Wallpaper Engine'}).waitFor();
  await page.getByText('Images or videos, at least 1920×1080, landscape.',{exact:false}).waitFor();
  for(const l of ['Opacity','Blur','Dim'])assert.equal(await page.getByRole('slider',{name:l}).count(),1,`${l} slider`);
  for(const gone of ['Library on disk','low-res','Low-res','512 MB','Rain on Glass 4K'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);
  engine.applyPatch({backdrop:false});await page.waitForTimeout(100);
  await page.getByRole('button',{name:'Gold Dust',exact:true}).click();
  await page.waitForTimeout(500);assert.equal(engine.config.wallpaper,'builtin:b-gold');assert.equal(engine.config.backdrop,true);
  await page.getByRole('switch',{name:'Wallpaper backdrop'}).click();
  await page.waitForTimeout(500);assert.equal(engine.config.backdrop,false);

  // Real-time sync: a change from the corner panel shows in Studio at once, and a Studio slider reaches
  // the engine within a fraction of a second without jumping back.
  engine.applyPatch({dim:44},{source:'panel'});
  await page.waitForFunction(()=>[...document.querySelectorAll('span')].some(e=>e.textContent==='44%'),null,{timeout:1500});
  await page.getByRole('slider',{name:'Dim'}).focus();
  for(let i=0;i<5;i++)await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);assert.equal(engine.config.dim,49,'slider writes reach the engine');
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('span')].some(e=>e.textContent==='49%')),'slider does not jump back');
  {const sb=await scrollbars();assert.deepEqual(sb.visible,[],'no scrollbar on the Wallpapers page')}
  await page.getByTestId('upload-input').setInputFiles({name:'tiny.png',mimeType:'image/png',buffer:TINY_PNG});
  await page.getByText('Too small: 1×1. Use an image at least 1920×1080.',{exact:true}).waitFor();
  assert.equal(engine.config.wallpaper,'builtin:b-gold','a rejected upload must not change the wallpaper');

  // Apps and Settings render in plain language; Settings is grouped and has no look picker.
  await nav('Apps').click();await page.getByText('No supported AI apps found on this PC yet.').waitFor();
  await page.getByRole('heading',{name:'Supported apps'}).waitFor();
  await nav('Settings').click();await page.getByText('Start with Windows').waitFor();
  const heads=(await page.locator('main section h2').allInnerTexts()).map(t=>t.trim());
  assert.deepEqual(heads,['Startup','Appearance','Apps','Wallpapers','Corner panel','Privacy','About'],'settings sections in order');
  for(const gone of ['Command palette','Full genie','Cap blur','App look','Paddock','Cockpit','Swatchbook'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);
  assert.equal(await page.getByRole('radio').count(),0,'no look picker');
  await page.getByRole('switch',{name:'Share anonymous usage stats'}).waitFor();

  // Keyboard only: Tab reaches the page buttons and Enter opens a page.
  await nav('Home').click();await nav('Home').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  await page.getByText('A theme restyles every supported AI app',{exact:false}).waitFor();
  assert.equal(await nav('Themes').getAttribute('aria-current'),'page');
  assert.deepEqual(errors,[]);

  // A page that throws shows a card with Reload, never a white screen.
  const realApps=engine.appsView.bind(engine);
  engine.appsView=async()=>[{id:'claude',name:{broken:true},status:'styled',theme:'global'}];
  await nav('Apps').click();engine.applyPatch({motion:false});
  await page.getByText('Something went wrong',{exact:true}).first().waitFor({timeout:10000});
  engine.appsView=realApps;engine.applyPatch({motion:true});await page.waitForTimeout(600);
  await page.getByRole('button',{name:'Reload',exact:true}).first().click();
  await page.getByText('Your AI apps.',{exact:false}).waitFor({timeout:10000});

  await server.close();await page.getByRole('button',{name:'Retry',exact:true}).waitFor({timeout:10000});
 }finally{await close()}
});

test('First run: Welcome, then Terms of use that must be accepted, then never again',{timeout:60000},async()=>{
 const {engine,browser,close,url}=await setup({firstRunDone:false});
 try{const {page,errors}=await pageWith(browser);
  const patches=[];page.on('request',r=>{if(r.method()==='PATCH'&&r.url().includes('/api/config'))patches.push(JSON.parse(r.postData()||'{}'))});
  await page.goto(url);
  const welcome=page.getByRole('dialog',{name:'Welcome to Livery'});await welcome.waitFor();
  for(const t of ['Pick a theme','Choose a wallpaper','Open your AI apps'])await welcome.getByText(t,{exact:true}).waitFor();
  assert.equal(await welcome.locator('ol li').count(),3,'three short steps');
  assert.ok((await welcome.innerText()).includes('only changes how they look on this PC'));
  await welcome.getByRole('button',{name:'Continue'}).click();

  const terms=page.getByRole('dialog',{name:'Terms of use'});await terms.waitFor();
  const text=await terms.innerText();
  const points=(await terms.getByTestId('terms-text').locator('li').allInnerTexts()).map(t=>t.trim());
  assert.deepEqual(points,['Livery takes over the look of supported AI dashboards and changes their interface to enhance it.',
   'Livery may restart supported apps so they open with Livery attached. It never edits your chats.',
   "We don't store any personal data on our side.",'We take no responsibility for how you use Livery or how it affects your system.'],'exactly the four points');
  for(const gone of ['install ID','warranty','owner of the software','Please read'])assert.ok(!text.includes(gone),`terms no longer say "${gone}"`);
  assert.ok(await terms.getByRole('button',{name:'Quit'}).isVisible(),'Quit is offered');
  assert.equal(engine.config.settings.firstRunDone,false,'nothing is saved before Accept');
  await terms.getByRole('button',{name:'Accept'}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  await page.waitForTimeout(500);
  assert.equal(engine.config.settings.firstRunDone,true,'first run is saved in the engine');
  const sent=patches.find(p=>p.settings?.termsAccepted);assert.ok(sent,'termsAccepted is sent to the engine');
  assert.ok(!Number.isNaN(Date.parse(sent.settings.termsAccepted))&&sent.settings.telemetry===true&&sent.settings.firstRunDone===true);
  const local=await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:prefs')));
  assert.equal(local.termsAccepted,sent.settings.termsAccepted,'acceptance is kept locally too');
  await page.reload();await page.getByText('Every AI app, your look.',{exact:false}).waitFor();await page.waitForTimeout(500);
  assert.equal(await page.getByRole('dialog').count(),0,'never shows again');

  // Settings → Privacy: telemetry is on after accepting and can be turned off; the terms can be read again.
  await navOf(page)('Settings').click();
  const tel=page.getByRole('switch',{name:'Share anonymous usage stats'});await tel.waitFor();
  assert.equal(await tel.getAttribute('aria-checked'),'true');
  await tel.click();await page.waitForTimeout(300);
  assert.equal(await tel.getAttribute('aria-checked'),'false');
  assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:prefs')))).telemetry,false,'opt-out is remembered');
  await page.getByRole('button',{name:'Read',exact:true}).click();
  await page.getByRole('dialog',{name:'Terms of use'}).getByRole('button',{name:'Close'}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
 }finally{await close()}
});

test('Wallpaper Engine: staged connect, falls back on older engines, live updates, asks only once',{timeout:60000},async()=>{
 const {engine,browser,close,url}=await setup({firstRunDone:true});
 try{const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED});const nav=navOf(page);
  await page.goto(url);await nav('Wallpapers').click();await page.getByRole('heading',{name:'Current wallpaper'}).waitFor();
  const stage=page.getByTestId('we-stage');

  // An older engine without /api/we/connect (404): Studio falls back to a scan and reports that nothing was found.
  await page.route('**/api/we/connect',r=>r.fulfill({status:404,contentType:'application/json',body:'{"error":"Not Found"}'}));
  await page.getByRole('button',{name:'Connect Wallpaper Engine'}).first().click();
  await page.getByRole('dialog',{name:'Connect Wallpaper Engine'}).waitFor();
  await stage.filter({hasText:'Searching for Wallpaper Engine…'}).waitFor();
  await stage.filter({hasText:"Wallpaper Engine wasn't found"}).waitFor({timeout:8000});
  await page.getByRole('button',{name:'Not now'}).click();
  assert.equal(await page.getByTestId('we-connected').count(),0,'not connected when nothing was found');

  // An engine with the route and a library: Searching → Fetching → Found N → Connected.
  const fake=(id,title)=>({id,workshopId:id,title,ok:true,kind:'video',width:3840,height:2160,thumb:'',media:'',preview:'',tags:[],_sizeKey:id});
  engine.we.result.items.push(fake('w1','Aurora Drift'),fake('w2','Neon Rain'),fake('w3','Low Tide'));engine.we.result.installed=true;
  await page.unroute('**/api/we/connect');
  await page.route('**/api/we/connect',async(r)=>{await new Promise(res=>setTimeout(res,300));await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,installed:true,count:3,connected:true})})});
  await page.getByRole('button',{name:'Connect Wallpaper Engine'}).first().click();
  const seen=[];
  for(const t of ['Searching for Wallpaper Engine…','Fetching your wallpapers…','Found 3 wallpapers','Connected']){await stage.filter({hasText:new RegExp(`^${t}$`)}).waitFor({timeout:5000});seen.push(t)}
  assert.equal(seen.length,4,'all four stages show in order');
  await page.getByRole('button',{name:'Done'}).click();
  await page.getByTestId('we-connected').filter({hasText:'Connected · 3'}).waitFor();
  assert.equal(await page.locator('[aria-label="Wallpaper Engine"] .lv-tile').count(),3);
  assert.equal(await page.getByRole('button',{name:'Connect Wallpaper Engine'}).count(),0,'no Connect button once connected');

  // A new Workshop subscription arrives over SSE (`we` event): it shows without a reload and fades in.
  engine.we.result.items.push(fake('w4','Night Market'));engine.emit('we',{});
  const tile=page.getByRole('button',{name:'Night Market',exact:true});await tile.waitFor({timeout:3000});
  assert.equal(await tile.getAttribute('data-fresh'),'','the new tile is marked to fade in');
  assert.equal(await tile.evaluate(el=>getComputedStyle(el).animationName),'lv-rise');
  await page.getByTestId('we-connected').filter({hasText:'Connected · 4'}).waitFor();

  // Connected is remembered: Home and Wallpapers never ask again after a reload.
  await page.unroute('**/api/we/connect');await page.reload();await page.getByText('Every AI app, your look.',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Connect Wallpaper Engine'}).count(),0,'Home does not ask again');
  await nav('Wallpapers').click();await page.getByTestId('we-connected').waitFor();
  assert.equal(await page.getByRole('button',{name:'Connect Wallpaper Engine'}).count(),0);
  assert.deepEqual(errors,[]);
 }finally{await close()}
});

test('Activity: grouped under Today, Yesterday, This week and Older with opaque sticky headers, kept across restarts',{timeout:60000},async()=>{
 const {browser,close,url}=await setup({firstRunDone:true});
 try{const day=new Date();day.setHours(0,0,0,0);const t0=day.getTime(),D=86400000;
  const old=[{id:4,app:'livery',text:'Entry today',at:Date.now()-60000},{id:3,app:'livery',text:'Entry yesterday',at:t0-D/2},
   {id:2,app:'livery',text:'Entry recent',at:t0-3*D},{id:1,app:'livery',text:'Entry history',at:t0-20*D}];
  old.push(...Array.from({length:30},(_,i)=>({id:100+i,app:'livery',text:`Filler ${i}`,at:t0-25*D-i*1000})));
  const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED,'livery:activity':old});
  await page.goto(url);
  const rail=page.getByRole('complementary',{name:'Activity'});await rail.getByText('Entry history').waitFor();
  assert.deepEqual((await rail.getByTestId('activity-group').allInnerTexts()).map(t=>t.trim().toLowerCase()),['today','yesterday','this week','older']);
  for(const [g,t] of [['Today','Entry today'],['Yesterday','Entry yesterday'],['This week','Entry recent'],['Older','Entry history']])
   await rail.getByRole('region',{name:g}).getByText(t).waitFor();
  // Headers stick and are opaque (solid surface colour), so nothing shows through while scrolling.
  const head=await rail.getByTestId('activity-group').first().evaluate(el=>{const cs=getComputedStyle(el);return {pos:cs.position,bg:cs.backgroundColor}});
  assert.equal(head.pos,'sticky');assert.match(head.bg,/^rgb\(/,'header background is fully opaque');
  await rail.getByTestId('activity-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight});await page.waitForTimeout(150);
  const stuck=await page.evaluate(()=>{const sc=document.querySelector('[data-testid=activity-scroll]'),top=sc.getBoundingClientRect().top;
   const h=[...sc.querySelectorAll('[data-testid=activity-group]')].find(e=>Math.abs(e.getBoundingClientRect().top-top)<1.5);if(!h)return 'no stuck header';
   const r=h.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return h.contains(hit)});
  assert.equal(stuck,true,'a stuck header is on top of the entries scrolling under it');
  // Entries fade and slide in: opacity + transform, 180 ms, staggered.
  const enter=await rail.getByTestId('activity-item').nth(1).evaluate(el=>{const cs=getComputedStyle(el);return {name:cs.animationName,dur:cs.animationDuration,delay:cs.animationDelay}});
  assert.equal(enter.name,'lv-enter');assert.equal(enter.dur,'0.18s');assert.equal(enter.delay,'0.03s','staggered');

  // A new entry lands under Today and is saved; a restart keeps everything.
  await navOf(page)('Themes').click();
  const t=THEMES[1];await page.getByRole('button',{name:`${t.name} theme`,exact:true}).click();
  await rail.getByRole('region',{name:'Today'}).getByText(`${t.name} picked for every app`).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:activity')));
  assert.equal(saved.length,old.length+1);assert.equal(saved[0].text,`${t.name} picked for every app`);
  await page.reload();await rail.getByText('Entry history').waitFor();
  await rail.getByText(`${t.name} picked for every app`).waitFor();

  // The cap is 300.
  await page.evaluate(()=>{const many=Array.from({length:400},(_,i)=>({id:i+1,app:'livery',text:`n${i}`,at:Date.now()-i*1000}));localStorage.setItem('livery:activity',JSON.stringify(many))});
  await page.reload();await rail.getByText('n0',{exact:true}).waitFor();
  assert.ok((await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:activity')).length))<=300,'activity is capped at 300');
  assert.deepEqual(errors,[]);
 }finally{await close()}
});

/** Pretends to be the Tauri shell after load, answering `check_update`/`install_update` the given way. */
async function fakeShell(page,reply){
 await page.evaluate((reply)=>{window.isTauri=true;window.__calls=[];window.__TAURI_INTERNALS__={invoke:async(cmd)=>{window.__calls.push(cmd);
  if(cmd==='check_update'){await new Promise(r=>setTimeout(r,250));if(reply.throw)throw reply.throw;return reply.value}
  if(cmd==='install_update')return null;if(cmd==='get_autostart')return true;return null}}},reply);
}

test('Settings: dark mode without a flash, auto-attach toggles, plain update messages',{timeout:90000},async()=>{
 const {browser,close,url}=await setup({firstRunDone:true});
 try{const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED});const nav=navOf(page);
  const patches=[];page.on('request',r=>{if(r.method()==='PATCH'&&r.url().includes('/api/config'))patches.push(JSON.parse(r.postData()||'{}'))});
  await page.goto(url);await nav('Settings').click();
  // Dark mode: instant, persisted locally and sent to the engine.
  const dark=page.getByRole('switch',{name:'Dark mode'});await dark.waitFor();
  assert.equal(await dark.getAttribute('aria-checked'),'false');
  const bg=()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor);
  const light=await bg();
  await dark.click();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  assert.notEqual(await bg(),light,'palette switches at once');
  assert.equal(await page.evaluate(()=>localStorage.getItem('livery:dark')),'true');
  await page.waitForTimeout(400);assert.ok(patches.some(p=>p.settings?.dark===true),'PATCH /api/config {settings:{dark:true}}');
  // No flash: the dark palette is on <html> before the app script runs.
  await page.reload({waitUntil:'commit'});
  await page.waitForFunction(()=>document.documentElement!=null&&document.head!=null&&document.head.querySelector('script[src$="theme-boot.js"]'),null,{timeout:5000});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark','dark before the app mounts');
  await page.getByText('Every AI app, your look.',{exact:false}).waitFor();
  await nav('Settings').click();await page.getByRole('switch',{name:'Dark mode'}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
  assert.equal(await page.evaluate(()=>localStorage.getItem('livery:dark')),'false');

  // Always launch with Livery (settings.autoAttach) and its running-apps companion, both on by default.
  const auto=page.getByRole('switch',{name:'Always launch with Livery'});
  const running=page.getByRole('switch',{name:'Also connect apps that are already open when Livery starts'});
  assert.equal(await auto.getAttribute('aria-checked'),'true');assert.equal(await running.getAttribute('aria-checked'),'true');
  await page.getByText('When an app you use opens, Livery connects to it automatically — keep this on and you never need to restart apps from here.').waitFor();
  await running.click();await page.waitForTimeout(400);assert.ok(patches.some(p=>p.settings?.autoAttachRunning===false));
  await auto.click();await page.waitForTimeout(400);assert.ok(patches.some(p=>p.settings?.autoAttach===false));
  // Mirrored on the Apps page header.
  await nav('Apps').click();
  const mirror=page.getByRole('switch',{name:'Always launch with Livery'});assert.equal(await mirror.getAttribute('aria-checked'),'false');
  await mirror.click();await page.waitForTimeout(400);assert.ok(patches.some(p=>p.settings?.autoAttach===true));
  await nav('Settings').click();assert.equal(await page.getByRole('switch',{name:'Always launch with Livery'}).getAttribute('aria-checked'),'true');

  // Updates: a spinner, then exactly one plain message. Raw errors never show.
  const btn=page.getByTestId('update-check').getByRole('button',{name:'Check for updates'});
  const status=page.getByTestId('update-status');
  await btn.click();await status.filter({hasText:"Couldn't check for updates. Check your internet connection."}).waitFor();
  await fakeShell(page,{value:{available:false,current:'2.3.0'}});
  await btn.click();await status.filter({hasText:'Checking for updates…'}).waitFor();
  await status.filter({hasText:"You're up to date (version 2.3.0)"}).waitFor();
  await fakeShell(page,{throw:'error decoding response body: expected value at line 1 column 1'});
  await btn.click();await status.filter({hasText:"Couldn't check for updates. Check your internet connection."}).waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes('expected value'),'raw error is never shown');
  await fakeShell(page,{value:{available:true,version:'2.4.0',current:'2.3.0'}});
  await btn.click();await status.filter({hasText:'Update available: version 2.4.0'}).waitFor();
  await status.getByRole('button',{name:'Install and restart'}).click();
  await page.waitForFunction(()=>window.__calls.includes('install_update'));
  assert.deepEqual(errors,[]);
 }finally{await close()}
});

test('Wallpapers: every Wallpaper Engine wallpaper the engine lists is shown, with the total',{timeout:90000},async()=>{
 const {engine,server,browser,close,url}=await setup({firstRunDone:true,weConnected:true});
 try{const N=260;
  for(let i=0;i<N;i++)engine.we.result.items.push({id:`w${i}`,workshopId:`w${i}`,title:`Wall ${i}`,ok:true,kind:'video',width:3840,height:2160,thumb:'',media:'',preview:'',tags:[],_sizeKey:`w${i}`});
  engine.we.result.items.push({id:'bad',workshopId:'bad',title:'Broken',ok:false,kind:'scene',width:0,height:0,tags:[]});engine.we.result.installed=true;
  const res=await fetch(`http://127.0.0.1:${server.port}/api/we`,{headers:{Authorization:'Bearer ui-test-token'}}).then(r=>r.json());
  const okCount=(res.items||res.result?.items||[]).filter(i=>i.ok).length;assert.equal(okCount,N);
  const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED},{width:1280,height:800});
  await page.goto(url);await navOf(page)('Wallpapers').click();
  await page.getByTestId('we-total').filter({hasText:`${okCount} wallpapers`}).waitFor();
  assert.equal(await page.locator('[aria-label="Wallpaper Engine"] .lv-tile').count(),okCount,'one tile per usable wallpaper, no cap');
  await page.getByRole('button',{name:`Wall ${N-1}`,exact:true}).scrollIntoViewIfNeeded();
  assert.ok(await page.getByRole('button',{name:`Wall ${N-1}`,exact:true}).isVisible(),'the last one renders');
  assert.equal(await page.getByRole('button',{name:'Broken',exact:true}).count(),0,'unusable ones are left out');
  assert.deepEqual(errors,[]);
 }finally{await close()}
});
