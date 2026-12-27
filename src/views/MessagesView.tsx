import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { OfficePanel, OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from '../components/OfficeFormPrimitives';
import { useApp } from '../context/AppContext';
import { BARANGAYS } from '../data/barangays';
import { supabase } from '../supabase';
import { TextFarmers } from '../components/TextFarmers';
import { PageHead, useScopedParcels } from './OfficeViews';

interface Message { id: string; created_at: string; sender_id: string; sender_name: string; audience: string; priority: 'Routine' | 'Advisory' | 'Urgent'; subject: string; body: string }
type State = { message_id: string; read_at: string | null; hidden: boolean };

/** Loads messages for the signed-in officer and checks for new ones every minute. */
export function useOfficeMessages(active: boolean) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [state, setState] = useState<Record<string, State>>({});
  const [me, setMe] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'setup' | 'error'>('loading');
  const refresh = useCallback(async () => {
    const [list, own, session] = await Promise.all([
      supabase.from('registry_messages').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('registry_message_state').select('message_id, read_at, hidden'), supabase.auth.getSession()
    ]);
    const error = list.error || own.error;
    if (error) return setStatus(['42P01', 'PGRST205'].includes(error.code) ? 'setup' : 'error');
    setMessages(list.data as Message[]);
    setState(Object.fromEntries((own.data as State[]).map((row) => [row.message_id, row])));
    setMe(session.data.session?.user.id || '');
    setStatus('ready');
  }, []);
  const missing = status === 'setup';
  useEffect(() => {
    // Without the table there is nothing to check for every minute.
    if (!active || missing) return;
    const run = () => { if (!document.hidden) void refresh().catch(() => setStatus('error')); };
    run();
    const timer = window.setInterval(run, 60000);
    return () => window.clearInterval(timer);
  }, [active, missing, refresh]);
  const visible = messages.filter((message) => !state[message.id]?.hidden);
  return { messages: visible, state, me, status, refresh, unread: visible.filter((message) => message.sender_id !== me && !state[message.id]?.read_at).length };
}

export function MessagesView({ box }: { box: ReturnType<typeof useOfficeMessages> }) {
  const { currentUser } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const { messages, state, me, status, refresh, unread } = box;
  const parcels = useScopedParcels();
  /** Unread staff messages open first. Otherwise the page starts with texting farmers. */
  const [view, setView] = useState<'farmers' | 'staff'>(unread ? 'staff' : 'farmers');
  const staff = view === 'staff' && status !== 'setup';
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState('');
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [writing, setWriting] = useState(false);
  const text = query.trim().toLowerCase();
  const visible = messages.filter((message) => !text || `${message.subject} ${message.body} ${message.sender_name} ${message.audience}`.toLowerCase().includes(text));
  const audience = (value: string) => value === 'ALL' ? 'All barangays' : value === 'ADMIN' ? 'Municipal Agriculture Office' : `Barangay ${value}`;

  const act = async (work: () => PromiseLike<{ error: { message: string } | null }>, done = '') => {
    setBusy(true);
    setNotice('');
    try {
      const { error } = await work();
      setNotice(error ? `Not saved: ${error.message}` : done);
      if (!error) await refresh();
      return !error;
    } catch { setNotice('Not saved. Check the connection and try again.'); return false; } finally { setBusy(false); }
  };
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) || '').trim();
    if (await act(() => supabase.from('registry_messages').insert({ audience: isAdmin ? value('audience') : 'ADMIN', priority: value('priority'), subject: value('subject'), body: value('body') }), 'Message sent.')) { form.reset(); setWriting(false); }
  };
  const mark = (message: Message, change: { read_at?: string; hidden?: boolean }) => act(() => supabase.from('registry_message_state').upsert(
    { message_id: message.id, read_at: state[message.id]?.read_at || new Date().toISOString(), hidden: false, ...change }, { onConflict: 'message_id,user_id' }));
  const open = (message: Message) => {
    setOpened(opened === message.id ? '' : message.id);
    setRemoving('');
    if (opened !== message.id && message.sender_id !== me && !state[message.id]?.read_at) void mark(message, {});
  };

  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHead title="Messages" text={!staff ? 'Text farmers from your phone.' : isAdmin ? 'Read reports from the field, and send advisories to the barangays.' : 'Read advisories from the MAO and send your reports.'}>
      {staff && !writing && <button type="button" className="gov-btn gov-btn-primary" onClick={() => { setNotice(''); setWriting(true); }}>New message</button>}</PageHead>
    {status !== 'setup' && <div className="flex flex-wrap gap-2" role="group" aria-label="Who is it for?">{([['farmers', 'Text farmers'], ['staff', unread ? `Staff messages (${unread})` : 'Staff messages']] as const).map(([value, name]) => <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} className={`gov-btn min-h-11 ${view === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name}</button>)}</div>}
    {!staff ? <TextFarmers parcels={parcels} /> : <>
      {status === 'error' && <p role="alert" className="text-sm text-red-800">Messages could not be loaded. Check the connection. <button type="button" className="underline" onClick={() => void refresh()}>Try again</button></p>}
      {notice && !writing && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-950">{notice}</p>}
      {writing && <OfficePanel title={isAdmin ? 'Send a message' : 'Message the MAO'}>
        <form onSubmit={send} className="grid gap-4 text-sm sm:grid-cols-2">
          {isAdmin && <label className="font-semibold">Send to<select name="audience" className={OFFICE_SELECT_CLASS}><option value="ALL">All barangays</option>{BARANGAYS.map((barangay) => <option key={barangay.name} value={barangay.name}>Barangay {barangay.name}</option>)}</select></label>}
          <label className="font-semibold">Priority<select name="priority" className={OFFICE_SELECT_CLASS}><option>Routine</option><option>Advisory</option><option>Urgent</option></select></label>
          <label className="font-semibold sm:col-span-2">Subject<input autoFocus name="subject" required maxLength={150} className={OFFICE_INPUT_CLASS} /></label>
          <label className="font-semibold sm:col-span-2">Message<textarea name="body" required maxLength={2000} rows={4} className={OFFICE_INPUT_CLASS} /></label>
          <div className="flex items-center gap-3 sm:col-span-2"><button disabled={busy || status !== 'ready'} className="gov-btn gov-btn-primary">Send message</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setWriting(false)}>Cancel</button><span role="status">{notice}</span></div>
        </form>
      </OfficePanel>}
      <OfficePanel title={unread ? `Inbox, ${unread} unread` : 'Inbox'} noPadding rightContent={<input type="search" aria-label="Search messages" placeholder="Search messages" value={query} onChange={(event) => setQuery(event.target.value)} className={`${OFFICE_INPUT_CLASS} sm:w-64`} />}>
        {status === 'loading' ? <p role="status" className="p-6 text-sm">Loading messages…</p> : !visible.length ? <p className="p-6 text-sm">{messages.length ? 'No message matches this search.' : 'No messages yet.'}</p> :
          <ul className="divide-y divide-gov-line text-sm">{visible.map((message) => {
            const isNew = message.sender_id !== me && !state[message.id]?.read_at;
            return <li key={message.id}>
              <button type="button" aria-expanded={opened === message.id} onClick={() => open(message)} className="flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-2 px-6 py-4 text-left hover:bg-slate-50">
                <span className={isNew ? 'font-bold' : ''}>{isNew && <span className="mr-2 rounded bg-emerald-700 px-1.5 py-0.5 text-white">New</span>}{message.priority !== 'Routine' && <span className={`mr-2 rounded px-1.5 py-0.5 font-bold ${message.priority === 'Urgent' ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'}`}>{message.priority}</span>}{message.subject}
                  <span className="block font-normal text-slate-600">{message.sender_id === me ? 'You' : message.sender_name} to {audience(message.audience)}</span></span>
                <span className="text-slate-600">{new Date(message.created_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}</span></button>
              {opened === message.id && <div className="space-y-3 px-6 pb-5"><p className="max-w-[75ch] whitespace-pre-line break-words leading-relaxed">{message.body}</p>
                <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy} className="gov-btn gov-btn-secondary" onClick={() => void mark(message, { hidden: true })}>Hide for me</button>
                  {(isAdmin || message.sender_id === me) && (removing === message.id ? <><span>Everyone will lose this message.</span><button type="button" disabled={busy} className="gov-btn gov-btn-danger" onClick={() => void act(() => supabase.from('registry_messages').delete().eq('id', message.id), 'Message deleted.')}>Delete it</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => setRemoving('')}>Keep it</button></> :
                    <button type="button" className="gov-btn gov-btn-danger" onClick={() => setRemoving(message.id)}>Delete for everyone</button>)}</div></div>}
            </li>;
          })}</ul>}
      </OfficePanel></>}
  </div>;
}
