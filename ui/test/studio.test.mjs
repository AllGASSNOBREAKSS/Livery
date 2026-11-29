import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {LiveryEngine} from '../../engine/core.mjs';import {LiveryServer} from '../../engine/server/http-server.mjs';

// 1×1 PNG: far below the 1920×1080 minimum.
const TINY_PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64');

test('Studio has five plain pages, applies themes and wallpapers, and never shows a white screen',{timeout:60000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'livery-ui-')),engine=new LiveryEngine({dataDir:tmp});
 engine.applyPatch({settings:{firstRunDone:true,weAutoDiscover:false,weCustomPaths:[]}});engine.platforms=async()=>[];
 await engine.we.scan({force:true});
 const server=new LiveryServer({engine,token:'ui-test-token',mediaKey:'ui-test-media'});await server.listen(0);const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const nav=name=>page.getByRole('navigation',{name:'Pages'}).getByRole('button',{name,exact:true});
  await page.goto(`http://127.0.0.1:${server.port}/#token=ui-test-token`);
  await page.getByText('Every AI app, your look.',{exact:false}).waitFor();

  // Only five pages, no command bar, no shortcut hints, no removed pages.
  const labels=(await page.getByRole('navigation',{name:'Pages'}).getByRole('button').allInnerTexts()).map(t=>t.trim().split(/\s+/)[0]);
  assert.deepEqual(labels,['Home','Themes','Wallpapers','Apps','Settings']);
  const body=async()=>await page.locator('body').innerText();
  for(const gone of ['Tweaks','Brand lab','Corner panel','Alt 1','Search themes','Smart Mode','surfaces','Ctrl K'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);
  await page.keyboard.press('Control+k');await page.waitForTimeout(200);assert.equal(await page.getByRole('dialog').count(),0,'Ctrl+K must not open a command palette');

  // No visible scrollbars: every scroll container (and the window) hides its scrollbar but still scrolls.
  const scrollbars=async()=>await page.evaluate(()=>{const out={containers:0,visible:[]};
   for(const el of [document.documentElement,document.body,...document.querySelectorAll('body *')]){const cs=getComputedStyle(el);
    if(el===document.documentElement||el===document.body||/(auto|scroll)/.test(cs.overflowY+cs.overflowX)){out.containers++;if(cs.scrollbarWidth!=='none')out.visible.push(el.tagName+'.'+String(el.className).slice(0,60))}}
   return out});
  {const sb=await scrollbars();assert.ok(sb.containers>=4,'scroll containers found');assert.deepEqual(sb.visible,[],'no scroll container shows a scrollbar')}

  // The brand glows and breathes while Livery's Animations switch is on, even with OS reduced motion,
  // and stands still when it is off. Claude's dropped Livery-window feature is never mentioned.
  const glow=async()=>await page.evaluate(()=>({mark:getComputedStyle(document.querySelector('[data-testid=mark-glow]'),'::before').animationName,
   text:getComputedStyle(document.querySelector('[data-testid=wordmark-text]'),'::after').animationName,
   title:getComputedStyle(document.querySelector('[data-testid=page-title]')).textShadow}));
  await page.emulateMedia({reducedMotion:'reduce'});
  {const g=await glow();assert.equal(g.mark,'lv-glow-pulse');assert.equal(g.text,'lv-text-pulse');assert.notEqual(g.title,'none','page title glows')}
  engine.applyPatch({motion:false});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off',null,{timeout:3000});
  {const g=await glow();assert.equal(g.mark,'none','glow is static with Animations off');assert.equal(g.text,'none')}
  engine.applyPatch({motion:true});await page.waitForFunction(()=>document.documentElement.dataset.motion==='on',null,{timeout:3000});
  assert.equal((await glow()).mark,'lv-glow-pulse');
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const gone of ['Livery window','Open Claude in Livery','Halo'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);

  // Themes: exactly seven, one click applies and resets the wallpaper look to the theme defaults.
  await nav('Themes').click();
  await page.getByRole('button',{name:'Comic Pop theme',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:/ theme$/}).count(),7);
  await page.getByRole('button',{name:'Neon Arcade theme',exact:true}).click();
  await page.waitForTimeout(500);assert.equal(engine.config.themeId,'neon');assert.equal(engine.config.dim,30);

  // Wallpapers: preview, switch, sliders, three sections, no disk tree / low-res / size limit.
  await nav('Wallpapers').click();
  await page.getByText('No Wallpaper Engine library found.',{exact:false}).waitFor();
  for(const h of ['Wallpaper Engine','My images','Built-in'])await page.getByRole('heading',{name:h,exact:true}).waitFor();
  await page.getByText('Images or videos, at least 1920×1080, landscape.',{exact:true}).waitFor();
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
  await page.getByRole('slider',{name:'Dim'}).locator('xpath=..').waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('span')].some(e=>e.textContent==='44%'),null,{timeout:1500});
  await page.getByRole('slider',{name:'Dim'}).focus();
  for(let i=0;i<5;i++)await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);assert.equal(engine.config.dim,49,'slider writes reach the engine');
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('span')].some(e=>e.textContent==='49%')),'slider does not jump back');
  {const sb=await scrollbars();assert.deepEqual(sb.visible,[],'no scrollbar on the Wallpapers page')}
  await page.getByTestId('upload-input').setInputFiles({name:'tiny.png',mimeType:'image/png',buffer:TINY_PNG});
  await page.getByText('Too small: 1×1. Use an image at least 1920×1080.',{exact:true}).waitFor();
  assert.equal(engine.config.wallpaper,'builtin:b-gold','a rejected upload must not change the wallpaper');

  // Apps and Settings render in plain language.
  await nav('Apps').click();await page.getByText('No supported AI apps found on this PC yet.').waitFor();
  await page.getByText('Your AI apps.',{exact:false}).waitFor();
  await nav('Settings').click();await page.getByText('Start with Windows').waitFor();
  for(const gone of ['Command palette','Full genie','Cap blur'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear`);

  // App looks: Paddock by default; Cockpit and Swatchbook apply at once, persist in Studio and in the engine,
  // and keep the same five pages and the live preview.
  const look=async()=>await page.evaluate(()=>document.documentElement.dataset.look);
  assert.equal(await look(),'paddock');
  await page.getByText('0 of 8 apps themed',{exact:true}).first().waitFor();
  for(const [name,id] of [['Cockpit','cockpit'],['Swatchbook','swatch'],['Paddock','paddock']]){
   await nav('Settings').click();
   const radio=page.getByRole('radio',{name,exact:true});await radio.click();
   assert.equal(await look(),id,`${name} applies at once`);
   assert.equal(await radio.getAttribute('aria-checked'),'true');
   assert.equal(await page.evaluate(()=>localStorage.getItem('livery:look')),id);
   await page.waitForTimeout(400);assert.equal(engine.config.settings.look,id,`${name} is sent to the engine`);
   await page.reload();await page.getByRole('navigation',{name:'Pages'}).waitFor();
   assert.equal(await look(),id,`${name} survives a reload`);
   const pages=(await page.getByRole('navigation',{name:'Pages'}).getByRole('button').allInnerTexts()).map(t=>t.trim());
   assert.deepEqual(pages,['Home','Themes','Wallpapers','Apps','Settings'],`${name} keeps the five pages`);
   await nav('Themes').click();await page.getByRole('button',{name:'Comic Pop theme',exact:true}).waitFor();await page.waitForTimeout(300);
   assert.equal(await page.getByRole('button',{name:/ theme$/}).count(),7,`${name} shows seven themes`);
   await page.getByRole('button',{name:'Blueprint theme',exact:true}).click();
   await page.getByRole('img',{name:'Live preview: Blueprint',exact:true}).waitFor({timeout:2000});
   assert.equal(await page.getByTestId('dither').count(),1,`${name} has one dither layer`);
   assert.ok(await page.getByTestId('wordmark').isVisible());
   for(const gone of ['Tweaks','Search themes','Ctrl K','Library on disk','Low-res'])assert.ok(!(await body()).includes(gone),`"${gone}" must not appear in ${name}`);
  }
  if(await look()==='cockpit')await page.getByText('THEMED',{exact:true}).waitFor();

  // Keyboard only: Tab reaches the page buttons and Enter opens a page.
  await nav('Home').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  await page.getByText('Seven looks.',{exact:false}).waitFor();
  assert.equal(await nav('Themes').getAttribute('aria-current'),'page');
  assert.deepEqual(errors,[]);

  // A page that throws shows a card with Reload, never a white screen.
  const realApps=engine.appsView.bind(engine);
  engine.appsView=async()=>[{id:'claude',name:{broken:true},status:'styled',theme:'global'}];
  await nav('Apps').click();engine.applyPatch({motion:false});
  await page.getByText('Something went wrong',{exact:true}).waitFor({timeout:10000});
  engine.appsView=realApps;engine.applyPatch({motion:true});await page.waitForTimeout(600);
  await page.getByRole('button',{name:'Reload',exact:true}).click();
  await page.getByText('Your AI apps.',{exact:false}).waitFor({timeout:10000});

  await server.close();await page.getByRole('button',{name:'Retry',exact:true}).waitFor({timeout:10000});
 }finally{await browser.close();await engine.stop();await server.close();fs.rmSync(tmp,{recursive:true,force:true})}
});
