import React, { useState } from 'react';
import { BARANGAYS, getBarangayLabel, getBarangayZone } from '../data/barangays';
import { useApp } from '../context/AppContext';
import { EditBarangayDialog } from './EditBarangayDialog';

export {baseLogos,publicImage,LogoRow} from './RegistryMarks';
export function LandingBarangays() {
  const {barangayProfiles}=useApp();
  const [selected,select]=useState(BARANGAYS[0].name);
  const [editing,edit]=useState(false);
  const [message,notify]=useState('');
  const b=BARANGAYS.find(item=>item.name===selected)!;
  return <section className="space-y-2 border-t border-slate-200 pt-4">
    <h3 className="font-bold text-sm">Barangay directory</h3>
    <p className="text-xs text-slate-600">Saving a barangay updates the registry and public directory. Contact details and coordinates stay private.</p>
    <div className="flex flex-wrap gap-3 items-center">
      <select aria-label="Choose barangay" className="rounded-md border border-slate-300 p-2 text-sm" value={selected} onChange={e=>{select(e.target.value);notify('')}}>
        {BARANGAYS.map(item=><option key={item.name} value={item.name}>{getBarangayLabel(item.name,barangayProfiles)}</option>)}
      </select>
      <span className="text-sm">{getBarangayZone(selected,barangayProfiles)}</span>
      <button type="button" className="rounded-md border border-emerald-700 text-emerald-800 text-sm font-bold px-3 py-2" onClick={()=>edit(true)}>Edit barangay</button>
    </div>
    <p role="status" className="text-sm">{message}</p>
    {editing&&<EditBarangayDialog barangay={{...b,...barangayProfiles[selected]?.details}} onClose={()=>edit(false)} onSave={(_,synced)=>{edit(false);notify(synced?'Barangay saved.':'Saved locally. Public update pending sync.')}}/>}
  </section>
}