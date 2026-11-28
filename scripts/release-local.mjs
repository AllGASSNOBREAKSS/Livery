import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function run(bin,args,env=process.env){
 if(bin==='npm') { const cli=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'); if(!fs.existsSync(cli))throw Error('npm CLI not found'); args=[cli,...args];bin=process.execPath }
 const r=spawnSync(bin,args,{cwd:root,stdio:'inherit',env});if(r.status!==0)process.exit(r.status||1)
}
if(!process.argv.includes('--bundle-only'))run('npm',['--prefix','ui','run','build']);
run(process.execPath,['scripts/fetch-ffmpeg.mjs']);
run(process.execPath,['scripts/prepare-resources.mjs']);
run(process.execPath,['scripts/build-engine.mjs']);
if(!process.argv.includes('--skip-checks')){
 run('npm',['test']);run('npm',['--prefix','runtime','run','typecheck']);run('npm',['--prefix','runtime','test']);run('npm',['--prefix','ui','test']);run('npm',['--prefix','ui','run','lint:app']);
}
const env={...process.env};
const key=path.join(os.homedir(),'.livery-keys','livery-updater.key');
if(!env.TAURI_SIGNING_PRIVATE_KEY&&fs.existsSync(key))env.TAURI_SIGNING_PRIVATE_KEY=fs.readFileSync(key,'utf8');
env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD||='';
if(!env.TAURI_SIGNING_PRIVATE_KEY)throw Error('Set TAURI_SIGNING_PRIVATE_KEY to sign the local installer. Never commit the key.');
run(process.execPath,['node_modules/@tauri-apps/cli/tauri.js',process.argv.includes('--bundle-only')?'bundle':'build','--config','app/src-tauri/tauri.conf.json'],env);
const dir=path.join(root,'app/src-tauri/target/release/bundle/nsis');
for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('-setup.exe'))){
 const size=fs.statSync(path.join(dir,name)).size;
 if(size>300*1048576)throw Error('Installer exceeds 300 MB');
 console.log(`Installer: ${path.join(dir,name)} (${(size/1048576).toFixed(1)} MB)`);
}
