import {baseLogos,registryMarks,LogoRow} from './RegistryMarks';
import React, { useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ArrowLeft, ArrowRight, Plus, Trash2 } from 'lucide-react';

const colors = { Forest: '#062117', Ocean: '#103654', Teal: '#034940', Slate: '#283547' };
const originals = ['Agriculture', 'Municipality', 'Bag-ong Silago'];
export type Appearance = {
  logos: { name: string; src: string }[];
  color: keyof typeof colors;
  size: number;
  square: boolean;
};
const defaults: Appearance = {
  logos: originals.map((name,i) => ({ name, src: baseLogos[i] })),
  color: 'Forest', size: 40, square: false
};
export function sidebarColor(value?: Appearance) {
  return colors[value?.color ?? 'Forest'] || colors.Forest;
}
export function RegistryLogos({value=defaults,compact=false,preview=false}:{value?:Appearance;compact?:boolean;preview?:boolean}){
  const {landingPageConfig}=useApp();
  const logos=registryMarks(preview?value.logos.map(l=>l.src):landingPageConfig.publicLogos);
  return <LogoRow logos={logos}
    size={compact?28:Math.min(value.size||40,Math.floor(210/Math.max(logos.length,1))-5)}
    className={compact?'hidden sm:flex shrink-0':''}/>;
}

export function InterfaceEditor() {
  const { municipalBranding, updateMunicipalBranding, flushAdminSettings,landingPageConfig,updateLandingPageConfig } = useApp();
  const [draft,set] = useState<Appearance | null>(null);
  const current = draft ?? {...defaults,...municipalBranding.appearance,logos:registryMarks(landingPageConfig.publicLogos).map((src,i)=>({src,name:originals[baseLogos.indexOf(src)]||'Logo '+(i+1)}))};
  const replaceIndex = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [message,notify] = useState('');
  const [busy,lock] = useState(false);
  function change(patch: Partial<Appearance>) {
    set({...current,...patch});
    notify('Preview only. Save to publish the shared logos.');
  }
  function move(i:number, step:number) {
    const logos = [...current.logos];
    logos.splice(i+step,0,...logos.splice(i,1));
    change({logos});
  }
  async function add(image: File) {
    const index=replaceIndex.current;
    if (!['image/png','image/jpeg','image/webp'].includes(image.type) || image.size > 5242880)
      return notify('Choose a PNG, JPEG or WebP image up to 5 MB.');
    lock(true);
    try {
      const bitmap = await createImageBitmap(image);
      const canvas = document.createElement('canvas');
      const ratio = Math.min(1,180/Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height = Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const src = canvas.toDataURL('image/webp',0.88);
      if(current.logos.some((l,i)=>i!==index && l.src===src)) return notify('That logo is already in the list.');
      const logos=[...current.logos];
      logos[index ?? logos.length]={name:image.name.slice(0,60),src};
      change({logos});
    } catch { notify('Could not read this image. Choose another file.'); }
    finally { lock(false); }
  }
  async function save() {
    lock(true);
    try {
      const publicLogos=registryMarks(current.logos.map(l=>l.src));
      if(JSON.stringify(publicLogos)!==JSON.stringify(registryMarks(landingPageConfig.publicLogos))) updateLandingPageConfig({publicLogos});
      updateMunicipalBranding({appearance:{...current,logos:[]}});
      notify(await flushAdminSettings() ? 'Interface saved.' : 'Saved on this device. Cloud sync pending.');
      set(null);
    } catch { notify('Save failed. Try again.'); }
    finally { lock(false); }
  }
  const button = 'rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40';
  return <fieldset disabled={busy} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-5 text-sm">
    <div><h2 className="font-bold text-lg text-slate-900">Logos &amp; Interface</h2>
      <p className="text-slate-600">These logos appear on the landing page, in staff workspaces and on reports using shared logos.</p></div>
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <div className="flex justify-between items-center"><strong>Registry logos ({current.logos.length}/5)</strong>
          <input ref={file} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void add(f);}}/>
          <button type="button" disabled={current.logos.length>=5} className={button} onClick={()=>{replaceIndex.current=null;file.current?.click()}}><Plus className="inline w-4 h-4"/> Add logo</button></div>
        <p className="text-xs text-slate-600">PNG, JPEG or WebP up to 5 MB each. Customize report headers in Print Official Reports.</p>
        {current.logos.map((logo,i)=><div key={i} className="flex flex-wrap items-center gap-1 border-b border-slate-100 pb-2">
          <RegistryLogos preview value={{...current,logos:[logo],size:32}}/>
          <span className="flex-1 truncate">{logo.name}</span>
          <button type="button" className={button} aria-label={'Replace '+logo.name} onClick={()=>{replaceIndex.current=i;file.current?.click()}}>Replace</button>
          {[-1,1].map(step=><button type="button" className="p-2 disabled:opacity-25" key={step} disabled={!current.logos[i+step]} aria-label={'Move '+logo.name+(step<0?' left':' right')} onClick={()=>move(i,step)}>{step<0?<ArrowLeft size={16}/>:<ArrowRight size={16}/>}</button>)}
          <button type="button" className="p-2 text-red-700" aria-label={'Delete '+logo.name} title="Delete logo" onClick={()=>change({logos:current.logos.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button>
        </div>)}
        <div className="flex flex-wrap gap-3">{(Object.keys(colors) as Appearance['color'][]).map(color=><button type="button" key={color} aria-pressed={current.color===color} className={button+' aria-pressed:ring-2 ring-emerald-600'} onClick={()=>change({color})}><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{background:colors[color]}}/>{color}</button>)}</div>
        <div className="flex flex-wrap gap-3"><label>Logo size <select className={button} value={current.size} onChange={e=>change({size:Number(e.target.value)})}>{[28,36,40,48].map(n=><option key={n} value={n}>{n} px</option>)}</select></label>
        </div>
      </div>
      <div className="space-y-3"><strong>Live preview</strong>
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="flex items-center gap-3 p-4 font-bold"><RegistryLogos preview value={current} compact/>{municipalBranding.municipalityName}</div>
          <div className="p-5 text-white space-y-3" style={{background:sidebarColor(current)}}><RegistryLogos preview value={current}/>
            <div><b>{municipalBranding.registryTitle}</b><p className="text-xs">{municipalBranding.officeName}</p></div>
            <div className="rounded-md bg-white/15 p-2">Dashboard</div><div className="px-2">Rice Farm Records</div>
          </div>
        </div><p className="text-xs text-slate-600">Logos shrink automatically to fit the sidebar.</p>
      </div>
    </div>
    <div className="flex flex-wrap gap-3 items-center"><button type="button" className="rounded-md bg-emerald-800 text-white font-semibold px-4 py-2 disabled:opacity-50" disabled={!draft} onClick={save}>Save interface</button>
      <button type="button" className={button} onClick={()=>change(defaults)}>Restore defaults</button>
      {draft && <button type="button" className={button} onClick={()=>{set(null);notify('');}}>Discard changes</button>}
      <span role="status" className="text-xs">{message}</span>
    </div>
  </fieldset>;
}
