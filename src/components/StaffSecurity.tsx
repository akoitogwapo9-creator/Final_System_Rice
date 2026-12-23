import {useEffect,useState} from 'react';
import {supabase,googleEnabled} from '../supabase';

export function GoogleLogin(){
  const [enabled,setEnabled]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{void googleEnabled().then(setEnabled)},[]);
  if(!enabled)return null;
  return <><button type="button" className="gov-btn w-full mt-2" onClick={async()=>{
    const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/?login=1'}});
    if(error)setFailed(true);
  }}>Continue with Google · linked staff only</button>{failed&&<p role="alert">Google sign-in unavailable.</p>}</>;
}

export async function pendingFactor(){
  const {data,error}=await supabase.auth.mfa.listFactors();
  if(error)throw error;
  if(!data.totp.length)return '';
  const level=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if(level.error)throw level.error;
  return level.data.currentLevel==='aal2'?'':data.totp[0].id;
}

export function StaffSecurity({factor=''}:{factor?:string}){
  const [id,setId]=useState(factor);
  const [qr,setQr]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [active,setActive]=useState(false);
  useEffect(()=>{if(!factor)void supabase.auth.mfa.listFactors().then(({data})=>setActive(!!data?.totp.length))},[factor]);
  async function run(fn:()=>Promise<void>){
    setBusy(true);setError('');
    try{await fn()}catch{setError('Could not verify authenticator. Check your code and device time or contact the administrator.')}
    finally{setBusy(false)}
  }
  return <section className="bg-white text-slate-900 rounded-xl max-w-lg mx-auto p-6 my-6 space-y-3">
    <h2 className="font-bold">Google Authenticator</h2>
    {active?<p>Authenticator active</p>:!id?<button className="gov-btn" onClick={()=>run(async()=>{
      const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',issuer:'Silago Rice Registry'});
      if(error)throw error;
      setId(data.id);setQr(data.totp.qr_code);
    })} disabled={busy}>Set up on my phone</button>:<form className="space-y-3" onSubmit={e=>{
      e.preventDefault();
      const code=String(new FormData(e.currentTarget).get('code'));
      void run(async()=>{
        const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:id,code});
        if(error)throw error;
        location.reload();
      });
    }}>
      {qr&&<><p>Scan privately in your authenticator. Keep your phone available for future sign-ins.</p><img className="w-48" alt="Private authenticator setup" src={qr}/></>}
      <label>Six-digit code<input required pattern="[0-9]{6}" name="code" autoComplete="one-time-code" inputMode="numeric" className="border rounded p-2 block"/></label>
      <button disabled={busy} className="gov-btn gov-btn-primary">Verify</button>
    </form>}
    {factor&&<button onClick={()=>void supabase.auth.signOut({scope:'local'}).then(()=>location.reload())}>Cancel and sign out</button>}
    {error&&<p role="alert">{error}</p>}
  </section>
}