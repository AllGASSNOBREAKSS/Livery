(()=>{let timer,port,stopped=false,lastPayload;
async function refresh(){if(stopped||document.hidden)return;try{const r=await chrome.runtime.sendMessage({type:'payload',platform:window.__LIVERY_PLATFORM__()});if(r?.ok){if(r.payload){lastPayload=r.payload;window.__LIVERY__?.applyUpdate(r.payload)}else if(lastPayload)window.__LIVERY__?.applyUpdate({...lastPayload,enabled:false})}}catch{}clearTimeout(timer);timer=setTimeout(refresh,15000)}
function connect(){try{port=chrome.runtime.connect({name:'livery'});port.onMessage.addListener(()=>void refresh());port.onDisconnect.addListener(()=>{port=null})}catch{}}
window.addEventListener('livery-refresh',refresh);document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden){if(!port)connect();void refresh()}});window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);port?.disconnect();window.__LIVERY__?.destroy()},{once:true});connect();void refresh();
})()
