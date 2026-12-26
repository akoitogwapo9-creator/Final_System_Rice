import { useState, type FormEvent } from 'react';
import { PasswordFields, usePasswordFields } from '../components/PasswordFields';
import { createFirstAdmin } from '../utils/staffAccounts';

const ADMIN_EMAIL = 'admin@gmail.com';
// The code stays after the #, so it is never sent to the web server or its logs.
const setupCode = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.hash.slice(1)).get('admin-setup') || '';
export const isAdminSetupLocation = !!setupCode;

export function AdminSetupPage() {
  const secrets = usePasswordFields('admin', ADMIN_EMAIL);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const values = secrets.read();
    if (!values || saving) return;
    setSaving(true);
    setMessage('');
    try {
      await createFirstAdmin(setupCode, values.next, values.repeat);
      secrets.clear();
      window.history.replaceState(null, '', '/');
      setSaved(true);
    } catch (error) {
      setMessage(error instanceof TypeError || !(error instanceof Error) ? 'Could not reach the website. Check your connection and try again.' : error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">Create the administrator account</h1>
        {saved ? <>
          <p role="status" className="text-sm text-slate-700">The administrator account is ready. Sign in with {ADMIN_EMAIL} and your new password.</p>
          <a href="/?login=1" className="gov-btn gov-btn-primary inline-flex">Go to sign in</a>
        </> : <>
          <p className="text-sm text-slate-600">Choose the password for <b className="text-slate-900">{ADMIN_EMAIL}</b>. This page works only once.</p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <PasswordFields fields={secrets} initial />
            {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
            <button type="submit" disabled={saving || !secrets.valid} className="gov-btn gov-btn-primary w-full disabled:opacity-60">
              {saving ? 'Creating…' : 'Create administrator'}
            </button>
          </form>
        </>}
      </section>
    </main>
  );
}
