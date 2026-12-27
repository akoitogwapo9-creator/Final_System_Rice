import { useEffect, useState } from 'react';
import { supabaseClient } from '../utils/supabaseClient';

interface AuditEntry {
  id: number;
  recorded_at: string;
  actor_name: string;
  target_table: string;
  target_id: string;
  action: string;
}

const pageSize = 50;
const modules = { farmers: 'Farm records', registry_distribution: 'Seed and fertilizer releases', lft_technicians: 'LFT accounts',
  admin_accounts: 'Admin accounts', system_settings: 'System settings', app_settings: 'App settings' };
const actions = { INSERT: 'Added', UPDATE: 'Updated', DELETE: 'Deleted', VERIFY: 'Verified' };

export function OfficeAuditView() {
  const [page, setPage] = useState(0);
  const [module, setModule] = useState('');
  const [action, setAction] = useState('');
  const [staff, setStaff] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(staff.trim()); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [staff]);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void (async () => {
      let query = supabaseClient.from('registry_activity').select('id, recorded_at, actor_name, target_table, target_id, action');
      if (module) query = query.eq('target_table', module);
      if (action) query = query.eq('action', action);
      if (search) query = query.ilike('actor_name', '%' + search.replace(/[%_\\]/g, '\\$&') + '%');
      const { data, error } = await query.order('id', { ascending: false }).range(page * pageSize, (page + 1) * pageSize);
      if (!active) return;
      if (error) setError(error.message);
      setEntries(data || []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [page, module, action, search]);

  // Most staff cannot read this log. Without a filter, an empty result means there is nothing for them here.
  if (!page && !module && !action && !staff && !error && !entries.length) return null;
  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <h2 className="mb-4 text-lg font-bold">Audit log of every change</h2>
    <div className="mb-4 flex flex-wrap gap-2 text-sm">
      <select aria-label="Filter activity by module" className="rounded-lg border border-slate-300 px-3 py-2" value={module} onChange={e => { setModule(e.target.value); setPage(0); }}>
        <option value="">All modules</option>{Object.entries(modules).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <select aria-label="Filter activity by action" className="rounded-lg border border-slate-300 px-3 py-2" value={action} onChange={e => { setAction(e.target.value); setPage(0); }}>
        <option value="">All actions</option>{Object.entries(actions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input type="search" aria-label="Search activity by staff name" placeholder="Search staff name" className="rounded-lg border border-slate-300 px-3 py-2" value={staff} onChange={e => setStaff(e.target.value)} />
    </div>
    {error && <p role="alert" className="mb-3 text-sm text-red-800">{error}</p>}
    {loading ? <p role="status">Loading activity…</p> : entries.length === 0 ? <p>No activity to show. The full audit log opens for the super admin only. Use Activity Log in the menu for registry work.</p> :
      <div className="overflow-x-auto"><table className="stack-table w-full min-w-[560px] text-left text-sm">
        <thead className="bg-slate-100"><tr>{['Time', 'Staff member', 'Module', 'Record', 'Action'].map(label =>
          <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody>{entries.slice(0, pageSize).map(entry => <tr key={entry.id} className="border-b border-slate-200">
          <td className="p-2">{new Date(entry.recorded_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</td><td data-label="Staff member" className="p-2">{entry.actor_name}</td>
          <td data-label="Module" className="p-2">{modules[entry.target_table as keyof typeof modules] || entry.target_table.replaceAll('_', ' ')}</td><td data-label="Record" className="p-2">{entry.target_id}</td>
          <td data-label="Action" className="p-2">{actions[entry.action as keyof typeof actions] || entry.action}</td>
        </tr>)}</tbody>
      </table></div>}
    <div className="mt-4 flex items-center gap-4 text-sm">
      <button type="button" className="font-semibold text-emerald-800 disabled:opacity-50" disabled={!page || loading}
        onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button type="button" className="font-semibold text-emerald-800 disabled:opacity-50" disabled={entries.length <= pageSize || loading}
        onClick={() => setPage(page + 1)}>Next</button>
    </div>
  </section>;
}
