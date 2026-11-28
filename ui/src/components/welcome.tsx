import { useState } from 'react'
import { useStore } from '@/store'
import { api } from '@/lib/engine'
import { THEMES } from '@/themes'
import { BrandLogo } from '@/logos'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

export function Welcome(){
 const s=useStore(),[step,setStep]=useState(0),[busy,setBusy]=useState(false)
 if(!s.online||s.settings.firstRunDone)return null
 return <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm"><section role="dialog" aria-modal="true" aria-label="Welcome to Livery" className="glass flex w-[560px] max-w-[90vw] flex-col gap-5 rounded-3xl bg-neutral-950 p-8">
  <p className="text-xs uppercase tracking-widest text-[#F5D30A]">Welcome to Livery · {step+1} of 3</p>
  <h2 className="text-2xl font-semibold">{['We found these AI apps','Your wallpaper library','Pick a theme'][step]}</h2>
  {step===0&&<div className="grid grid-cols-2 gap-3">{s.apps.filter(a=>a.installed||a.running).map(a=><div className="flex items-center gap-3 text-sm"><BrandLogo id={a.id} size={18}/>{a.name}</div>)}</div>}
  {step===1&&<p className="text-sm text-white/65">{s.we.emptyNotice||`${s.we.stats?.ready||0} wallpapers ready. ${s.we.staleNotice||''}`}</p>}
  {step===2&&<select aria-label="Welcome theme" value={s.themeId} onChange={e=>s.setTheme(e.target.value)} className="rounded-xl border border-white/20 bg-neutral-900 p-3">{THEMES.map(t=><option value={t.id}>{t.name}</option>)}</select>}
  <Button disabled={busy} onClick={async()=>{if(step===0){setBusy(true);try{await api('/api/we/scan','POST',{});await s.refresh();setStep(1)}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}else if(step===1)setStep(2);else s.patch({settings:{firstRunDone:true}})}}>{busy?'Importing your Wallpaper Engine library…':step===2?'Start Livery':'Continue'}</Button>
 </section></div>
}
