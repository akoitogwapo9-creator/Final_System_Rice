import { useState } from 'react';
import type { FormEvent } from 'react';
import type { AidProduct } from '../../data/assistance';
import { manilaToday } from '../../data/assistance';
import { aidCall } from '../../utils/assistance';
import { OfficeDialog } from '../OfficeDialog';
import { aidField, aidLabel } from './parts';

/** What a product is. A pesticide stays blocked until the office checks its FPA registration by hand. */
export function PesticideCheck({ product, names, onClose, onSaved }: { product: AidProduct; names: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [status, setStatus] = useState(product.status), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pesticide = product.category === 'Pesticide', must = status === 'Verified';
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = Object.fromEntries([...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value).trim()])); setBusy(true); setError('');
    try { await aidCall('aid_save_product', { product: { id: product.id, ...form } }); await onSaved(); onClose(); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); } };
  const input = (name: 'kind' | 'formulation' | 'active_ingredient' | 'target' | 'fpa_no' | 'source_note' | 'label_note', text: string, required = false, hint = '') => <label className={aidLabel}>{text}<input name={name} required={required} maxLength={name === 'label_note' ? 500 : name === 'target' || name === 'source_note' ? 300 : name === 'active_ingredient' ? 200 : 60} defaultValue={product[name] || ''} placeholder={hint} className={aidField} /></label>;
  return <OfficeDialog title={product.item} subtitle={product.category} onClose={onClose}><form onSubmit={submit} className="space-y-4 text-sm">
    <label className={aidLabel}>What is it?<input name="generic" required maxLength={120} list="aid-generic" defaultValue={product.generic} className={aidField} /><datalist id="aid-generic">{names.map((name) => <option key={name} value={name} />)}</datalist></label>
    <p>Use the same name for every brand of the same thing. Then a new brand never gives a farmer another share.</p>
    {pesticide && <><p className="rounded-lg bg-amber-50 p-3 text-amber-950">Check the label and the Fertilizer and Pesticide Authority (FPA) list yourself. The system does not fill in or guess these details.</p>
      <label className={aidLabel}>Result of the check<select name="status" value={status} onChange={(event) => setStatus(event.target.value as AidProduct['status'])} className={aidField}>{['Pending Verification', 'Verified', 'Rejected', 'Recalled'].map((name) => <option key={name}>{name}</option>)}</select></label>
      <div className="grid gap-4 sm:grid-cols-2">{input('kind', 'Kind', false, 'For example insecticide')}{input('active_ingredient', 'Active ingredient')}{input('formulation', 'Formulation', false, 'As written on the label')}{input('fpa_no', 'FPA registration number', must)}<label className={aidLabel}>Registration valid until<input name="fpa_valid_until" type="date" required={must} min={must ? manilaToday() : undefined} defaultValue={product.fpa_valid_until || ''} className={aidField} /></label>{input('target', 'Crop and pest on the label', must)}{input('source_note', 'How was it checked?', must, 'For example FPA list and date')}</div>{input('label_note', 'Safety reminder from the label')}
      {product.verified_by && <p className="text-gov-muted">Last checked by {product.verified_by}{product.verified_at && `, ${new Date(product.verified_at).toLocaleDateString('en-PH')}`}.</p>}</>}
    {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}<button className="gov-btn gov-btn-primary min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></form></OfficeDialog>;
}
