import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { THEMES, FONTS } from '../../../shared/themes'
import { blobUrl, need, onBlob } from '../blobs'
import { request, send } from '../bridge'
import type { Payload } from '../types'
import { reservePanelBlur } from '../smart'
import { setExtraBlur } from '../perf'
import { useGenie, animationState } from './genie'
import css from './panel.css'

const BAYER=[0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21]
function Grain({motion=false}:{motion?:boolean}) {
 const cells=[]
 for(let j=0;j<12;j++)for(let i=0;i<12;i++){
  const x=(i+.5)/12-.5,y=(j+.5)/12-.5,l=Math.max(0,Math.min(1,1-(x+y+.55)))
  if(Math.hypot(x,y)<=.5 && l>BAYER[(j%8)*8+i%8]/64) cells.push(<rect x={4+i*56/12} y={4+j*56/12} width={56/12-.8} height={56/12-.8} rx=".6" fill={l>.78?'#f5d30a':'#fff'}/> )
 }
 return <svg viewBox="0 0 64 64" aria-label="Grain logo"><g class={motion?'shimmer':''}>{cells}</g><circle cx="32" cy="32" r="28" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/></svg>
}
function Brand({id}:{id:string}){const src=blobUrl(`logo:${id}`);return src?<img class="brand" src={src} alt={id}/>:<span class="brand"><Grain/></span>}
let host:HTMLDivElement|null=null,root:ShadowRoot|null=null,current:Payload|null=null,toggle:(()=>void)|null=null,refresh:(()=>void)|null=null
export function panelStatus(){return {open:root?.querySelector('.orb')?.getAttribute('aria-expanded')==='true', animation:{...animationState}}}
export function mountPanel(p:Payload){
 current=p
 if(!p.orb||!p.panel){unmountPanel();return}
 if(!host?.isConnected){
  host=document.createElement('div');host.id='livery-panel-host';document.documentElement.appendChild(host)
  host.style.cssText='position:fixed;inset:0;z-index:2147483647;pointer-events:none;isolation:isolate'
  root=host.attachShadow({mode:'closed'})
  try{const sheet=new CSSStyleSheet();sheet.replaceSync(css);root.adoptedStyleSheets=[sheet]}catch{const style=document.createElement('style');style.textContent=css;root.appendChild(style)}
  const mount=document.createElement('div');root.appendChild(mount);render(<Panel/>,mount)
 }else refresh?.()
}
export function unmountPanel(){if(root){const m=root.lastElementChild;if(m)render(null,m)}host?.remove();host=null;root=null;toggle=null;refresh=null;reservePanelBlur(false)}
export function togglePanel(){if(!current?.orb||!toggle)return false;toggle();return true}
// 24 static clipped strips for hosts that block foreignObject/data snapshots or WebGL.
async function slices(node:HTMLElement,container:HTMLElement,target:{x:number;y:number},opening:boolean){
 const r=node.getBoundingClientRect(),copies:HTMLElement[]=[],animations:Animation[]=[]
 const smooth=(x:number)=>x*x*(3-2*x),clamp=(x:number)=>Math.max(0,Math.min(1,x))
 try{for(let k=0;k<24;k++){
  const copy=node.cloneNode(true) as HTMLElement
  copy.style.cssText=`position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;pointer-events:none;clip-path:inset(${k*100/24}% 0 ${100-(k+1)*100/24}% 0);transform-origin:0 0;backdrop-filter:none;visibility:visible`
  copy.inert=true;container.appendChild(copy);copies.push(copy)
  const frames=[]
  for(let n=0;n<=36;n++){
   const u=n/36,p=opening?1-Math.pow(1-u,3):1-u*u*u,curve=clamp((1-p)*2.4),slide=smooth(clamp(((1-p)-.3)/.7)),y=(k+.5)*r.height/24
   const Y=Math.min(r.y+y+slide*(target.y-r.y),target.y),f=smooth(clamp((Y-r.y)/Math.max(1,target.y-r.y))),amt=Math.pow(f,.9)*curve
   const L=r.x+(target.x-5-r.x)*amt,R=r.right+(target.x+5-r.right)*amt,scale=Math.max(.001,(R-L)/r.width)
   frames.push({transform:`translate(${L-r.x}px,${Y-r.y-y}px) scaleX(${scale})`,opacity:smooth(clamp(p/.12))})
  }
  animations.push(copy.animate(frames,{duration:opening?560:500,fill:'both'}))
 }await Promise.all(animations.map(a=>a.finished.catch(()=>{})))}finally{animations.forEach(a=>a.cancel());copies.forEach(c=>c.remove())}
}
function Panel(){
 const [,update]=useState(0),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[tab,setTab]=useState('themes'),[q,setQ]=useState(''),[cat,setCat]=useState('All'),[notice,setNotice]=useState(''),[uploading,setUploading]=useState(false)
 const p=current!,state=p.panel!,theme=THEMES.find(t=>t.id===state.themeId)||THEMES[0]
 const panel=useRef<HTMLDivElement>(null),place=useRef<HTMLDivElement>(null),orb=useRef<HTMLButtonElement>(null),fallback=useRef<HTMLDivElement>(null),file=useRef<HTMLInputElement>(null)
 const {canvasRef,snapshot,play,invalidate}=useGenie()
 const [corner,setCorner]=useState(()=>{try{return localStorage.getItem(`livery:orb:${p.platformId}`)||'br'}catch{return 'br'}})
 const reduced=!p.motion||(!p.fullMotion&&matchMedia('(prefers-reduced-motion:reduce)').matches),key=JSON.stringify([state,tab,q,cat])
 const patch=(v:Record<string,unknown>)=>send({type:'patch',patch:v}),tweak=(k:string,v:unknown)=>patch({tweaks:{[k]:v}})
 const saveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 const pendingToggle=useRef<boolean|null>(null),targetOpen=useRef(false)
 const slide=(k:string,v:number)=>{clearTimeout(saveTimer.current);saveTimer.current=setTimeout(()=>patch({[k]:v}),150)}
 const closeOrOpen=async()=>{
  if(document.hidden||!panel.current||!orb.current||!place.current)return
  if(busy){pendingToggle.current=!(pendingToggle.current??targetOpen.current);return}
  const opening=!open,node=panel.current
  targetOpen.current=opening
  node.style.visibility='hidden'
  setBusy(true);if(opening){reservePanelBlur(true);setExtraBlur(1)}
  place.current.style.visibility='visible'
  const r=node.getBoundingClientRect(),o=orb.current.getBoundingClientRect(),target={x:o.x+25,y:o.y+25}
  try{
   if(reduced){Object.assign(animationState,{path:'reduced',direction:opening?'open':'close'});setOpen(opening);return}
   let used=false
   try{const image=await snapshot(node,key);node.style.visibility='hidden';await play({image,panel:{x:r.x,y:r.y,w:r.width,h:r.height},target,open:opening,onBeforeHide:()=>{node.style.visibility='';setOpen(opening)}});used=true}catch{}
   if(!used){animationState.path='slices';animationState.direction=opening?'open':'close';node.style.visibility='hidden';try{await slices(node,fallback.current!,target,opening)}catch(e){animationState.path=`scale: ${(e as Error).message}`;node.style.visibility='';await node.animate([{transform:opening?'scale(.02)':'scale(1)',opacity:opening?0:1},{transform:opening?'scale(1)':'scale(.02)',opacity:opening?1:0}],{duration:200}).finished.catch(()=>{})}node.style.visibility='';setOpen(opening)}
  }finally{const show=opening&&!document.hidden&&animationState.path!=="cancelled";setOpen(show);node.style.visibility='';place.current.style.visibility=show?'visible':'hidden';if(!show){reservePanelBlur(false);setExtraBlur(0);if(!document.hidden)orb.current?.focus()}else requestAnimationFrame(()=>panel.current?.querySelector<HTMLButtonElement>('button')?.focus());setBusy(false)}
 }
 refresh=()=>{invalidate();update(n=>n+1)};toggle=()=>void closeOrOpen()
 useEffect(()=>{if(busy)return;const desired=pendingToggle.current;pendingToggle.current=null;if(desired!==null&&desired!==open)void closeOrOpen()},[busy,open])
 useEffect(()=>{if(!open)return;need([`logo:${p.platformId}`,...state.apps.map(a=>`logo:${a.id}`),...state.backgrounds.map(b=>b.thumb)]);return onBlob(()=>update(n=>n+1))},[open,state.backgrounds.length,state.apps.length])
 useEffect(()=>{
  if(!open)return
  const listener=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();void closeOrOpen()}
   if(e.key==='Tab'){
    const nodes=[...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,[tabindex="0"]')].filter(n=>n.offsetParent!==null),first=nodes[0],last=nodes[nodes.length-1],focused=root?.activeElement
    if(e.shiftKey&&focused===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&focused===last){e.preventDefault();first?.focus()}
   }
  };document.addEventListener('keydown',listener,true);return()=>document.removeEventListener('keydown',listener,true)
 },[open,busy])
 useEffect(()=>{
  const visibility=()=>{if(document.hidden){pendingToggle.current=null;setOpen(false);reservePanelBlur(false);setExtraBlur(0)}update(n=>n+1)}
  const fullscreen=()=>{if(orb.current)orb.current.hidden=!!document.fullscreenElement}
  document.addEventListener('visibilitychange',visibility);document.addEventListener('fullscreenchange',fullscreen)
  return()=>{document.removeEventListener('visibilitychange',visibility);document.removeEventListener('fullscreenchange',fullscreen);clearTimeout(saveTimer.current)}
 },[])
 async function upload(f:File){
  if(uploading)return;setUploading(true);setNotice('Checking and uploading…')
  try{
   if(f.size>512*1048576)throw Error('File too large. Max 512 MB.')
   const url=URL.createObjectURL(f)
   try{
    const video=/\.(mp4|webm|mov|mkv)$/i.test(f.name),el=video?document.createElement('video'):new Image()
    const [w,h]=await new Promise<[number,number]>((resolve,reject)=>{el.onerror=()=>reject(Error('Could not read this file. Try PNG, JPG, WebP, AVIF, GIF, MP4 or WebM.'));if(el instanceof HTMLVideoElement){el.onloadedmetadata=()=>resolve([el.videoWidth,el.videoHeight]);el.preload='metadata'}else el.onload=()=>resolve([el.naturalWidth,el.naturalHeight]);el.src=url})
    if(w<2560||h<1440)throw Error(`Too small: ${w}×${h}. Upload at least 2560×1440; 3840×2160 (4K) or 7680×4320 (8K) look best.`)
    if(w/h<1.5||w/h>3.6)throw Error('Wrong shape. Use landscape between 16:10 and 32:9.')
   }finally{URL.revokeObjectURL(url)}
   const uploadId=crypto.randomUUID(),chunk=128*1024
   for(let offset=0,seq=0;offset<f.size;offset+=chunk,seq++){
    const bytes=new Uint8Array(await f.slice(offset,offset+chunk).arrayBuffer());let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000))
    const res=await request<{ok:boolean;error?:string}>('upload',{uploadId,name:f.name,seq,data:btoa(bin),done:offset+chunk>=f.size},120000);if(!res.ok)throw Error(res.error||'Upload failed')
   }setNotice('Added to your library and applied')
  }catch(e){setNotice((e as Error).message)}finally{setUploading(false)}
 }
 const left=corner.includes('l'),top=corner.includes('t'),pos={...(left?{left:'20px'}:{right:'20px'}),...(top?{top:'20px'}:{bottom:'20px'})},panelPos={...(left?{left:'16px'}:{right:'16px'}),...(top?{top:'86px'}:{bottom:'86px'})}
 function drag(e:PointerEvent){
  const button=e.currentTarget as HTMLButtonElement,start={x:e.clientX,y:e.clientY};let moved=false;button.setPointerCapture(e.pointerId)
  const move=(ev:PointerEvent)=>{if(Math.hypot(ev.clientX-start.x,ev.clientY-start.y)>8)moved=true}
  const up=(ev:PointerEvent)=>{button.removeEventListener('pointermove',move);button.removeEventListener('pointerup',up);if(!moved)return;const c=(ev.clientY<innerHeight/2?'t':'b')+(ev.clientX<innerWidth/2?'l':'r');setCorner(c);try{localStorage.setItem(`livery:orb:${p.platformId}`,c)}catch{};button.onclick=(event)=>{event.preventDefault();event.stopImmediatePropagation();button.onclick=null}}
  button.addEventListener('pointermove',move);button.addEventListener('pointerup',up)
 }
 const categories=['All',...new Set(THEMES.map(t=>t.cat))]
 return <div class={`wrap ${reduced?'reduced':''}`}>
  <canvas ref={canvasRef} class="genie" aria-hidden="true"/><div ref={fallback} class="slices" aria-hidden="true"/>
  <div ref={place} class="panel-place" style={{...panelPos,visibility:open||busy?'visible':'hidden'}} inert={!open&&!busy} aria-hidden={!open}>
   <div ref={panel} class="panel" role="dialog" aria-modal="true" aria-label="Livery quick panel">
    <div class="head"><Brand id={p.platformId}/><div><div class="title">{state.appName}</div><div class="muted small">{theme.name} · {state.apps.find(a=>a.id===p.platformId)?.surfaces||'—'} surfaces</div></div><label class="smart">✧ Smart<input type="checkbox" checked={state.smart} onChange={e=>patch({smart:e.currentTarget.checked})}/></label><button class="close" aria-label="Close panel" onClick={()=>void closeOrOpen()}>×</button></div>
    <div class="tabs" role="tablist">{['themes','backgrounds','tweaks','apps'].map(t=><button role="tab" aria-selected={tab===t} class={tab===t?'active':''} onClick={()=>setTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}</div>
    <div class="body">
     {tab==='themes'&&<div class="section"><input class="search" placeholder={`Search ${THEMES.length} themes`} aria-label="Search themes" value={q} onInput={e=>setQ(e.currentTarget.value)}/><div class="chips">{categories.map(c=><button aria-pressed={cat===c} onClick={()=>setCat(c)}>{c}</button>)}</div><div class="grid">{THEMES.filter(t=>(cat==='All'||cat===t.cat)&&t.name.toLowerCase().includes(q.toLowerCase())).map(t=><button class="theme" aria-pressed={t.id===state.themeId} onClick={()=>patch({themeId:t.id})}><div class="art" style={{background:t.wall}}><div class="glass-demo"/><span style={{position:'absolute',bottom:2,left:6,color:t.text,fontSize:9,fontFamily:FONTS[t.font]?.css}}>Aa</span></div><div class="text">{t.name}</div></button>)}</div><Sliders state={state} slide={slide}/></div>}
     {tab==='backgrounds'&&<div class="section"><button aria-pressed={state.wallpaper==='theme'} onClick={()=>patch({wallpaper:'theme'})}>Theme default</button>{['we','upload','builtin'].map(group=><section class="section"><h3>{group==='we'?'Wallpaper Engine':group==='upload'?'Your uploads':'Built-in'}</h3><div class="grid">{group==='upload'&&<button class="thumb" disabled={uploading} onClick={()=>file.current?.click()}>↑ Upload</button>}{state.backgrounds.filter(b=>b.group===group).map(b=><button class="thumb" aria-label={b.label} aria-pressed={state.wallpaper===b.id} onClick={()=>patch({wallpaper:b.id})}>{b.thumb&&blobUrl(b.thumb)&&<img src={blobUrl(b.thumb)} alt=""/>}<span>{b.label}</span>{b.badge&&<span class="badge">{b.badge}</span>}</button>)}</div>{group==='we'&&!state.weImported&&<p class="hint">No downloaded wallpapers. Subscribe in Steam Workshop and they will appear here.</p>}</section>)}<button aria-pressed={state.wallpaper==='desktop'} onClick={()=>patch({wallpaper:'desktop'})}>Desktop acrylic</button><input ref={file} hidden type="file" accept=".png,.jpg,.jpeg,.webp,.avif,.gif,.mp4,.webm,.mov,.mkv" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void upload(f)}}/></div>}
     {tab==='tweaks'&&<div class="section"><div class="toggles">{[['zen','Zen'],['hideUpgrade','Hide upsells'],['hideDisclaimer','Hide disclaimer'],['hideModelPicker','Hide model picker'],['taskPanel','Task panel'],['grain','Grain'],['scanlines','Scanlines'],['vignette','Vignette'],['glow','Glow']].map(([k,label])=><button aria-pressed={!!state.tweaks[k]} onClick={()=>tweak(k,!state.tweaks[k])}>{label}</button>)}</div><div class="tweak-row">{[['sidebar',['show','auto','hidden']],['chatWidth',['narrow','normal','wide','full']],['density',['comfortable','compact']],['composer',['docked','floating']],['bubble',['accent','glass','outline','none']]].map(([k,values])=><label class="small">{k}<select aria-label={k as string} value={String(state.tweaks[k as string])} onChange={e=>tweak(k as string,e.currentTarget.value)}>{(values as string[]).map(v=><option value={v}>{v}</option>)}</select></label>)}</div><label>Font<select aria-label="Font" value={String(state.tweaks.font)} onChange={e=>tweak('font',e.currentTarget.value)}><option value="theme">Theme font</option>{Object.entries(FONTS).map(([id,f])=><option value={id}>{f.label}</option>)}</select></label><div class="accents">{['theme','#F5D30A','#ffffff','#ff2a6d','#00e6a7','#18c8ff','#bd93f9','#ff9100'].map(c=><button aria-label={`Accent ${c}`} aria-pressed={state.tweaks.accent===c} style={{background:c==='theme'?theme.accent:c}} onClick={()=>tweak('accent',c)}/>)}</div><Sliders state={state} slide={slide}/></div>}
     {tab==='apps'&&<div>{state.apps.map(a=><div class="app"><Brand id={a.id}/><div><div>{a.name}</div><div class="small muted">{a.status==='styled'?`${a.surfaces} surfaces`:a.status}</div></div><input class="toggle" aria-label={`Style ${a.name}`} type="checkbox" checked={a.enabled} onChange={e=>patch({app:{id:a.id,enabled:e.currentTarget.checked}})}/></div>)}</div>}
    </div>
    {notice&&<div class="notice" role="status">{notice}</div>}
    <footer class="footer"><button onClick={()=>send({type:'open-studio'})} aria-label="Open Livery Studio"><Grain/>Livery</button></footer>
   </div>
  </div>
  <button ref={orb} class="orb" style={pos} aria-label="Open Livery quick panel" aria-expanded={open} onPointerDown={drag} onPointerEnter={()=>{if(panel.current&&!reduced)void snapshot(panel.current,key).catch(()=>{})}} onClick={()=>void closeOrOpen()}><Grain motion={p.motion&&!document.hidden}/></button>
 </div>
}
function Sliders({state,slide}:{state:NonNullable<Payload['panel']>;slide:(k:string,n:number)=>void}){return <div class="sliders">{[['glass',95,'%'],['blur',36,'px'],['dim',80,'%']].map(([key,max,unit])=><label>{key}<output>{state[key as 'glass'|'blur'|'dim']}{unit}</output><input key={`${key}:${state[key as 'glass'|'blur'|'dim']}`} type="range" aria-label={String(key)} min="0" max={max} defaultValue={state[key as 'glass'|'blur'|'dim']} onInput={e=>{const n=Number(e.currentTarget.value);e.currentTarget.previousElementSibling!.textContent=`${n}${unit}`;slide(String(key),n)}}/></label>)}</div>}
