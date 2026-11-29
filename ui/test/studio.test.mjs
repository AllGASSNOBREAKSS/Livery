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

  // Fonts: @font-face for both families (files optional), the name in Shadow of the Deads, text in Coolvetica.
  const fonts=await page.evaluate(()=>({faces:[...document.fonts].map(f=>f.family.replace(/"/g,'')),
   brand:getComputedStyle(document.querySelector('[data-testid=wordmark-text]')).fontFamily,body:getComputedStyle(document.body).fontFamily}));
  assert.ok(fonts.faces.includes('Shadow of the Deads')&&fonts.faces.includes('Coolvetica'),'both @font-face rules are declared');
  assert.match(fonts.brand,/^"?Shadow of the Deads"?,.*(Bebas Neue|Impact)/,'the name uses Shadow of the Deads with a fallback');
  assert.match(fonts.body,/^"?Coolvetica"?,.*Instrument Sans Variable/,'text uses Coolvetica with a fallback');

  // No visible scrollbars: every scroll container (and the window) hides its scrollbar but still scrolls.
  const scrollbars=async()=>await page.evaluate(()=>{const out={containers:0,visible:[]};
   for(const el of [document.documentElement,document.body,...document.querySelectorAll('body *')]){const cs=getComputedStyle(el);
    if(el===document.documentElement||el===document.body||/(auto|scroll)/.test(cs.overflowY+cs.overflowX)){out.containers++;if(cs.scrollbarWidth!=='none')out.visible.push(el.tagName+'.'+String(el.className).slice(0,60))}}
   return out});
  {const sb=await scrollbars();assert.ok(sb.containers>=3,'scroll containers found');assert.deepEqual(sb.visible,[],'no scroll container shows a scrollbar')}

  // Brand motion: the mark turns in 3D (~8 s a turn), the name stretches, edges glow. On with OS reduced
  // motion (ignored at the owner's request), off with Livery's Animations switch.
  const motion=async()=>await page.evaluate(()=>{const spin=getComputedStyle(document.querySelector('[data-testid=mark-spin] .lv-spin'));
   const stage=getComputedStyle(document.querySelector('[data-testid=mark-spin]'));
   return {spin:spin.animationName,dur:spin.animationDuration,persp:stage.perspective,brand:getComputedStyle(document.querySelector('[data-testid=wordmark-text]')).animationName,
    edge:getComputedStyle(document.querySelector('.lv-edge'),'::after').animationName,edgeShadow:getComputedStyle(document.querySelector('.lv-edge'),'::after').boxShadow,
    fill:getComputedStyle(document.querySelector('.lv-edge')).filter}});
  await page.emulateMedia({reducedMotion:'reduce'});
  {const m=await motion();assert.equal(m.spin,'lv-spin-y');assert.equal(m.dur,'8s');assert.notEqual(m.persp,'none','mark has perspective');
   assert.match(m.brand,/lv-stretch-in, lv-stretch/,'the name stretches in, then breathes');assert.equal(m.edge,'lv-edge-pulse','borders glow');
   assert.match(m.edgeShadow,/inset/,'the glow is an edge line plus halo');assert.equal(m.fill,'none','the element itself does not glow')}
  engine.applyPatch({motion:false});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off',null,{timeout:3000});
  {const m=await motion();assert.equal(m.spin,'none','mark stands still with Animations off');assert.equal(m.brand,'none');assert.equal(m.edge,'none')}
  engine.applyPatch({motion:true});await page.waitForFunction(()=>document.documentElement.dataset.motion==='on',null,{timeout:3000});
  assert.equal((await motion()).spin,'lv-spin-y');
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
  assert.deepEqual(heads,['Startup','Apps','Wallpapers','Corner panel','Privacy','About'],'settings sections in order');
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
  for(const must of ['only changes how supported apps look on this PC','never reads, stores or sends your chats, prompts, API keys, passwords or subscription details',
   'install ID','app version','daily "active" ping','No personal data','Settings → Privacy','without warranty','owner of the software'])assert.ok(text.includes(must),`terms mention "${must}"`);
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

test('Activity: grouped under Today, Yesterday, Recent and History with sticky headers, kept across restarts',{timeout:60000},async()=>{
 const {browser,close,url}=await setup({firstRunDone:true});
 try{const day=new Date();day.setHours(0,0,0,0);const t0=day.getTime(),D=86400000;
  const old=[{id:4,app:'livery',text:'Entry today',at:Date.now()-60000},{id:3,app:'livery',text:'Entry yesterday',at:t0-D/2},
   {id:2,app:'livery',text:'Entry recent',at:t0-3*D},{id:1,app:'livery',text:'Entry history',at:t0-20*D}];
  const {page,errors}=await pageWith(browser,{'livery:prefs':ACCEPTED,'livery:activity':old});
  await page.goto(url);
  const rail=page.getByRole('complementary',{name:'Activity'});await rail.getByText('Entry history').waitFor();
  assert.deepEqual((await rail.getByTestId('activity-group').allInnerTexts()).map(t=>t.trim().toLowerCase()),['today','yesterday','recent','history']);
  for(const [g,t] of [['Today','Entry today'],['Yesterday','Entry yesterday'],['Recent','Entry recent'],['History','Entry history']])
   await rail.getByRole('region',{name:g}).getByText(t).waitFor();
  assert.equal(await rail.getByTestId('activity-group').first().evaluate(el=>getComputedStyle(el).position),'sticky');

  // A new entry lands under Today and is saved; a restart keeps everything.
  await navOf(page)('Themes').click();
  const t=THEMES[1];await page.getByRole('button',{name:`${t.name} theme`,exact:true}).click();
  await rail.getByRole('region',{name:'Today'}).getByText(`${t.name} picked for every app`).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:activity')));
  assert.equal(saved.length,5);assert.equal(saved[0].text,`${t.name} picked for every app`);
  await page.reload();await rail.getByText('Entry history').waitFor();
  await rail.getByText(`${t.name} picked for every app`).waitFor();

  // The cap is 300.
  await page.evaluate(()=>{const many=Array.from({length:400},(_,i)=>({id:i+1,app:'livery',text:`n${i}`,at:Date.now()-i*1000}));localStorage.setItem('livery:activity',JSON.stringify(many))});
  await page.reload();await rail.getByText('n0',{exact:true}).waitFor();
  assert.ok((await page.evaluate(()=>JSON.parse(localStorage.getItem('livery:activity')).length))<=300,'activity is capped at 300');
  assert.deepEqual(errors,[]);
 }finally{await close()}
});
