import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { PasswordFields, usePasswordFields } from '../components/PasswordFields';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { compressImage } from '../utils/backgroundImage';

const card = 'space-y-4 rounded-xl border border-gov-line bg-white p-4 sm:p-6';
const label = 'block text-sm font-semibold text-gov-ink';
const input = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm font-normal text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green disabled:bg-slate-100';

/** The only page for a staff member's own details and password. */
export function AccountView({ onSignOut }: { onSignOut: () => void }) {
  const { currentUser, adminProfile, updateCurrentUserProfile, updateCurrentUserPassword } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const saved = { name: currentUser?.name || '', contactNumber: currentUser?.contactNumber || '', photoUrl: currentUser?.photoUrl || (isAdmin && adminProfile.photoUrl) || '',
    title: currentUser?.title || '', office: currentUser?.office || (isAdmin && adminProfile.office) || '', email: currentUser?.email || '' };
  const [change, setChange] = useState<Partial<typeof saved>>({});
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const secrets = usePasswordFields(currentUser?.username, currentUser?.email);
  const form = { ...saved, ...change };
  const put = (next: Partial<typeof saved>) => { setNotice(null); setChange((old) => ({ ...old, ...next })); };
  const barangays = currentUser?.assignedBarangays?.length ? currentUser.assignedBarangays.join(', ') : currentUser?.barangay;

  const choosePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) return setNotice({ text: 'Choose a JPG, PNG or WebP photo up to 15 MB.', bad: true });
    try { put({ photoUrl: await compressImage(file, 320) }); } catch { setNotice({ text: 'The photo could not be opened.', bad: true }); }
  };
  const save = async () => {
    if (!form.name.trim()) return setNotice({ text: 'Write your name.', bad: true });
    setBusy(true);
    const ok = await updateCurrentUserProfile({ name: form.name.trim(), contactNumber: form.contactNumber.trim(), photoUrl: form.photoUrl,
      ...(isAdmin ? { title: form.title.trim(), office: form.office.trim(), email: form.email.trim() } : {}) });
    setBusy(false);
    if (ok) setChange({});
    setNotice(ok ? { text: 'Your details are saved.' } : { text: 'Your details were not saved. Check the connection and try again.', bad: true });
  };
  const password = async () => {
    const values = secrets.read();
    if (!values || !values.current) return;
    setBusy(true);
    const problem = await updateCurrentUserPassword(values.current, values.next, values.repeat);
    setBusy(false);
    if (!problem) secrets.clear();
    setNotice(problem ? { text: problem, bad: true } : { text: 'Your password is changed.' });
  };
  const text = (key: 'name' | 'contactNumber' | 'title' | 'office' | 'email', name: string, type = 'text') =>
    <label className={label}>{name}<input type={type} maxLength={160} className={input} value={form[key]} onChange={(event) => put({ [key]: event.target.value })} /></label>;

  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-gov-green text-2xl font-bold text-white">{form.photoUrl ? <SafeImage src={form.photoUrl} alt="Your photo" fallbackType="farmer" className="h-full w-full object-cover" /> : (form.name || 'S').charAt(0).toUpperCase()}</span>
        <div className="min-w-0"><h1 className="break-words text-3xl font-extrabold tracking-tight">{form.name || 'My account'}</h1><p className="text-sm">{isAdmin ? 'Central Admin' : 'Local Farmer Technician'}, username {currentUser?.username}</p>
          {!isAdmin && barangays && <p className="text-sm text-gov-muted">Assigned to {barangays}</p>}</div>
      </div>
      <button type="button" className="gov-btn gov-btn-secondary" onClick={onSignOut}>Sign out</button>
    </header>
    {notice && <p role={notice.bad ? 'alert' : 'status'} className={`rounded-lg border p-3 text-sm font-semibold ${notice.bad ? 'border-red-300 bg-red-50 text-red-900' : 'border-emerald-300 bg-emerald-50 text-emerald-950'}`}>{notice.text}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className={card} aria-labelledby="my-details"><h2 id="my-details" className="text-lg font-bold">My details</h2>
        {text('name', 'Full name')}{text('contactNumber', 'Mobile number', 'tel')}
        {isAdmin ? <>{text('title', 'Position')}{text('office', 'Office')}{text('email', 'Contact email', 'email')}</> : <p className="text-sm">Position, email and assigned barangays are changed by the Central Admin in User Accounts.</p>}
        <div className="flex flex-wrap gap-2"><label className="gov-btn gov-btn-secondary cursor-pointer focus-within:ring-2 focus-within:ring-gov-green">{form.photoUrl ? 'Change photo' : 'Add photo'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choosePhoto} /></label>
          {form.photoUrl && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => put({ photoUrl: '' })}>Remove photo</button>}</div>
        <button type="button" className="gov-btn gov-btn-primary" disabled={busy || !Object.keys(change).length} onClick={() => void save()}>Save my details</button>
      </section>
      <section className={card} aria-labelledby="my-password"><h2 id="my-password" className="text-lg font-bold">Password</h2>
        <PasswordFields fields={secrets} current />
        <button type="button" className="gov-btn gov-btn-primary" disabled={busy || !secrets.valid} onClick={() => void password()}>Change password</button>
      </section>
    </div>
  </div>;
}
