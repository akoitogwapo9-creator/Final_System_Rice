import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

export function useReview(initial:boolean) {
  const [status,setStatus] = useState(initial?'admin':'checking');
  const [busy,setBusy] = useState(false);
  async function check(request=false) {
    if(initial) return;
    setBusy(true);
    try {
      const {data,error}=await supabase.rpc('registry_password_review',{request_change:request});
      setStatus(error?'error':data);
    } catch { setStatus('error'); }
    finally {setBusy(false);}
  }
  useEffect(()=>{
    if(initial) return;
    void check();
    const timer=setInterval(()=>{if(!document.hidden) void check()},15000);
    return ()=>clearInterval(timer);
  },[initial]);
  const allowed=status==='approved'||status==='admin';
  const pending=status==='pending';
  const panel=status==='admin'?null:(
    <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950" role="status">
      <strong>{status==='approved'?'Approved for one password change':pending?'Waiting for Central Admin':status==='checking'?'Checking approval…':status==='error'?'Unable to check approval':status==='rejected'?'Request declined':'Admin verification required'}</strong>
      <p className="text-xs">{allowed?'Complete the change within 15 minutes of approval.':pending?'Your request is valid for 24 hours. You can leave this screen and return after approval.':'Request approval before entering a new password. The admin verifies your identity and cannot see your password.'}</p>
      {!allowed && status!=='checking' && <button type="button" disabled={busy} onClick={()=>check(!pending && status!=='error')} className="rounded bg-emerald-900 px-3 py-2 font-semibold text-white disabled:opacity-50">
        {pending || status==='error'?'Check status':'Request admin approval'}</button>}
    </div>
  );
  return {allowed,panel};
}

type RequestRow = { request_id:string; officer_name:string; username:string; requested_at:string };
export function PasswordReviews(){
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function refresh(){
    const {data,error}=await supabase.rpc('registry_pending_password_reviews');
    if(error) { setMessage('Cannot load password requests. Refresh to retry.'); return; }
    setRows(data || []);
  }
  useEffect(()=>{void refresh();const timer=setInterval(()=>{if(!document.hidden) void refresh()},20000);return ()=>clearInterval(timer)},[]);
  async function decide(row:RequestRow,approve:boolean){
    if(approve && !window.confirm('Have you verified the identity of '+row.officer_name+' (@'+row.username+')? Approve one password change for 15 minutes?'))return;
    setBusy(true);
    try {
      const {error}=await supabase.rpc('registry_decide_password_review',{ticket:row.request_id,approve});
      setMessage(error?'Unable to process this request. Check the list again.':approve?'Approved for 15 minutes.':'Request declined.');
      await refresh();
    } finally {setBusy(false);}
  }
  return <section className="rounded-lg border border-slate-200 bg-white px-5 py-4 text-sm">
    <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-slate-900">Password change requests ({rows.length})</h2>
      <button type="button" onClick={()=>{setMessage('');void refresh()}} className="font-semibold text-emerald-800">Refresh</button></div>
    {message && <p role="status" className="mt-2">{message}</p>}
    {rows.length>0 && <p className="mt-1 text-xs text-slate-600">Verify the officer’s identity using a trusted contact before approving.</p>}
    {rows.map(row=><div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3" key={row.request_id}>
      <div className="mr-auto"><strong>{row.officer_name}</strong> · @{row.username}<p className="text-xs text-slate-500">{new Date(row.requested_at).toLocaleString('en-PH')}</p></div>
      <button type="button" disabled={busy} onClick={()=>decide(row,false)} className="rounded border px-3 py-2 text-red-800">Decline</button>
      <button type="button" disabled={busy} onClick={()=>decide(row,true)} className="rounded bg-emerald-800 px-3 py-2 text-white">Approve</button>
    </div>)}
  </section>
}
