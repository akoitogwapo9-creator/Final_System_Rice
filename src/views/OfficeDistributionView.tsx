import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { farmLabel, farmerKey, groupFarmerParcels } from '../data/officeRegistry';
import { isUserAuthorizedForBarangay } from '../data/barangays';
import { landConflicts } from '../data/landOverlap';
import { farmerAid } from '../data/aidPriority';
import { PageHead } from './OfficeViews';
import { getParcelSeasonOptions, matchesSeasonFilter } from '../data/seasonalProduction';
import { supabaseClient } from '../utils/supabaseClient';
import { OFFICE_INPUT_CLASS, OFFICE_SELECT_CLASS } from '../components/OfficeFormPrimitives';
import {
  DISTRIBUTION_QUEUE_EVENT, distributionQueueKey, loadDistribution, printOfficeDocument,
  readDistributionQueue, submitDistribution, syncDistributionQueue
} from '../utils/officeDistribution';
import type { DistributionDraft, DistributionEntry, StockItem } from '../utils/officeDistribution';

const card = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm';
const action = 'rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function OfficeDistributionView({ onOpenCrops,target,section='release' }: { target?:{program:string;parcel:string};onOpenCrops: () => void;section?:'release'|'stock' }) {
  const { parcels, currentUser, subsidyPrograms:adminPrograms, subsidyClaims, subsidyHistory } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  const [staffPrograms,setStaffPrograms]=useState<typeof adminPrograms>([]);
  const subsidyPrograms=isAdmin ? adminPrograms : staffPrograms;
  const queueKey = distributionQueueKey(currentUser);
  const [entryType, setEntryType] = useState<DistributionDraft['entry_type']>(section==='stock' ? 'Restock':'Release');
  const initial = parcels.find(p=>p.tagNumber===target?.parcel);
  const [farmer, setFarmer] = useState(initial?farmerKey(initial):'');
  const [parcelId, setParcelId] = useState(target?.parcel||'');
  const [log, setLog] = useState<DistributionEntry[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [queue, setQueue] = useState<DistributionDraft[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const syncing = useRef(false);
  const requestId = useRef<string | null>(null);
  const available = parcels.filter(p => !p.isArchived && isUserAuthorizedForBarangay(currentUser, p.barangay));
  const parcel = available.find(p => p.tagNumber === parcelId);

  const [programId,setProgram] = useState(target?.program||'');
  const [itemKey,setItem] = useState('');
  const [amount,setAmount] = useState('');
  const item = stock.find(i=>JSON.stringify([i.item,i.category,i.unit])===itemKey);
  const programs = subsidyPrograms.filter(p=>p.status==='Active' &&
    (p.targetBarangay==='All Barangays'||p.targetBarangay===parcel?.barangay) && p.category!=='Cash / Voucher');
  const program = programs.find(p=>p.id===programId);
  const tags = new Set(available.filter(p=>farmerKey(p)===farmer).map(p=>p.tagNumber));
  const prior = log.filter(e=>e.entry_type==='Release' && tags.has(e.parcel_id || ''));
  const duplicate = !!program && (prior.some(e=>e.program_id===program.id && e.category===item?.category) ||
    isAdmin && subsidyClaims.some(c=>c.claimed && tags.has(c.parcelTag) && c.programId===program.id));
  const sharedWith = parcel ? landConflicts(parcel, available) : [];
  const sharedTags = new Set(sharedWith.flatMap(p=>available.filter(x=>farmerKey(x)===farmerKey(p)).map(x=>x.tagNumber)));
  const sharedClaims = program ? log.filter(e=>e.entry_type==='Release' && sharedTags.has(e.parcel_id || '') &&
    e.program_id===program.id && e.category===item?.category) : [];
  const sameSeason = program && item ? prior.filter(e=>e.program_id!==program.id && e.category===item.category &&
    matchesSeasonFilter(e.season, program.season)) : [];
  const requests = item && program ? new Set(log.filter(e=>e.entry_type==='Request' && e.item===item.item &&
    e.category===item.category && e.season===program.season && (program.targetBarangay==='All Barangays'||e.barangay===program.targetBarangay))
    .map(e=>available.find(p=>p.tagNumber===e.parcel_id)).filter((p):p is NonNullable<typeof p>=>!!p).map(farmerKey)).size : 0;
  // Manual records kept before the ledger. Same type of input within six months needs a second look.
  const earlier = isAdmin && item ? subsidyHistory.filter(e=>tags.has(e.parcelTag) && e.programId!==program?.id &&
    (e.inputType==='Farm Input Pack' || e.inputType===(item.category==='Seed' ? 'Seedlings / Seeds':'Fertilizer')) &&
    !(Date.now()-Date.parse(e.dateGiven) > 183*86400000)) : [];
  const release = entryType==='Release';
  // LFT officers cannot release the same input twice in a season. The Central Admin can, after confirming.
  const blocked = duplicate || (!isAdmin && sameSeason.length>0);
  const halfYear = new Date(Date.now()-183*86400000).toISOString().slice(0,10);
  const sources = { releases: log, history: isAdmin ? subsidyHistory : [], claims: isAdmin ? subsidyClaims : [] };
  const chosen = available.find(p=>farmerKey(p)===farmer);
  const received = chosen ? farmerAid(chosen, available, sources) : [];
  const recent = received.filter(e=>!e.date || e.date>=halfYear);
  const servedLately = useMemo(()=>{
    const keys = new Map(available.map(p=>[p.tagNumber,farmerKey(p)]));
    const served = new Map<string,Set<string>>();
    const add = (tag:string|null,kind:string,date:string)=>{ const key=keys.get(tag||''); if(key && (!date || date>=halfYear)) served.set(key,(served.get(key)||new Set()).add(kind)); };
    log.filter(e=>e.entry_type==='Release').forEach(e=>add(e.parcel_id,e.category==='Seed'?'seed':'fertilizer',e.recorded_at.slice(0,10)));
    if(isAdmin){
      const kind=(type?:string)=>type==='Fertilizer'?'fertilizer':type==='Cash / Voucher'?'cash':type==='Farm Input Pack'?'input pack':'seed';
      subsidyHistory.forEach(e=>add(e.parcelTag,kind(e.inputType),e.dateGiven));
      subsidyClaims.filter(c=>c.claimed).forEach(c=>add(c.parcelTag,kind(c.inputType),c.claimedAt));
    }
    return served;
  },[parcels,log,subsidyHistory,subsidyClaims,isAdmin,halfYear]);
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    setError('');
    try {
      if(!isAdmin){
        const active=await supabaseClient.rpc('active_input_programs');
        if(active.error) throw active.error;
        setStaffPrograms(active.data || []);
      }
      const failure = await syncDistributionQueue(queueKey);
      if (failure) setError(failure);
      setQueue(readDistributionQueue(queueKey));
      const [entries, inventory] = await Promise.all([
        loadDistribution(), supabaseClient.from('registry_stock').select('*').order('item')
      ]);
      setLog(entries);
      if (inventory.error) throw inventory.error;
      setStock(inventory.data);
      try { localStorage.setItem(queueKey + ':stock', JSON.stringify(inventory.data)); } catch {}
    } catch (error) {
      setError(error?.message || 'Unable to load the distribution ledger.');
    } finally {
      setLoading(false);
      syncing.current = false;
    }
  }, [queueKey,isAdmin]);

  useEffect(() => {
    const cached = localStorage.getItem(queueKey + ':stock');
    if (cached) { try { setStock(JSON.parse(cached)); } catch {} }
    setQueue(readDistributionQueue(queueKey));
    void sync();
    const onQueueChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== queueKey) return;
      setQueue(readDistributionQueue(queueKey));
      if (!syncing.current) {
        void Promise.all([loadDistribution(), supabaseClient.from('registry_stock').select('*').order('item')])
          .then(([entries, inventory]) => {
            setLog(entries);
            if (inventory.data) setStock(inventory.data);
          }).catch(error => setError(error?.message || 'Unable to refresh the distribution log.'));
      }
    };
    window.addEventListener('online', sync);
    window.addEventListener(DISTRIBUTION_QUEUE_EVENT, onQueueChange);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener(DISTRIBUTION_QUEUE_EVENT, onQueueChange);
    };
  }, [queueKey, sync]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const stockItem = entryType === 'Release' ? stock.find(item => JSON.stringify([item.item, item.category, item.unit]) === data.get('stock')) : undefined;
    const entry: DistributionDraft = {
      id: requestId.current || crypto.randomUUID(), entry_type: entryType,
      parcel_id: entryType === 'Restock' ? null : parcelId,
      program_id: release ? program?.id : undefined,
      received: release && data.has('verified'),
      recipient: String(data.get('recipient') || '').trim(),
      allocation_reason: !release ? '' : [String(data.get('basis') || '').trim(), String(data.get('reason') || '').trim(),
        sharedWith.length && 'Shared land reviewed: ' + sharedWith.map(p=>p.raiserName).join(', '),
        sameSeason.length && 'Prior ' + sameSeason[0].category.toLowerCase() + ' this season reviewed',
        earlier.length && 'Earlier manual release reviewed'].filter(Boolean).join(' · '),
      season: release ? program?.season || '' : String(data.get('season') || '').trim(),
      acknowledgment: String(data.get('acknowledgment') || '').trim(),
      item: stockItem?.item || String(data.get('item') || '').trim(),
      category: stockItem?.category || data.get('category') as StockItem['category'],
      unit: stockItem?.unit || data.get('unit') as StockItem['unit'],
      quantity: Number(data.get('quantity'))
    };
    if (!entry.item || !Number.isFinite(entry.quantity) || entry.quantity <= 0 ||
        (entryType !== 'Restock' && (!parcel || !entry.season))) {
      setError('Complete the item, quantity, parcel, and season fields for this entry.');
      return;
    }
    if (release && String(data.get('reason')||'').trim().length<12) {setError('Explain selection in at least 12 characters.');return;}
    if (release && (!navigator.onLine || blocked || !program || !stockItem || stockItem.quantity < entry.quantity)) {
      setError('Check connection, program, prior claims and available quantity.'); return;
    }
    requestId.current = entry.id;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (navigator.onLine) {
        try { await submitDistribution(entry); } catch (error) {
          if (release || (error?.code && !String(error.code).startsWith('08'))) throw error;
          localStorage.setItem(queueKey, JSON.stringify([...readDistributionQueue(queueKey), entry]));
        }
      } else {
        localStorage.setItem(queueKey, JSON.stringify([...readDistributionQueue(queueKey), entry]));
      }
      const pending = readDistributionQueue(queueKey);
      setQueue(pending);
      setStatus(pending.some(item => item.id === entry.id) ? 'Entry queued. Stock updates when it syncs.' : 'Entry recorded.');
      requestId.current = null;
      form.reset(); setAmount(''); setItem(''); setProgram('');
      setFarmer('');
      setParcelId('');
      if (navigator.onLine) await sync();
    } catch (error) {
      requestId.current = null;
      setError(error?.message || 'Unable to save the distribution entry.');
    } finally {
      setBusy(false);
    }
  };

  const receipt = (entry: DistributionEntry) => {
    try {
      printOfficeDocument({
        title: 'Farm Input Release Acknowledgment',
        sections: [{ title: 'Release details', rows: [
          ['Field', 'Details'], ['Receipt ID', entry.id], ['Date', new Date(entry.recorded_at).toLocaleString()],
          ['Farmer', entry.farmer_name || ''], ['Farm parcel', `${entry.farm_label} · ${entry.parcel_id}`],
          ['Barangay', entry.barangay || ''], ['Cropping season', entry.season],
          ['Input released', `${entry.item} · ${entry.quantity} ${entry.unit}`],
          ['Program', subsidyPrograms.find(p=>p.id===entry.program_id)?.title || 'Legacy'],
          ['Selection basis',entry.allocation_reason || ''],['Received by',entry.recipient || ''],['Acknowledgment', entry.acknowledgment || ''], ['Recorded by', entry.recorded_by]
        ] }],
        signatories: ['Released by', 'Received by (signature over printed name)']
      });
    } catch (error) {
      setError(error?.message || 'Unable to print acknowledgment.');
    }
  };

  const visibleLog = log.filter(entry =>
    [entry.item, entry.farmer_name, entry.farm_label, entry.acknowledgment, entry.allocation_reason, entry.barangay, entry.season, entry.entry_type]
      .some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  );

  return <div className="mx-auto max-w-7xl space-y-6">
    {section==='stock' ? <PageHead title="Seed & Fertilizer Stock" text={isAdmin ? 'What the office has on hand. Add deliveries here before giving anything out.' : 'What the office has on hand.'} /> :
      <PageHead title="Give Seed & Fertilizer" text="Choose the farmer first. The system shows what they already received, then checks the program and stock."><button className="gov-btn gov-btn-secondary" type="button" onClick={onOpenCrops}>Record crop planting</button></PageHead>}
    {(section==='release' || isAdmin) && <section className={card}>
      <h2 className="mb-4 text-lg font-bold text-slate-900">{section==='stock' ? 'Add a delivery' : 'New release or request'}</h2>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {status && <p role="status" className="mb-3 text-sm text-emerald-800">{status}</p>}
      {queue.length > 0 && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm">
        <p>{queue.length} pending distribution {queue.length === 1 ? 'entry' : 'entries'}.</p>
        <button type="button" className="font-semibold text-emerald-800" onClick={() => void sync()}>Retry sync</button>
      </div>}
      <form key={entryType} onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {section==='release' && <label>Transaction<select aria-label="Transaction" className={OFFICE_SELECT_CLASS} value={entryType}
          onChange={e => {setEntryType(e.target.value as DistributionDraft['entry_type']);setItem('');setAmount('');setProgram('')}}>
          <option value="Release">Give to a farmer</option><option value="Request">Record a request</option>
        </select></label>}
        {entryType !== 'Restock' && <>
          <label>Farmer<select aria-label="Farmer" required className={OFFICE_SELECT_CLASS} value={farmer} onChange={e => {
            setFarmer(e.target.value);setItem('');setProgram('');
            setParcelId('');
          }}>
            <option value="">Select farmer</option>
            {groupFarmerParcels(available).map(p =>
              <option key={farmerKey(p)} value={farmerKey(p)}>{p.raiserName}, {p.swineNameOrId === 'NO RSBSA' ? p.tagNumber : p.swineNameOrId}{servedLately.has(farmerKey(p)) ? ` (already got ${[...servedLately.get(farmerKey(p))!].join(', ')})` : ''}</option>
            )}
          </select></label>
          {chosen && !loading && <div role="status" className={`rounded-xl border p-4 text-sm sm:col-span-2 lg:col-span-3 ${recent.length ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-emerald-200 bg-emerald-50 text-emerald-950'}`}>
            <strong>{recent.length ? 'Received in the last 6 months' : received.length ? 'Nothing received in the last 6 months' : 'No assistance recorded for this farmer'}</strong>
            {recent.length>0 && <ul className="mt-1 list-disc pl-5">{recent.map(e=><li key={e.id}>{e.item}{e.quantity && ', '+e.quantity}, {e.date || 'no date'}{e.receipt && ', receipt '+e.receipt}</li>)}</ul>}
            {received.length>recent.length && <details className="mt-1"><summary className="cursor-pointer">Earlier assistance ({received.length-recent.length})</summary><ul className="list-disc pl-5">{received.filter(e=>!recent.includes(e)).map(e=><li key={e.id}>{e.item}, {e.date}</li>)}</ul></details>}
          </div>}
          <label>Select Farm<select aria-label="Select Farm" required disabled={!farmer} className={OFFICE_SELECT_CLASS} value={parcelId}
            onChange={e => {setParcelId(e.target.value);setItem('');setProgram('')}}>
            <option value="">Select parcel</option>
            {available.filter(p => farmerKey(p) === farmer).map(p =>
              <option key={p.tagNumber} value={p.tagNumber}>{farmLabel(p)} · {p.barangay} · {p.tagNumber}</option>
            )}
          </select></label>
          {release ? <label>Active program<select required className={OFFICE_SELECT_CLASS} value={program?.id || ''} onChange={e=>{setProgram(e.target.value);setItem('')}}>
            <option value="">Choose after selecting a parcel</option>
            {programs.map(p=><option key={p.id} value={p.id}>{p.title} · {p.season}</option>)}
          </select></label> : <label>Cropping season<input aria-label="Cropping season" name="season" required list="distribution-seasons" className={OFFICE_INPUT_CLASS} />
            <datalist id="distribution-seasons">{getParcelSeasonOptions(parcel ? [parcel] : []).map(season =>
              <option key={season} value={season} />)}</datalist>
          </label>}
        </>}
        {entryType === 'Release'
          ? <label>Stock item<select aria-label="Stock item" name="stock" required value={itemKey} onChange={e=>setItem(e.target.value)} className={OFFICE_SELECT_CLASS}>
              <option value="">Select item</option>
              {stock.filter(i=>program && (program.category==="Farm Input Pack" || (i.category==="Seed" ? "Seedlings / Seeds":"Fertilizer")===program.category)).map(item =>
                <option key={`${item.category}/${item.item}/${item.unit}`} value={JSON.stringify([item.item, item.category, item.unit])} disabled={item.quantity <= 0}>
                  {item.item} · {item.category} · {item.quantity} {item.unit} remaining
                </option>)}
            </select></label>
          : <>
              <label>Item or variety<input name="item" required className={OFFICE_INPUT_CLASS} /></label>
              <label>Category<select name="category" className={OFFICE_SELECT_CLASS}><option>Seed</option><option>Fertilizer</option></select></label>
              <label>Unit<select name="unit" className={OFFICE_SELECT_CLASS}>{['kg','bag','pack','L'].map(unit => <option key={unit}>{unit}</option>)}</select></label>
            </>}
        <label>Quantity<input required value={amount} onChange={e=>setAmount(e.target.value)} max={release ? item?.quantity : undefined} name="quantity" type="number" min="0.001" step="any" className={OFFICE_INPUT_CLASS} /></label>
        {release && <fieldset key={parcelId+programId+itemKey+amount} className="sm:col-span-2 lg:col-span-3 rounded-xl bg-emerald-50 p-4 text-sm space-y-3">
          <legend className="font-bold text-emerald-950">Review &amp; confirm receipt</legend>
          {blocked ? <p role="alert" className="rounded-lg bg-red-100 p-3 font-bold text-red-900">{duplicate ? 'Stop. This farmer already received this input under this program.' : 'Stop. This farmer already received this input this season. Only the Central Admin can approve another release.'}</p> : <>
          {parcel && <p>{parcel.tenure || parcel.sex} · {parcel.farmerVerificationStatus || 'Check verification'} · {tags.size} linked parcels · {prior.length} prior releases in your scope</p>}
          {program && <p>{program.targetBarangay} · {program.season} · Suggested quantity {program.defaultQuantity}</p>}
          {item && Number(amount)>0 && <p className="font-semibold">{item.quantity} {item.unit} available · Enough for {Math.floor(item.quantity/Number(amount))} equal allocations at this quantity.</p>}
          <p>For limited stock, compare verified need, crop timing and prior assistance against the approved program rules. Document why this request takes priority. Review owner and tenant overlap before releasing.</p>
          {sharedWith.length>0 && <div className="rounded bg-amber-100 p-3 text-amber-950">
            <p className="font-semibold">Possible owner and tenant duplicate on the same land</p>
            <ul className="my-1 list-disc pl-5">{sharedWith.map(p=><li key={p.tagNumber}>{p.raiserName} · {p.tenure || p.sex || 'Tenure not recorded'} · {p.tagNumber}</li>)}</ul>
            {sharedClaims.length>0 && <p role="alert" className="font-bold text-red-800">{Array.from(new Set(sharedClaims.map(e=>e.farmer_name))).join(', ')} already claimed this input under this program.</p>}
            <label className="block"><input required type="checkbox"/> I verified who cultivates this land and that the owner and tenant are not both claiming for it.</label>
          </div>}
          {sameSeason.length>0 && <label className="block rounded bg-amber-100 p-3 text-amber-950"><input required type="checkbox"/> This farmer already received {sameSeason.map(e=>e.item+' ('+e.quantity+' '+e.unit+')').join(', ')} this season from another program. I confirmed that a second release is allowed.</label>}
          {item && program && <p>{requests} farmers requested this item for the same season in your scope. Counts include requests already served.</p>}
          {prior.length>0 && <details><summary className="cursor-pointer">Prior assistance across linked parcels</summary>
            {prior.map(r=><p key={r.id}>{r.season} · {r.item} · {r.quantity} {r.unit} · {r.acknowledgment}</p>)}</details>}
          {earlier.length>0 && <label className="block rounded bg-amber-100 p-3 text-amber-950"><input required type="checkbox"/> Earlier records show {earlier.map(e=>e.itemGiven+' on '+(e.dateGiven || 'an unknown date')).join(', ')}. I confirmed that this is not a repeat release.</label>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Selection basis<select required name="basis" className={OFFICE_SELECT_CLASS}><option value="">Select basis</option>
              {['Approved beneficiary list','Documented crop loss','Planting window','Unserved request','Other approved criterion'].map(b=><option key={b}>{b}</option>)}</select></label>
            <label>Reason and approval reference<input name="reason" required minLength={12}  placeholder="Explain priority and cite the MAO reference" className={OFFICE_INPUT_CLASS}/></label>
            <label>Actual recipient<input name="recipient" required minLength={2} className={OFFICE_INPUT_CLASS}/></label>
            <label>Signed receipt number<input name="acknowledgment" required minLength={3} className={OFFICE_INPUT_CLASS}/></label>
          </div>
          <label className="block"><input name="verified" required type="checkbox"/> I checked the recipient, allocation and signed acknowledgment.</label></>}
        </fieldset>}
        <div className="sm:col-span-2 lg:col-span-3"><button className={action} disabled={busy || (release && (blocked || loading))}>{busy ? 'Saving…' : release ? 'Confirm verified release' : entryType==='Request' ? 'Record request' : 'Add stock'}</button></div>
      </form>
    </section>}
    {section==='stock' && <section className={card}>
      <h2 className="mb-3 text-lg font-bold">On hand</h2>
      {loading ? <p role="status">Loading stock…</p> : stock.length === 0 ? <p>No stock items recorded.</p> :
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{stock.map(item => (
          <li key={`${item.category}/${item.item}/${item.unit}`} className="rounded-lg border border-slate-200 p-3 text-sm">
            <strong>{item.item}</strong><div>{item.category} · {item.quantity} {item.unit} remaining</div>
          </li>
        ))}</ul>}
    </section>}
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{section==='stock' ? 'Stock movements' : 'Release log'}</h2>
        <input type="search" aria-label="Search distribution log" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          placeholder="Search distribution log" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {loading ? <p role="status">Loading transactions…</p> : visibleLog.length === 0 ? <p>No matching transactions.</p> :
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-100"><tr>{['Date','Transaction','Farmer / Parcel','Barangay','Season','Input','Quantity','Acknowledgment'].map(label =>
            <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{visibleLog.map(entry => <tr key={entry.id} className="border-b border-slate-200">
            <td className="p-2">{new Date(entry.recorded_at).toLocaleDateString()}</td><td className="p-2">{entry.received ? 'Claimed · verified' : entry.entry_type}</td>
            <td className="p-2">{[entry.farmer_name, entry.farm_label].filter(Boolean).join(' · ') || 'Municipal stock'}</td>
            <td className="p-2">{entry.barangay}</td><td className="p-2">{entry.season}</td><td className="p-2">{entry.item}</td>
            <td className="p-2">{entry.quantity} {entry.unit}</td>
            <td className="p-2">{entry.allocation_reason && <p>{entry.allocation_reason}</p>}{entry.entry_type === 'Release' && <button type="button" className="font-semibold text-emerald-800"
              onClick={() => receipt(entry)}>Print receipt</button>}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
  </div>;
}
