import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {LiveryEngine} from '../../engine/core.mjs';import {LiveryServer} from '../../engine/server/http-server.mjs';
test('Studio saves themes, uses real empty library data, and reports engine failures',{timeout:30000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'livery-ui-')),engine=new LiveryEngine({dataDir:tmp});engine.applyPatch({settings:{firstRunDone:true}});engine.platforms=async()=>[];
 const server=new LiveryServer({engine,token:'ui-test-token',mediaKey:'ui-test-media'});await server.listen(0);const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.port}/#token=ui-test-token`);await page.getByRole('button',{name:'Themes Alt 2',exact:true}).click();await page.getByRole('button',{name:'Aurora theme',exact:true}).click();
 await page.waitForTimeout(450);assert.equal(engine.config.themeId,'aurora');
 await page.getByRole('button',{name:'Wallpapers Alt 4',exact:true}).click();await page.waitForTimeout(700);await page.getByText('No Wallpaper Engine library found.',{exact:false}).waitFor();assert.equal(await page.getByText('Rain on Glass 4K').count(),0,'prototype wallpapers must never appear');
 await server.close();await page.getByRole('button',{name:'Retry',exact:true}).waitFor({timeout:10000});assert.deepEqual(errors,[]);
 }finally{await browser.close();await engine.stop();await server.close();fs.rmSync(tmp,{recursive:true,force:true})}
});
