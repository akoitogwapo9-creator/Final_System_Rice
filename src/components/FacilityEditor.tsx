import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import type {Facility} from '../data/registryPreferences';

type Props = {
  items: Facility[];
  selected: number;
  center: L.LatLng;
  tiles: string;
  close: () => void;
  save: (items: Facility[], focus?: Facility) => Promise<void>;
};

function LocationPicker({initial,tiles}:{initial:Facility;tiles:string}) {
  const host=useRef<HTMLDivElement>(null);
  const lat=useRef<HTMLInputElement>(null);
  const lng=useRef<HTMLInputElement>(null);
  const move=useRef(()=>{});
  useEffect(()=>{
    const map=L.map(host.current!).setView([initial.lat,initial.lng],16);
    L.tileLayer(tiles,{maxZoom:19,attribution:'Tiles &copy; Esri'}).addTo(map);
    const icon=L.divIcon({className:'',iconSize:[22,22],html:'<div style="width:22px;height:22px;border-radius:50%;background:#e11d48;border:4px solid white;box-shadow:0 0 0 2px #881337"></div>'});
    const pin=L.marker(map.getCenter(),{icon,draggable:true}).addTo(map);
    function place(point:L.LatLng){
      const p=point.wrap();
      pin.setLatLng(point);
      lat.current!.value=p.lat.toFixed(7);
      lng.current!.value=p.lng.toFixed(7);
    }
    map.on('click',e=>place(e.latlng));
    pin.on('dragend',()=>place(pin.getLatLng()));
    move.current=()=>{
      if(!lat.current?.validity.valid || !lng.current?.validity.valid)return;
      pin.setLatLng([lat.current.valueAsNumber,lng.current.valueAsNumber]);
      map.panTo(pin.getLatLng());
    };
    const observer=new ResizeObserver(()=>map.invalidateSize());
    observer.observe(host.current!);
    return ()=>{observer.disconnect();map.remove()};
  },[initial,tiles]);
  return <>
    <p className="text-xs text-slate-600">Click the map or drag the red pin to relocate. You can also enter GPS coordinates.</p>
    <div ref={host} className="h-60 rounded-lg"/>
    <div className="grid grid-cols-2 gap-3">
      <label>Latitude<input ref={lat} name="lat" required type="number" step="any" min="-85" max="85" defaultValue={initial.lat} onChange={()=>move.current()}/></label>
      <label>Longitude<input ref={lng} name="lng" required type="number" step="any" min="-180" max="180" defaultValue={initial.lng} onChange={()=>move.current()}/></label>
    </div>
  </>;
}

export function FacilityEditor({items,selected,center,tiles,close,save}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [index,select]=useState(selected);
  const [busy,lock]=useState(false);
  const [error,report]=useState('');
  const [blank]=useState({name:'',desc:'',type:'facility',lat:+center.lat.toFixed(7),lng:+center.wrap().lng.toFixed(7)});
  const item=items[index]??blank;
  useEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    return ()=>d.close();
  },[]);
  async function commit(next?:Facility){
    if(busy)return;
    if(!next && !window.confirm('Delete "'+item.name+'" from the map for everyone?'))return;
    lock(true);
    try{
      const list=items.slice();
      if(next)list[index]=next;
      else list.splice(index,1);
      await save(list,next);
    }catch{report('Unable to confirm save. Check your connection and try again.');lock(false)}
  }
  return <dialog ref={dialog} aria-label="MAO Facilities & Landmarks" onCancel={e=>{e.preventDefault();if(!busy)close()}}
    className="m-auto w-[min(94vw,560px)] max-h-[92dvh] overflow-auto rounded-2xl bg-white p-5 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/60">
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex justify-between items-center gap-3">
        <h2 className="font-bold text-lg">MAO Facilities &amp; Landmarks</h2>
        <button type="button" onClick={close}>Close</button>
      </div>
      {index<0 ? <>
        <button className="rounded-lg bg-emerald-800 p-3 text-white w-full font-semibold" onClick={()=>select(items.length)}>+ Add landmark</button>
        {items.map((f,i)=><button key={i} className="flex justify-between w-full gap-3 text-left border-b pb-3" onClick={()=>select(i)}>
          <span className="break-all">{f.name}<small className="block text-slate-500">{f.lat}, {f.lng}</small></span>
          <span className="text-emerald-800 shrink-0">Edit / Relocate</span>
        </button>)}
      </> : <form className="space-y-3 [&_input]:w-full [&_input]:border [&_input]:rounded-lg [&_input]:p-2" onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        const name=String(data.get('name')).trim();
        if(!name)return report('Enter a landmark name.');
        void commit({...item,name,desc:String(data.get('desc')).trim(),lat:Number(data.get('lat')),lng:Number(data.get('lng'))});
      }}>
        <label className="block">Landmark name<input name="name" required maxLength={80} defaultValue={item.name}/></label>
        <label className="block">Description<input name="desc" maxLength={300} defaultValue={item.desc}/></label>
        <LocationPicker initial={item} tiles={tiles}/>
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        <div className="flex gap-4 items-center">
          {items[index]&&<button type="button" className="text-red-700" onClick={()=>commit()}>Delete</button>}
          <button type="button" className="ml-auto" onClick={()=>{select(-1);report('')}}>Cancel</button>
          <button className="bg-emerald-800 text-white rounded-lg px-4 py-2 font-semibold">{busy?'Saving...':'Save landmark'}</button>
        </div>
      </form>}
    </fieldset>
  </dialog>
}
