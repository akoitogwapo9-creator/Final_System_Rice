import { useEffect, useState } from 'react';
import { describeChange } from '../data/systemCheck';
import type { ChangeEntry } from '../data/systemCheck';
import { supabaseClient } from '../utils/supabaseClient';

/** Who changed what, read from the add-only log. Give a farm ID to see one farm. Central Admin only. */
export function RecordChanges({ tag }: { tag?: string }) {
  const [rows, setRows] = useState<ChangeEntry[]>([]);
  const [more, setMore] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const load = async (before?: number) => {
    setLoading(true); setError('');
    const { data, error } = await supabaseClient.rpc('registry_changes', { record: tag || null, before_id: before || null });
    if (error) setError(['PGRST202', '42883'].includes(error.code) ? 'This history is not turned on yet. Run the newest SUPABASE_UPDATE.sql once in the Supabase SQL Editor.' : 'The history could not be loaded. Check the connection and try again.');
    else { const list = (data || []) as ChangeEntry[]; setRows((old) => [...(before ? old : []), ...list.slice(0, 50)]); setMore(list.length > 50); }
    setLoading(false);
  };
  useEffect(() => { setRows([]); void load(); }, [tag]);
  return <div className="text-sm">
    {error && <p role="alert" className="p-4 font-semibold text-amber-900">{error}</p>}
    {!error && !rows.length && <p role="status" className="p-4">{loading ? 'Loading the history…' : 'No change is recorded yet.'}</p>}
    {rows.length > 0 && <ul aria-label="Changes" className="divide-y divide-gov-line">{rows.map((entry) => { const line = describeChange(entry); return <li key={entry.id} className="grid gap-x-6 gap-y-1 px-4 py-3 sm:grid-cols-[11rem_1fr]">
      <span className="text-gov-muted">{new Date(entry.recorded_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</span>
      <span className="min-w-0 break-words"><strong>{line.action}</strong> by {entry.actor_name}{!tag && <span className="block">{line.module}{line.record && `, ${line.record}`}</span>}{line.detail && <span className="block text-gov-muted">{line.detail}</span>}</span></li>; })}</ul>}
    {more && <button type="button" className="gov-btn gov-btn-secondary m-4" disabled={loading} onClick={() => void load(rows.at(-1)!.id)}>{loading ? 'Loading…' : 'Show older changes'}</button>}
  </div>;
}
