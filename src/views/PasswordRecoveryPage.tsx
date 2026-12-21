import { PasswordFields, usePasswordFields } from '../components/PasswordFields';
import { changeStaffPassword } from '../utils/staffAccounts';
import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

export const PASSWORD_RECOVERY_PATH = '/reset-password';

export const isPasswordRecoveryLocation = typeof window !== 'undefined' && (
  window.location.pathname.replace(/\/$/, '') === PASSWORD_RECOVERY_PATH
  || new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
);

// Supabase can finish processing the link before React mounts the recovery page.
let initialRecoveryAccountId: string | undefined;
if (isPasswordRecoveryLocation) {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event !== 'PASSWORD_RECOVERY') return;
    if (session?.user && !session.user.is_anonymous) initialRecoveryAccountId = session.user.id;
    subscription.unsubscribe();
  });
}

export function PasswordRecoveryPage() {
  const [status, setStatus] = useState<'checking' | 'invalid' | 'ready' | 'saved'>('checking');
  const [accountId, setAccountId] = useState<string>();
  const [identity, setIdentity] = useState({username:'', email:''});
  const secrets = usePasswordFields(identity.username, identity.email);
  useEffect(() => { if (!accountId) return; void (async()=>{ const {data:{user}}=await supabase.auth.getUser(); const {data}=await supabase.rpc('registry_staff_account'); setIdentity({username:data?.username || '',email:user?.email || ''}); })(); },[accountId]);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session?.user && !session.user.is_anonymous) {
        setAccountId(session.user.id);
        setStatus('ready');
      } else if (event === 'INITIAL_SESSION') {
        if (initialRecoveryAccountId && session?.user.id === initialRecoveryAccountId) {
          setAccountId(initialRecoveryAccountId);
          setStatus('ready');
        } else {
          setStatus((previous) => previous === 'checking' ? 'invalid' : previous);
        }
      } else if (event === 'SIGNED_OUT') {
        initialRecoveryAccountId = undefined;
        setStatus((previous) => previous === 'saved' ? 'saved' : 'invalid');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status !== 'ready' || !accountId || isSaving) return;
    const values=secrets.read();
    if(!values) return setMessage('Check the password and confirmation.');

    setIsSaving(true);
    setMessage('');
    try {
      const { data: { user }, error: sessionError } = await supabase.auth.getUser();
      if (sessionError || user?.id !== accountId) {
        setStatus('invalid');
        return;
      }
      await changeStaffPassword('',values.next,values.repeat);
      secrets.clear();
      setStatus('saved');
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      setMessage('Unable to complete the password reset. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">Reset your registry password</h1>
        {status === 'checking' && <p role="status" className="text-sm text-slate-600">Verifying your recovery link…</p>}
        {status === 'invalid' && <p className="text-sm text-slate-600">This link is invalid or expired. Return to sign in and request a new email.</p>}
        {status === 'saved' && <p role="status" className="text-sm text-slate-600">Your password was updated. Sign in with your new password.</p>}
        {status === 'ready' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <PasswordFields fields={secrets}/>
            {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
            <button type="submit" disabled={isSaving || !secrets.valid} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {isSaving ? 'Updating…' : 'Update password'}
            </button>
          </form>
        )}
        <a href="/" className="inline-block text-sm font-semibold text-blue-700 hover:underline">Back to the registry</a>
      </section>
    </main>
  );
}
