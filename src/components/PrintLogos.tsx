import React, {createContext, useContext, useRef, useState} from 'react';
import {useApp} from '../context/AppContext';
import {LogoRow, publicImage, registryMarks} from './RegistryMarks';
import type {PrintLogo} from '../data/registryPreferences';

type LogoState = {
  items: PrintLogo[];
  shared: PrintLogo[];
  draft: PrintLogo[] | null | undefined;
  change: (list:PrintLogo[] | null | undefined) => void;
};

const LogoContext = createContext<LogoState | null>(null);

export function PrintLogoProvider({children}:{children:React.ReactNode}) {
  const {landingPageConfig,registryPreferences} = useApp();
  // undefined leaves the saved setting intact, null follows the shared logos,
  // and an empty array intentionally prints a header without logos.
  const [draft,change] = useState<PrintLogo[] | null | undefined>(undefined);
  const shared = registryMarks(landingPageConfig.publicLogos).map((src,i)=>({
    src, name:'Shared logo '+(i+1), visible:true
  }));
  const list = draft === undefined ? registryPreferences.printLogos : draft;
  const items = Array.isArray(list) ? list.filter(l=>l && typeof l.src==='string' && publicImage(l.src)) : shared;
  return <LogoContext.Provider value={{items,shared,draft,change}}>{children}</LogoContext.Provider>;
}

export function ReportMarks() {
  const state=useContext(LogoContext);
  const {landingPageConfig}=useApp();

  if(!state)return <LogoRow logos={landingPageConfig.publicLogos} limit={Infinity} className="mb-2 justify-center"/>;
  const logos=state.items.filter(l=>l.visible);
  if(!logos.length)return null;
  const pad=Math.max(...logos.map(l=>Math.abs(l.x??0)));
  return <div style={{display:'flex',justifyContent:'center',alignItems:'center',flexWrap:'wrap',paddingInline:pad,marginBottom:8,rowGap:4}}>
    {logos.map(({src,name,size=28,x=0,y=0,gap=8},i)=>
      <span key={src} style={{display:'block',flexShrink:0,paddingBlock:Math.min(32,Math.max(0,Math.abs(y)-8)),marginRight:i===logos.length-1?0:gap}}>
        <img src={src} referrerPolicy="no-referrer" alt={name} style={{display:'block',width:size,height:size,maxWidth:'none',maxHeight:'none',objectFit:'contain',borderRadius:'50%',position:'relative',left:x,top:y}}/>
      </span>)}
  </div>;
}

const controls=[
  ['size','Size',18,104,28],['x','Left / right',-60,60,0],
  ['y','Up / down',-32,32,0],['gap','Gap after',0,100,8]
] as const;

export function PrintLogoControls() {
  const {items,shared,draft,change}=useContext(LogoContext)!;
  const {currentUser,saveRegistryPreferences,registryPreferences}=useApp();
  const [open,toggle]=useState(false);
  const [busy,lock]=useState(false);
  const [message,notify]=useState('');
  const picker=useRef<HTMLInputElement>(null);
  const target=useRef<number|null>(null);
  const count=items.filter(l=>l.visible).length;
  const admin=currentUser?.role==='Central Admin';
  const unused=shared.filter(l=>!items.some(item=>item.src===l.src));
  const button='rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-emerald-50 disabled:opacity-40';
  function update(next:LogoState['draft']) {
    change(next);
    notify(next===undefined?'Saved layout restored.':'Preview updated. Changes apply to this report session.');
  }
  function move(i:number,offset:number) {
    const list=items.slice();
    list.splice(i+offset,0,...list.splice(i,1));
    update(list);
  }
  function pick(i:number|null) {
    target.current=i;
    picker.current?.click();
  }
  async function upload(file:File) {
    if(!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>5242880)
      return notify('Select a PNG, JPEG or WebP file up to 5 MB.');
    lock(true);
    try {
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement('canvas');
      const ratio=Math.min(1,240/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const src=canvas.toDataURL('image/webp',0.92);
      const index=target.current??items.length;
      if(items.some((l,i)=>i!==index && l.src===src)) return notify('This logo is already listed.');
      const next=items.slice();
      next[index]={...items[index],src,name:file.name.slice(0,64),visible:items[index]?.visible??true};
      update(next);
    }catch{notify('Could not read this image. Please select another file.')}
    finally{lock(false)}
  }
  async function save() {
    if(!admin || draft===undefined)return;
    lock(true);
    try {
      const synced=await saveRegistryPreferences({printLogos:draft});
      change(undefined);
      notify(synced?'Print logos saved for all official reports.':'Saved on this device. Cloud sync pending.');
    }catch{notify('Unable to save. Try again.')}
    finally{lock(false)}
  }
  return <section className="no-print rounded-xl bg-white border border-slate-200 text-sm text-slate-800">
    <div className="flex flex-wrap gap-3 items-center px-4 py-3">
      <button type="button" className="rounded-lg bg-emerald-800 text-white px-4 py-2 font-bold" aria-expanded={open} onClick={()=>toggle(!open)}>Print logos</button>
      <span aria-live="polite">{count} of {items.length} shown</span>
      <LogoRow logos={items.filter(l=>l.visible).map(l=>l.src)} size={32} limit={Infinity}/>
      <span className="ml-auto text-xs text-slate-600">{draft!==undefined?'Session changes':registryPreferences.printLogos==null?'Using shared logos':'Saved print layout'}</span>
    </div>
    {open && <fieldset disabled={busy} className="space-y-3 border-t p-4 min-w-0">
      <p>Choose which logos appear in print, PDF and preview-based Word and Excel exports. The sidebar and public page stay unchanged.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" hidden ref={picker} accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f)}}/>
        <button type="button" className={button} onClick={()=>pick(null)}>+ Add logo</button>
        <button type="button" className={button} onClick={()=>update(items.map(l=>({...l,visible:true})))}>Show all</button>
        <button type="button" className={button} onClick={()=>update(items.map(l=>({...l,visible:false})))}>Hide all</button>
        <button type="button" className={button} onClick={()=>update(null)}>Use shared logos</button>
      </div>
      <div className="sticky top-0 bg-white z-10 py-2 border-b"><ReportMarks/></div>
      {items.map((logo,i)=><div key={logo.src} className="flex flex-wrap items-center gap-2 border-b pb-2">
        <label className="flex items-center gap-3 flex-1 min-w-36 cursor-pointer">
          <input type="checkbox" checked={logo.visible} onChange={e=>update(items.map((l,j)=>i===j?{...l,visible:e.target.checked}:l))}/>
          <LogoRow logos={[logo.src]} size={42}/>
          <span className="truncate">{logo.name}</span>
        </label>
        <button className={button} type="button" disabled={!i} onClick={()=>move(i,-1)}>Left</button>
        <button className={button} type="button" disabled={i===items.length-1} onClick={()=>move(i,1)}>Right</button>
        <button className={button} type="button" onClick={()=>pick(i)}>Replace</button>
        <button className={button+' text-red-700'} type="button" onClick={()=>update(items.filter((_,j)=>i!==j))}>Delete</button>
        <div className="w-full grid grid-cols-2 lg:grid-cols-5 gap-3 items-center">
          {controls.map(([key,label,min,max,initial])=><label key={key} className="text-xs font-medium">
            {label} <output>{logo[key]??initial} px</output>
            <input type="range" aria-label={logo.name+' '+label} className="block w-full accent-emerald-700"
              min={min} max={max} value={logo[key]??initial} onChange={e=>update(items.map((l,j)=>i===j?{...l,[key]:Number(e.target.value)}:l))}/>
          </label>)}
          <button className={button} type="button" onClick={()=>update(items.map((l,j)=>j===i?{...l,size:28,x:0,y:0,gap:8}:l))}>Reset position &amp; size</button>
        </div>
      </div>)}
      {unused.length>0 && <div className="flex flex-wrap items-center gap-2">Add from shared logos
        {unused.map(l=><button type="button" key={l.src} className={button} aria-label={'Add '+l.name} onClick={()=>update([...items,l])}><LogoRow logos={[l.src]} size={32}/></button>)}
      </div>}
      <div className="flex flex-wrap gap-3 items-center">
        {admin && <button type="button" className="rounded-lg px-3 py-2 bg-emerald-800 text-white font-bold disabled:opacity-40" disabled={draft===undefined} onClick={save}>Save for all reports</button>}
        <button className={button} type="button" onClick={()=>update(undefined)} disabled={draft===undefined}>Discard changes</button>
        <span role="status" className="text-xs">{message}</span>
      </div>
    </fieldset>}
  </section>;
}

