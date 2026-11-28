const peers=new Set();let streamAbort;
async function settings(){return chrome.storage.local.get(['pairing'])}
async function call(path,method='GET',body){const {pairing:p}=await settings();if(!p)throw Error('Pair with Livery Studio first');const r=await fetch(`http://127.0.0.1:${p.port}${path}`,{method,headers:{'X-Livery-Ext':p.key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error(`Livery returned ${r.status}`);return r}
async function push(){for(const p of peers)try{p.postMessage({type:'refresh'})}catch{peers.delete(p)}}
async function events(){streamAbort?.abort();const controller=new AbortController();streamAbort=controller;try{const {pairing:p}=await settings();if(!p)return;const r=await fetch(`http://127.0.0.1:${p.port}/api/ext/events`,{headers:{'X-Livery-Ext':p.key},signal:controller.signal});if(!r.ok)return;const reader=r.body.getReader();while(!controller.signal.aborted){const {done}=await reader.read();if(done)break;await push()}}catch{}}
chrome.runtime.onConnect.addListener(port=>{peers.add(port);port.onDisconnect.addListener(()=>peers.delete(port));if(peers.size===1)void events()});
chrome.runtime.onMessage.addListener((message,_sender,reply)=>{(async()=>{
 if(message.type==='pair'){const m=/^(\d{4,5}):([A-Za-z0-9_-]{24,})$/.exec(message.code.trim());if(!m||+m[1]<19430||+m[1]>19439)throw Error('Copy the pairing code from Livery Settings');const pairing={port:+m[1],key:m[2]};const r=await fetch(`http://127.0.0.1:${pairing.port}/api/ext/pair`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:pairing.key})});if(!r.ok)throw Error('Pairing code was not accepted');await chrome.storage.local.set({pairing});void events();await push();return {ok:true}}
 if(message.type==='payload')return (await call(`/api/ext/payload?platform=${encodeURIComponent(message.platform)}`)).json();
 if(message.type==='message'){
  const msg=message.msg;
  if(msg.type==='need'){
   const blobs=[];for(const key of (msg.keys||[]).slice(0,64)){try{const r=await call(`/api/ext/media?key=${encodeURIComponent(key)}`),bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length>96*1048576)continue;const chunks=[];for(let at=0;at<bytes.length;at+=256*1024){let b='';const part=bytes.subarray(at,at+256*1024);for(let i=0;i<part.length;i+=0x8000)b+=String.fromCharCode(...part.subarray(i,i+0x8000));chunks.push(btoa(b))}blobs.push({key,mime:r.headers.get('content-type'),chunks})}catch{blobs.push({key,missing:true})}}return {ok:true,blobs}
  }
  const r=await (await call(`/api/ext/message?platform=${encodeURIComponent(message.platform)}`,'POST',{msg})).json();if(msg.type==='patch')await push();return r;
 }
 throw Error('Unknown Companion message');
})().then(reply,e=>reply({ok:false,error:e.message}));return true});
