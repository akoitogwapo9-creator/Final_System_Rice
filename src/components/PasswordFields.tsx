import { useReview } from './PasswordReviews';
import { useId, useState, useRef, useEffect } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { passwordChecks, passwordAllowed } from '../utils/passwordPolicy';

export function usePasswordFields(username = '', email = '') {
  const ref = useRef<HTMLDivElement>(null);
  const [valid, setValid] = useState(false);
  function read() {
    const field = (name: string) => ref.current?.querySelector<HTMLInputElement>('[data-secret="'+name+'"]')?.value ?? '';
    const next = field('new');
    const repeat = field('repeat');
    if (!passwordAllowed(next, repeat, username, email)) return null;
    return {current:field('current'), next, repeat};
  }
  function clear() {
    ref.current?.querySelectorAll<HTMLInputElement>('input').forEach(el => el.value = '');
    ref.current?.querySelector('input')?.dispatchEvent(new Event('input',{bubbles:true}));
    setValid(false);
  }
  return {ref, valid, setValid, username, email, read, clear};
}

function Secret({name,label}: {name:string;label:string}) {
  const [visible,toggle] = useState(false);
  const id = useId();
  return <div className="min-w-0">
    <label htmlFor={id} className="text-xs font-semibold text-slate-700">{label} *</label>
    <div className="relative mt-1">
      <input id={id} data-secret={name} required autoComplete={name==='current'?'current-password':'new-password'}
        type={visible?'text':'password'} className="w-full rounded-md border border-slate-300 py-2 pl-3 pr-11 text-sm focus:ring-2 focus:ring-emerald-600"/>
      <button type="button" aria-label={(visible?'Hide ':'Show ')+label} aria-pressed={visible} onClick={()=>toggle(!visible)}
        className="absolute inset-y-0 right-0 px-3 text-slate-600">{visible?<EyeOff size={16}/>:<Eye size={16}/>}</button>
    </div>
  </div>;
}

export function PasswordFields({fields, current=false, initial=false}: {fields: ReturnType<typeof usePasswordFields>; current?:boolean; initial?:boolean}) {
  const {ref, username,email,setValid}=fields;
  const review = useReview(initial);
  const [checks, setChecks]=useState(()=>passwordChecks(''));
  const [match,setMatch]=useState<boolean|null>(null);
  function validate() {
    const get = (key:string) => ref.current?.querySelector<HTMLInputElement>('[data-secret="'+key+'"]')?.value || '';
    const value=get('new'), repeat=get('repeat');
    setChecks(passwordChecks(value,username,email));
    setMatch(repeat ? value===repeat : null);
    setValid(review.allowed && (!current || !!get('current')) && passwordAllowed(value,repeat,username,email));
  }
  useEffect(()=>{validate();return ()=>setValid(false)},[username,email,review.allowed]);
  const score=checks.filter(([,ok])=>ok).length;
  const strong=score===checks.length;
  if (!review.allowed) return review.panel;
  return <div ref={ref} onInput={validate} className="col-span-full space-y-3">
    {review.panel}
    {current && <Secret name="current" label="Current Password"/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Secret name="new" label={initial?'Initial Password':'New Password'}/>
      <Secret name="repeat" label="Confirm Password"/>
    </div>
    <div className="rounded-lg bg-slate-50 p-3 text-xs">
      <div className="flex items-center gap-3"><div role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={checks.length} aria-valuenow={score} className="h-1.5 flex-1 overflow-hidden rounded bg-slate-200">
        <div style={{width:score/checks.length*100+'%'}} className={'h-full '+(strong?'bg-emerald-600':score<5?'bg-red-500':'bg-amber-500')}/></div>
        <b>{strong?'Strong':score<5?'Weak':'Needs work'}</b></div>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">{checks.map(([label,ok])=><li key={label} className={ok?'text-emerald-800':'text-slate-600'}>{ok?'✓ ':'○ '}{label}</li>)}
        <li aria-live="polite" className={match?'text-emerald-800':match===false?'text-red-700':'text-slate-600'}>{match?'✓ Passwords match':match===false?'Passwords do not match':'○ Confirm your password'}</li>
      </ul>
    </div>
  </div>;
}
