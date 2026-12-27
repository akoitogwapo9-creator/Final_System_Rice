import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { farmLabel, farmerKey, groupFarmerParcels } from '../data/officeRegistry';
import { isUserAuthorizedForBarangay } from '../data/barangays';
import { landConflicts } from '../data/landOverlap';
import { farmerAid, matchesWords, releaseDate, seasonKey, suggestedAmount, dayText } from '../data/aidPriority';
import type { PriorityChange } from '../data/aidRules';
import { aidRules } from '../data/aidRules';
import { loadPriorityChanges } from '../utils/priorityChanges';
import { distributionBoard } from '../data/distributionBoard';
import { openRequests } from '../data/aidRequests';
import { otherRegistrations } from '../data/samePerson';
import { DeleteRecord, FarmerAidDialog } from '../components/AidRecords';
import { DistributionBoard } from '../components/DistributionBoard';
import { AidGuide } from '../components/AidGuide';
import { ActionMenu } from '../components/RecordMenus';
import { Download, Printer } from 'lucide-react';
import { programKind } from '../data/assistance';
import { useAssistance } from '../utils/assistance';
import { GiveAssistance } from '../components/assistance/GiveAssistance';
import { StockBatches } from '../components/assistance/StockBatches';
import type { FarmParcel, PortalTab } from '../types';
import { stockAlerts } from '../data/stockAlerts';
import { approvalProblem, newestApproval, useListApproval } from '../utils/fieldService';
import { SupplyPlan } from '../components/SupplyPlan';
import { saveCsv } from '../utils/download';
import { PageHead } from './OfficeViews';
import { ACTIVE_SEASON, getParcelSeasonOptions } from '../data/seasonalProduction';
import { supabaseClient } from '../utils/supabaseClient';
import {
  cancelDistribution, reverseRelease, DISTRIBUTION_QUEUE_EVENT, distributionQueueKey, loadDistribution, printOfficeDocument,
  readDistributionQueue, submitDistribution, syncDistributionQueue, loadStock, setLowStock
} from '../utils/officeDistribution';
import type { DistributionDraft, DistributionEntry, StockItem } from '../utils/officeDistribution';

const card = 'rounded-lg border border-gov-line bg-white p-4 sm:p-5';
const field = 'mt-1 block w-full rounded border border-gov-line-strong bg-white px-3 py-2.5 text-sm text-gov-ink outline-none focus:border-gov-green focus:ring-1 focus:ring-gov-green disabled:bg-slate-100';
const label = 'block text-sm font-semibold text-gov-ink';
const reasons = ['On the approved beneficiary list', 'Lost a crop, with proof', 'Ready to plant now', 'Requested and not yet served', 'Other approved reason'];
const noHistory: ReturnType<typeof useApp>['subsidyHistory'] = [];
const noClaims: ReturnType<typeof useApp>['subsidyClaims'] = [];
const units: StockItem['unit'][] = ['kg', 'bag', 'pack', 'L', 'bottle'];
const stockKey = (item: StockItem) => JSON.stringify([item.item, item.category, item.unit]);
const amountText = (quantity: number, unit: string) => `${quantity} ${unit === 'bag' || unit === 'pack' || unit === 'bottle' ? (quantity === 1 ? unit : unit + 's') : unit}`;

function Step({ title, children }: { title: string; children: ReactNode }) {
  return <section className={card} aria-label={title}>
    <h2 className="mb-4 text-lg font-bold text-gov-ink">{title}</h2>
    {children}
  </section>;
}

export function OfficeDistributionView({ onOpen, target, section = 'release' }: { target?: { program: string; parcel: string }; onOpen: (tab: PortalTab) => void; section?: 'release' | 'stock' }) {
  const { parcels, currentUser, subsidyPrograms: adminPrograms, subsidyClaims, subsidyHistory, registryPreferences } = useApp();
  const isAdmin = currentUser?.role === 'Central Admin';
  // The assistance module. Older screens stay until its SQL is installed.
  const aid = useAssistance();
  const managed = !!aid.data;
  const [focus, setFocus] = useState(target?.parcel || '');
  const [staffPrograms, setStaffPrograms] = useState<typeof adminPrograms>([]);
  const subsidyPrograms = isAdmin ? adminPrograms : staffPrograms;
  const queueKey = distributionQueueKey(currentUser);
  const [entryType, setEntryType] = useState<DistributionDraft['entry_type']>(section === 'stock' ? 'Restock' : 'Release');
  const release = entryType === 'Release';
  const initial = parcels.find((item) => item.tagNumber === target?.parcel);
  const [farmer, setFarmer] = useState(initial ? farmerKey(initial) : '');
  const [picked, setPicked] = useState(false);
  const [search, setSearch] = useState('');
  const [parcelId, setParcelId] = useState(target?.parcel || '');
  const [programId, setProgram] = useState(() => { try { return target?.program || sessionStorage.getItem('silago_program') || ''; } catch { return target?.program || ''; } });
  // The assistance pages share the chosen program.
  useEffect(() => { try { if (programId) sessionStorage.setItem('silago_program', programId); } catch {} }, [programId]);
  const [itemKey, setItem] = useState('');
  const [amount, setAmount] = useState<string | null>(null);
  const [basis, setBasis] = useState('');
  const [delivery, setDelivery] = useState({ item: '', category: 'Seed' as StockItem['category'], unit: 'bag' as StockItem['unit'] });
  const [log, setLog] = useState<DistributionEntry[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [changes, setChanges] = useState<PriorityChange[]>([]);
  const [queue, setQueue] = useState<DistributionDraft[]>([]);
  const [query, setQuery] = useState('');
  const [historyOf, setHistoryOf] = useState<FarmParcel | null>(null);
  const movements = useRef<HTMLElement>(null);
  const removeEntry = async (id: string, why: string, returned?: boolean) => {
    const release = managed && log.some((entry) => entry.id === id && entry.entry_type === 'Release');
    if (release) await reverseRelease(id, why, returned === true); else await cancelDistribution(id, why);
    await sync(); setStatus(release ? 'Release reversed. The record stays, marked as reversed.' : 'Record deleted. The stock is corrected.');
  };
  const [status, setStatus] = useState('');
  const [savedId, setSavedId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const syncing = useRef(false);
  const requestId = useRef<string | null>(null);
  const quantityInput = useRef<HTMLInputElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  // Messages sit above the steps, so bring them into view after a save.
  useEffect(() => { if (error || status) notice.current?.scrollIntoView({ block: 'center' }); }, [error, status]);

  const available = parcels.filter((item) => !item.isArchived && isUserAuthorizedForBarangay(currentUser, item.barangay));
  const own = available.filter((item) => farmerKey(item) === farmer);
  const chosen = own[0];
  // A farmer with one farm, a single open program or a single item in stock needs no extra choice.
  const parcel = own.find((item) => item.tagNumber === parcelId) || (own.length === 1 ? chosen : undefined);
  const programs = subsidyPrograms.filter((item) => item.status === 'Active' && item.category !== 'Cash / Voucher' &&
    (item.targetBarangay === 'All Barangays' || item.targetBarangay === parcel?.barangay));
  const program = programs.find((item) => item.id === programId) || (programs.length === 1 ? programs[0] : undefined);
  const fitting = stock.filter((item) => program && (program.category === 'Farm Input Pack' || programKind(item.category) === program.category));
  const inStock = fitting.filter((item) => item.quantity > 0);
  const item = fitting.find((entry) => stockKey(entry) === itemKey) || (inStock.length === 1 ? inStock[0] : undefined);
  // The farmer's own line in the priority list: all lots together, the program's limits, and anything that must be settled first.
  const line = useMemo(() => program && farmer ? distributionBoard({ program, parcels: available, stock, changes, releases: log, history: isAdmin ? subsidyHistory : noHistory, claims: isAdmin ? subsidyClaims : noClaims }).rows.find((row) => row.key === farmer) : undefined, [program, farmer, parcels, stock, changes, log, subsidyHistory, subsidyClaims, isAdmin]);
  const rules = aidRules(program?.rules);
  const approval = useListApproval(release && rules.needApproval && program ? program.id : '');
  const suggested = item && program && line ? suggestedAmount(program.defaultQuantity, line.eligibleHa, item.unit, rules) : null;
  const over = release && suggested !== null && Number(amount ?? suggested) > suggested;
  const quantity = amount ?? (suggested === null ? '' : String(suggested));

  const tags = new Set(own.map((entry) => entry.tagNumber));
  // Other registrations that look like the same person. What they received counts here too.
  const people = useMemo(() => otherRegistrations(parcels.filter((entry) => !entry.isArchived && isUserAuthorizedForBarangay(currentUser, entry.barangay))), [parcels, currentUser]);
  const twins = people.get(farmer) || [];
  const twinTags = new Set(twins.flatMap((entry) => available.filter((other) => farmerKey(other) === farmerKey(entry)).map((other) => other.tagNumber)));
  const prior = log.filter((entry) => entry.entry_type === 'Release' && tags.has(entry.parcel_id || ''));
  const category = item?.category || (program?.category === 'Fertilizer' || program?.category === 'Pesticide' ? program.category : program?.category === 'Seedlings / Seeds' ? 'Seed' : undefined);
  const gotFrom = (id: string) => prior.some((entry) => entry.program_id === id && entry.category === category) ||
    isAdmin && subsidyClaims.some((claim) => claim.claimed && tags.has(claim.parcelTag) && claim.programId === id);
  const duplicate = !!program && gotFrom(program.id);
  const inSeason = (entry: DistributionEntry, season: string) => seasonKey(entry.season) === seasonKey(season);
  const twinPrior = log.filter((entry) => entry.entry_type === 'Release' && twinTags.has(entry.parcel_id || ''));
  const sameSeason = program && category ? [...prior.filter((entry) => entry.program_id !== program.id), ...twinPrior].filter((entry) => entry.category === category && inSeason(entry, program.season)) : [];
  const twinRelease = sameSeason.find((entry) => twinTags.has(entry.parcel_id || ''));
  // Manual records kept before the ledger. The same input within six months needs a second look.
  const earlier = isAdmin && category ? subsidyHistory.filter((entry) => (twinTags.has(entry.parcelTag) || (tags.has(entry.parcelTag) && entry.programId !== program?.id)) &&
    (entry.inputType === 'Farm Input Pack' || entry.inputType === programKind(category)) &&
    !(Date.now() - Date.parse(entry.dateGiven) > 183 * 86400000)) : [];
  // LFT officers cannot release the same input twice in a season. The Central Admin can, after confirming.
  const unlisted = release && rules.needApproval && farmer && approval.loaded ? approval.failed || approvalProblem(approval.approval, farmer) : '';
  const settle = release && !duplicate ? (line?.stop && line.hold) || unlisted : '';
  const blocked = duplicate || !!settle || (!isAdmin && sameSeason.length > 0);
  const sharedWith = parcel ? landConflicts(parcel, available) : [];
  const sharedTags = new Set(sharedWith.flatMap((entry) => available.filter((other) => farmerKey(other) === farmerKey(entry)).map((other) => other.tagNumber)));
  const sharedClaims = program ? log.filter((entry) => entry.entry_type === 'Release' && sharedTags.has(entry.parcel_id || '') &&
    entry.program_id === program.id && entry.category === category) : [];

  const halfYear = new Date(Date.now() - 183 * 86400000).toISOString().slice(0, 10);
  const received = chosen ? [chosen, ...twins].flatMap((entry) => farmerAid(entry, available, { releases: log, history: isAdmin ? subsidyHistory : [], claims: isAdmin ? subsidyClaims : [] })).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const recent = received.filter((entry) => !entry.date || entry.date >= halfYear);
  const openPrograms = subsidyPrograms.filter((entry) => entry.status === 'Active' && entry.category !== 'Cash / Voucher');
  const boardProgram = openPrograms.find((entry) => entry.id === programId) || openPrograms[0];
  const showBoard = !managed && section === 'release' && release && !chosen && (loading || !loaded || !!boardProgram);
  const servedLately = useMemo(() => {
    const keys = new Map(available.map((entry) => [entry.tagNumber, farmerKey(entry)]));
    const served = new Map<string, Set<string>>();
    const add = (tag: string | null, kind: string, date: string) => {
      const key = keys.get(tag || '');
      if (key && (!date || date >= halfYear)) served.set(key, (served.get(key) || new Set()).add(kind));
    };
    log.filter((entry) => entry.entry_type === 'Release').forEach((entry) => add(entry.parcel_id, entry.category.toLowerCase(), releaseDate(entry.recorded_at)));
    if (isAdmin) {
      const kind = (type?: string) => type === 'Fertilizer' || type === 'Pesticide' ? type.toLowerCase() : type === 'Cash / Voucher' ? 'cash' : type === 'Farm Input Pack' ? 'input pack' : 'seed';
      subsidyHistory.forEach((entry) => add(entry.parcelTag, kind(entry.inputType), entry.dateGiven));
      subsidyClaims.filter((claim) => claim.claimed).forEach((claim) => add(claim.parcelTag, kind(claim.inputType), claim.claimedAt));
    }
    return served;
  }, [parcels, log, subsidyHistory, subsidyClaims, isAdmin, halfYear]);
  const farmers = useMemo(() => groupFarmerParcels(available).sort((a, b) => a.raiserName.localeCompare(b.raiserName)), [parcels, currentUser]);
  const season = program?.season || registryPreferences?.activeSeason || ACTIVE_SEASON;
  const thisSeason = (['Seed', 'Fertilizer', ...(managed ? ['Pesticide'] : [])] as StockItem['category'][]).map((kind) => ({ kind, entry: [...prior, ...twinPrior].find((item) => item.category === kind && inSeason(item, season)) }));
  const requests = useMemo(() => openRequests(log, parcels.filter((entry) => isUserAuthorizedForBarangay(currentUser, entry.barangay))), [log, parcels, currentUser]);
  const asked = release ? undefined : requests.find((entry) => farmerKey(entry.parcel) === farmer && entry.entry.category === delivery.category);
  const programFor = (kind: string, barangay: string) => openPrograms.find((entry) => (entry.category === 'Farm Input Pack' || entry.category === programKind(kind)) && (entry.targetBarangay === 'All Barangays' || entry.targetBarangay === barangay));
  const matches = farmers.filter((entry) => matchesWords(`${entry.raiserName} ${entry.barangay} ${entry.swineNameOrId} ${entry.tagNumber}`, search));

  const aidReload = aid.reload;
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    setError('');
    try {
      if (!isAdmin) {
        const active = await supabaseClient.rpc('active_input_programs');
        if (active.error) throw active.error;
        setStaffPrograms(active.data || []);
      }
      const failure = await syncDistributionQueue(queueKey);
      if (failure) setError(failure);
      setQueue(readDistributionQueue(queueKey));
      const [entries, inventory, manual] = await Promise.all([
        loadDistribution(), loadStock(), loadPriorityChanges()
      ]);
      setChanges(manual); setLog(entries); setLoaded(true);
      setStock(inventory);
      try { localStorage.setItem(queueKey + ':stock', JSON.stringify(inventory)); } catch {}
      await aidReload();
    } catch (error) {
      setError(error?.message || 'The records could not be loaded. Check the connection and open this page again.');
    } finally {
      setLoading(false);
      syncing.current = false;
    }
  }, [queueKey, isAdmin, aidReload]);

  useEffect(() => {
    const cached = localStorage.getItem(queueKey + ':stock');
    if (cached) { try { setStock(JSON.parse(cached)); } catch {} }
    setQueue(readDistributionQueue(queueKey));
    void sync();
    const onQueueChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== queueKey) return;
      setQueue(readDistributionQueue(queueKey));
      if (!syncing.current) {
        void Promise.all([loadDistribution(), loadStock()])
          .then(([entries, inventory]) => {
            setLog(entries);
            setStock(inventory);
          }).catch((error) => setError(error?.message || 'Unable to refresh the records.'));
      }
    };
    window.addEventListener('online', sync);
    window.addEventListener(DISTRIBUTION_QUEUE_EVENT, onQueueChange);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener(DISTRIBUTION_QUEUE_EVENT, onQueueChange);
    };
  }, [queueKey, sync]);

  // The program, item and list reason stay for the next farmer. Everything about one person is cleared.
  const choose = (key: string) => {
    setFarmer(key); setPicked(true); setParcelId(''); setAmount(null); setBasis((old) => old === reasons[0] ? old : ''); setError(''); setStatus(''); setSavedId('');
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) || '').trim();
    const note = text('reason');
    const entry: DistributionDraft = {
      id: requestId.current || crypto.randomUUID(), entry_type: entryType,
      parcel_id: entryType === 'Restock' ? null : parcel?.tagNumber || null,
      program_id: release ? program?.id : undefined,
      received: release && data.has('verified'),
      recipient: text('recipient'),
      allocation_reason: !release ? '' : [basis, note, over && `More than the approved ${amountText(suggested!, item!.unit)}, approved by the Central Admin`,
        sharedWith.length && 'Shared land reviewed: ' + sharedWith.map((other) => other.raiserName).join(', '),
        twinRelease && `Checked as a different person from ${twinRelease.farmer_name}, ${twinRelease.barangay}`,
        sameSeason.length && 'Prior ' + sameSeason[0].category.toLowerCase() + ' this season reviewed',
        earlier.length && 'Earlier manual release reviewed'].filter(Boolean).join(' · '),
      season: release ? program?.season || '' : text('season'),
      acknowledgment: text('acknowledgment'),
      item: release ? item?.item || '' : delivery.item.trim(),
      category: release && item ? item.category : delivery.category,
      unit: release && item ? item.unit : delivery.unit,
      quantity: Number(quantity)
    };
    if (release && isAdmin && (sameSeason.length > 0 || earlier.length > 0)) entry.repeat_approved = true;
    if (entryType === 'Restock') for (const name of ['supplier', 'batch_no', 'expires_on', 'brand', 'nutrients'] as const) if (text(name)) entry[name] = text(name);
    if (!entry.item || !Number.isFinite(entry.quantity) || entry.quantity <= 0 || (entryType !== 'Restock' && (!parcel || !entry.season))) {
      setError('Fill in the farm, item, quantity and season first.'); return;
    }
    if (asked) { setError(`${chosen?.raiserName} already has a ${delivery.category.toLowerCase()} request from ${dayText(releaseDate(asked.entry.recorded_at))}. It is still waiting.`); return; }
    if (release) {
      const problem = !navigator.onLine ? 'You are offline. A release can only be saved with an internet connection, so the past records can be checked.' :
        settle ? settle : blocked ? 'This farmer already received this input. It cannot be saved again.' :
        over && !isAdmin ? `The approved amount for this farm is ${amountText(suggested!, item!.unit)}. Only the Central Admin can give more.` :
        !program || !item ? 'Choose the program and the item first.' :
        item.quantity < entry.quantity ? `Only ${amountText(item.quantity, item.unit)} left in stock.` : '';
      if (problem) { setError(problem); return; }
      if (rules.needApproval) {
        // Read again, because the list may have been returned after this page was opened.
        try { const refused = approvalProblem(await newestApproval(program!.id), farmer, entry.quantity, item!.unit); if (refused) { setError(refused); return; } }
        catch (reason) { setError((reason as Error).message); return; }
      }
    }
    requestId.current = entry.id;
    setBusy(true); setError(''); setStatus(''); setSavedId('');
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
      const what = `${amountText(entry.quantity, entry.unit)} of ${entry.item}`;
      setStatus(pending.some((other) => other.id === entry.id) ? 'Saved on this device. It will be sent when the internet is back.' :
        release ? `Saved. ${chosen?.raiserName} received ${what}.` : entryType === 'Request' ? `Request saved for ${chosen?.raiserName}, ${what}.` : `Saved. ${what} added to stock.`);
      if (release) setSavedId(entry.id); setAdding(false);
      requestId.current = null;
      form.reset();
      setAmount(null); setBasis((old) => old === reasons[0] ? old : ''); setFarmer(''); setPicked(false); setSearch(''); setParcelId('');
      setDelivery((current) => ({ ...current, item: '' }));
      if (navigator.onLine) await sync();
    } catch (error) {
      requestId.current = null;
      setError(error?.message || 'This could not be saved. Try again.');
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
          ['Program', subsidyPrograms.find((other) => other.id === entry.program_id)?.title || 'Legacy'],
          ['Selection basis', entry.allocation_reason || ''], ['Received by', entry.recipient || ''], ['Acknowledgment', entry.acknowledgment || ''], ['Recorded by', entry.recorded_by]
        ] }],
        signatories: ['Released by', 'Received by (signature over printed name)']
      });
    } catch (error) {
      setError(error?.message || 'Unable to print the receipt.');
    }
  };

  const typeItem = (value: string) => {
    const known = stock.find((entry) => entry.item.toLowerCase() === value.trim().toLowerCase());
    setDelivery((current) => known ? { item: value, category: known.category, unit: known.unit } : { ...current, item: value });
  };
  const known = stock.find((entry) => entry.item.toLowerCase() === delivery.item.trim().toLowerCase() && entry.category === delivery.category && entry.unit === delivery.unit);
  const moved = (entry: StockItem, type: DistributionEntry['entry_type']) => log.filter((other) => other.entry_type === type && stockKey(other) === stockKey(entry)).reduce((sum, other) => sum + Number(other.quantity), 0);
  const alerts = (entry: StockItem) => stockAlerts(entry, log, new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }));
  const inventory = () => [['Item', 'Type', 'Unit', 'Delivered', 'Given out', 'Left', 'Note'], ...stock.map((entry) => [entry.item, entry.category, entry.unit, moved(entry, 'Restock'), moved(entry, 'Release'), entry.quantity, [alerts(entry).state, alerts(entry).expiring].filter(Boolean).join('. ')])];
  const changeLevel = async (entry: StockItem, value: string) => { setError(''); try { await setLowStock(entry, value === '' ? null : Number(value)); await sync(); } catch (reason) { setError((reason as Error).message); } };
  const levelForm = (entry: StockItem) => <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-gov-green">Low stock warning{entry.low_at != null && `, at ${amountText(entry.low_at, entry.unit)}`}</summary><form className="mt-2 flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void changeLevel(entry, String(new FormData(event.currentTarget).get('level') || '')); }}><label className="text-sm">Warn me at ({entry.unit})<input key={String(entry.low_at)} name="level" type="number" min="0" step="any" defaultValue={entry.low_at ?? ''} placeholder="Usual" aria-label={`Warn when this much ${entry.item} is left`} className="ml-2 w-20 rounded border border-gov-line-strong px-2 py-1" /></label><button className="cursor-pointer py-1 text-sm font-semibold text-gov-green underline">Save</button></form></details>;
  const printInventory = () => {
    try { printOfficeDocument({ title: 'Agricultural Assistance Inventory', sections: [{ title: `As of ${new Date().toLocaleDateString('en-PH', { dateStyle: 'long' })}`, rows: inventory() }], signatories: ['Counted by', 'Verified by', 'Noted by the Municipal Agriculturist'] }); }
    catch (error) { setError(error?.message || 'The inventory could not be printed.'); }
  };
  const visibleLog = log.filter((entry) => (section === 'stock' ? entry.entry_type !== 'Request' : entry.entry_type !== 'Restock') &&
    matchesWords([entry.item, entry.farmer_name, entry.farm_label, entry.acknowledgment, entry.allocation_reason, entry.barangay, entry.season].filter(Boolean).join(' '), query));
  const farmButton = (entry: DistributionEntry) => { const farm = available.find((other) => other.tagNumber === entry.parcel_id);
    return farm ? <button type="button" title="See what this farmer received" className="cursor-pointer text-left font-bold text-gov-green underline" onClick={() => setHistoryOf(farm)}>{entry.farmer_name}</button> : <strong>{entry.farmer_name || 'a farmer'}</strong>; };
  const savedEntry = log.find((entry) => entry.id === savedId);
  const nextUp = useMemo(() => {
    if (!savedEntry || !boardProgram) return undefined;
    const rows = distributionBoard({ program: boardProgram, parcels: available, stock, changes, releases: log, history: isAdmin ? subsidyHistory : noHistory, claims: isAdmin ? subsidyClaims : noClaims }).next.filter((row) => !row.hold);
    return isAdmin ? rows[0] : rows.sort((a, b) => a.parcel.raiserName.localeCompare(b.parcel.raiserName)).find((row) => row.parcel.raiserName.localeCompare(savedEntry.farmer_name || '') > 0) || rows[0];
  }, [savedEntry, boardProgram, stock, parcels]);
  const lastReceipt = log.find((entry) => entry.entry_type === 'Release' && entry.acknowledgment)?.acknowledgment;

  const deliveryForm = useRef<HTMLElement>(null);
  // The form stays closed until someone has a delivery to write down, except on an empty stock.
  const [adding, setAdding] = useState(false);
  const addDelivery = (entry?: StockItem) => {
    if (entry) setDelivery({ item: entry.item, category: entry.category, unit: entry.unit });
    setAdding(true);
    setTimeout(() => { deliveryForm.current?.scrollIntoView({ block: 'center' }); (entry ? quantityInput.current : deliveryForm.current?.querySelector('input'))?.focus({ preventScroll: true }); });
  };

  const itemFields = <>
    <label className={label}>Item or variety<input required list="stock-items" value={delivery.item} onChange={(event) => typeItem(event.target.value)} className={field} />
      <datalist id="stock-items">{stock.map((entry) => <option key={stockKey(entry)} value={entry.item} />)}</datalist></label>
    <label className={label}>Type<select value={delivery.category} onChange={(event) => setDelivery({ ...delivery, category: event.target.value as StockItem['category'] })} className={field}><option>Seed</option><option>Fertilizer</option>{managed && <option>Pesticide</option>}</select></label>
  </>;
  const quantityField = (max?: number) => <label className={label}>Quantity<input ref={quantityInput} required value={quantity} onChange={(event) => setAmount(event.target.value)} max={max} type="number" min="0.001" step="any" inputMode="decimal" className={field} /></label>;
  const unitField = <label className={label}>Unit<select value={delivery.unit} onChange={(event) => setDelivery({ ...delivery, unit: event.target.value as StockItem['unit'] })} className={field}>{units.filter((unit) => managed || unit !== 'bottle').map((unit) => <option key={unit}>{unit}</option>)}</select></label>;

  return <div className="mx-auto max-w-7xl space-y-6">
    {section === 'stock' ? <PageHead part title="What is left" text={isAdmin ? 'See what is left in the office and add each delivery. Saved releases are subtracted for you.' : 'See what is left in the office before you visit farmers.'}>
      {loaded && stock.length > 0 && <ActionMenu label="Print and export" className="gov-btn gov-btn-secondary" groups={[{ items: [{ label: 'Export CSV', icon: Download, onSelect: () => saveCsv('silago-inventory', inventory()) }, { label: 'Print inventory', icon: Printer, onSelect: printInventory }] }]}>Print and export</ActionMenu>}
      {isAdmin && <button className="gov-btn gov-btn-primary" type="button" onClick={() => addDelivery()}>Add a delivery</button>}</PageHead> :
      <PageHead part title={release ? 'Give to a farmer' : 'Record a request'} text={release ? 'Find the farmer, click Give, then save after the farmer signs.' : 'Note what a farmer is asking for. This does not take anything from the stock.'}>
        {!chosen && <button className="gov-btn gov-btn-secondary" type="button" onClick={() => { setEntryType(release ? 'Request' : 'Release'); setAmount(null); setItem(''); setError(''); setStatus(''); setSavedId(''); }}>{release ? 'Record a request instead' : 'Back to giving'}</button>}</PageHead>}
    {(section === 'stock' || release) && !chosen && <AidGuide managed={managed} page={section === 'stock' ? 'aid_stock' : 'subsidies'} isAdmin={isAdmin} />}

    {aid.error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">{aid.error} <button type="button" className="underline" onClick={() => void aid.reload()}>Try again</button></p>}
    {(status || error) && <div ref={notice} className="space-y-3">{status && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
      <strong>{status}</strong>{savedEntry && <span className="flex flex-wrap gap-2"><button type="button" className="gov-btn gov-btn-secondary" onClick={() => receipt(savedEntry)}>Print receipt</button>
        {nextUp && <button type="button" className="gov-btn gov-btn-primary" onClick={() => { choose(nextUp.key); setProgram(boardProgram!.id); setParcelId(nextUp.parcel.tagNumber); }}>Next: {nextUp.parcel.raiserName}</button>}</span>}</div>}
    {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">{error}</p>}</div>}
    {queue.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <p>{queue.length} {queue.length === 1 ? 'record is' : 'records are'} saved on this device and not yet sent.</p>
      <button type="button" className="gov-btn gov-btn-secondary" onClick={() => void sync()}>Send now</button></div>}

    {section === 'release' && release && !chosen && loaded && requests.length > 0 && <section aria-labelledby="requests-title" className="overflow-hidden rounded-lg border border-gov-line bg-white">
      <div className="border-b border-gov-line p-4"><h2 id="requests-title" className="text-lg font-bold">Requests waiting for an answer ({requests.length})</h2><p className="text-sm text-gov-muted">Oldest first. A request leaves this list when the farmer receives the item.</p></div>
      <ul className="max-h-96 divide-y divide-gov-line overflow-auto">{requests.map(({ entry, parcel: farm, received: got }) => { const open = programFor(entry.category, farm.barangay); return <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span><strong className="text-base">{farm.raiserName}</strong><span className="block text-gov-muted">{farm.barangay}, asked on {dayText(releaseDate(entry.recorded_at))}</span><span className="mt-1 block">{entry.item}, {amountText(entry.quantity, entry.unit)}</span>
          {got ? <span className="block font-semibold text-amber-900">Already received {got.item} this season, on {dayText(releaseDate(got.recorded_at))}</span> : !open && <span className="block font-semibold text-amber-900">No open program for {entry.category.toLowerCase()} yet</span>}</span>
        {open && <button type="button" className={`gov-btn ${got ? 'gov-btn-secondary' : 'gov-btn-primary'}`} onClick={() => { if (managed) { setProgram(open.id); setFocus(farm.tagNumber); return; } choose(farmerKey(farm)); setProgram(open.id); setParcelId(farm.tagNumber); setBasis(got ? '' : reasons[3]); }}>{got ? 'Check' : 'Give now'}</button>}
        {isAdmin && <DeleteRecord about={`the request of ${farm.raiserName}`} signed onDelete={(why) => removeEntry(entry.id, why)} />}</li>; })}</ul>
    </section>}
    {section === 'release' && release && managed && <GiveAssistance data={aid.data!} parcels={available} focus={focus} programId={programId} onProgram={setProgram} isAdmin={isAdmin} by={currentUser?.name || ''} onOpen={onOpen} onHistory={setHistoryOf} onChanged={sync} />}
    {section === 'release' && release && !managed && !chosen && loaded && isAdmin && (!openPrograms.length ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <p><strong className="block">No program is open, so nothing can be given yet.</strong>Add a program, or open one that is coming soon.</p><button type="button" className="gov-btn gov-btn-primary" onClick={() => onOpen('aid_programs')}>Go to Programs</button></div> :
      boardProgram && !stock.some((entry) => entry.quantity > 0 && (boardProgram.category === 'Farm Input Pack' || programKind(entry.category) === boardProgram.category)) && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <p><strong className="block">Nothing is in stock for {boardProgram.title}.</strong>Add the delivery first, then give it to farmers.</p><button type="button" className="gov-btn gov-btn-primary" onClick={() => onOpen('aid_stock')}>Add a delivery</button></div>)}
    {showBoard && (loading ? <p role="status" className={card}>Loading the distribution list…</p> : !loaded ? <p className={card}>Past releases could not be loaded, so the list would be wrong. <button type="button" className="font-semibold text-gov-green underline" onClick={() => void sync()}>Try again</button></p> :
      <DistributionBoard changes={changes} programs={openPrograms} program={boardProgram} onProgram={setProgram} parcels={available} stock={stock} isAdmin={isAdmin}
        sources={{ releases: log, history: isAdmin ? subsidyHistory : noHistory, claims: isAdmin ? subsidyClaims : noClaims }}
        onGive={(key, tag) => { choose(key); setProgram(boardProgram.id); setParcelId(tag); }} onReceipt={(id) => { const entry = log.find((other) => other.id === id); if (entry) receipt(entry); }} onHistory={setHistoryOf} />)}
    <FarmerAidDialog parcel={historyOf} onClose={() => setHistoryOf(null)} onChanged={() => void sync()} onGive={section === 'release' ? (farm) => managed ? setFocus(farm.tagNumber) : choose(farmerKey(farm)) : undefined} />
    {section === 'release' && !showBoard && !(managed && release) && <Step title={chosen ? 'Farmer' : 'Choose the farmer'}>
      {chosen ? <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p><strong className="text-lg">{chosen.raiserName}</strong><span className="block text-sm text-gov-muted">{chosen.barangay}, {own.length} {own.length === 1 ? 'farm' : 'farms'}</span></p>
          <button type="button" autoFocus={picked} className="gov-btn gov-btn-secondary" onClick={() => choose('')}>{release ? 'Back to the list' : 'Change farmer'}</button>
        </div>
        {release && !loading && loaded && program && <p role="status" aria-label="Can this farmer receive?" className={`rounded-lg p-4 text-lg font-bold ${blocked ? 'bg-red-50 text-red-900' : sameSeason.length || earlier.length || twins.length ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-950'}`}>
          {blocked ? 'Do not give yet' : sameSeason.length || earlier.length || twins.length ? 'Check first' : 'Can receive'}<span className="block text-sm font-normal">{program.title}{suggested !== null && item && !blocked && `, ${amountText(suggested, item.unit)} of ${item.item}`}. {blocked ? 'The reason is written below.' : sameSeason.length || earlier.length ? 'This farmer already received the same kind of input.' : twins.length ? 'This person may be registered twice.' : 'No earlier release of this input was found.'}</span></p>}
        {twins.length > 0 && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong className="block">This person may be registered twice.</strong>
          Also in the list as {twins.map((entry) => `${entry.raiserName}, ${entry.barangay} (${entry.tagNumber})`).join('; ')}. What either record received counts for both.</div>}
        {!loading && loaded && thisSeason.some(({ entry }) => entry) && <dl aria-label="This season" className="grid gap-3 text-sm sm:grid-cols-2">{thisSeason.map(({ kind, entry }) => <div key={kind} className="border-l-4 pl-3" style={{ borderColor: entry ? '#b45309' : '#15803d' }}><dt className="font-semibold">{kind}, {season}</dt>
          <dd>{entry ? `Received ${entry.item}, ${amountText(entry.quantity, entry.unit)}, on ${dayText(releaseDate(entry.recorded_at))}` : 'Not yet received'}</dd></div>)}</dl>}
        {loading ? <p role="status" className="text-sm">Checking past assistance…</p> : <div role="status" className={`rounded-lg border p-3 text-sm ${recent.length ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-emerald-200 bg-emerald-50 text-emerald-950'}`}>
          <strong>{recent.length ? 'Received in the last 6 months' : received.length ? 'Nothing received in the last 6 months' : 'No assistance recorded for this farmer'}</strong>
          {recent.length > 0 && <ul className="mt-1 list-disc pl-5">{recent.map((entry) => <li key={entry.id}>{entry.item}{entry.quantity && ', ' + entry.quantity}, {dayText(entry.date) || 'no date'}{entry.receipt && ', receipt ' + entry.receipt}</li>)}</ul>}
          {received.length > recent.length && <details className="mt-1"><summary className="cursor-pointer">Earlier assistance ({received.length - recent.length})</summary><ul className="list-disc pl-5">{received.filter((entry) => !recent.includes(entry)).map((entry) => <li key={entry.id}>{entry.item}, {entry.date}</li>)}</ul></details>}
        </div>}
        {own.length > 1 && <label className={`${label} max-w-md`}>Which farm?<select className={field} value={parcel?.tagNumber || ''} onChange={(event) => { setParcelId(event.target.value); setItem(''); setAmount(null); }}>
          <option value="">Choose a farm</option>{own.map((entry) => <option key={entry.tagNumber} value={entry.tagNumber}>{farmLabel(entry)}, {entry.barangay}, {Number(entry.areaHa || entry.weightKg || 0).toFixed(2)} ha</option>)}</select></label>}
      </div> : <>
        <label className={`${label} max-w-xl`}>Type a name or barangay<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={field} /></label>
        <ul aria-label="Farmers" className="mt-3 divide-y divide-gov-line rounded-lg border border-gov-line">{matches.slice(0, 6).map((entry) => {
          const served = servedLately.get(farmerKey(entry));
          return <li key={farmerKey(entry)}><button type="button" onClick={() => choose(farmerKey(entry))} className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-gov-green-soft">
            <span><strong>{entry.raiserName}</strong><span className="block text-sm text-gov-muted">{entry.barangay}</span></span>
            {served && <span className="rounded bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-950">Already got {[...served].join(', ')}</span>}</button></li>;
        })}{!matches.length && <li className="p-4 text-sm">No farmer matches. Check the spelling, or add the farmer in Rice Farm Records.</li>}</ul>
        {matches.length > 6 && <p className="mt-2 text-sm text-gov-muted">Showing 6 of {matches.length} farmers. Type more of the name to narrow the list.</p>}
      </>}
    </Step>}

    {section === 'release' && parcel && !(managed && release) && <form key={entryType + farmer} onSubmit={save} className="space-y-6">
      {release ? <>
        <Step title="What to give">
          {loading ? <p role="status">Loading programs and stock…</p> : !programs.length ? <p className="text-sm">No program is open for {parcel.barangay}. {isAdmin ? 'Open one in Programs.' : 'Ask the Central Admin to open one.'}</p> : <div className="space-y-4">
            <fieldset><legend className={label}>Program</legend>
              {programs.length === 1 && program ? <p className="mt-1 text-sm"><strong>{program.title}</strong>, {program.season}{gotFrom(program.id) && <span className="block font-semibold text-red-800">Already received</span>}</p> : <div className="mt-2 grid gap-2 md:grid-cols-2">{programs.map((entry) => <label key={entry.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${program?.id === entry.id ? 'border-gov-green bg-gov-green-soft' : 'border-gov-line hover:bg-slate-50'}`}>
                <input type="radio" name="program" className="mt-1" checked={program?.id === entry.id} onChange={() => { setProgram(entry.id); setItem(''); setAmount(null); }} />
                <span><strong className="block">{entry.title}</strong>{entry.category}, {entry.season}{gotFrom(entry.id) && program?.id === entry.id && <span className="block font-semibold text-red-800">Already received</span>}</span></label>)}</div>}
            </fieldset>
            {blocked ? <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-950">
              <strong className="block text-lg">{settle ? 'Settle this first.' : 'Stop. Do not give this again.'}</strong>
              {settle ? <>{settle}{isAdmin ? <button type="button" className="gov-btn gov-btn-secondary mt-3 block" onClick={() => { try { sessionStorage.setItem('silago_prioritize', program!.id); } catch {} onOpen('aid_priority'); }}>Open the priority list</button> : ' Ask the Central Admin.'}</> : duplicate ? 'This farmer already received this input under this program.' : twinRelease ? `${twinRelease.farmer_name}, ${twinRelease.barangay} looks like the same person and already received ${twinRelease.item} on ${dayText(releaseDate(twinRelease.recorded_at))}.` : `This farmer already received ${sameSeason[0].item} this season from another program. Only the Central Admin can approve another release.`}
            </div> : program && (!inStock.length ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">No {program.category === 'Fertilizer' ? 'fertilizer' : program.category === 'Seedlings / Seeds' ? 'seed' : 'item'} is left in stock. {isAdmin ? 'Add the delivery in Stock first.' : 'Ask the MAO to add the delivery first.'}</p> :
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Item<select required value={item ? stockKey(item) : ''} onChange={(event) => { setItem(event.target.value); setAmount(null); }} className={field}>
                  <option value="">Choose an item</option>{fitting.map((entry) => <option key={stockKey(entry)} value={stockKey(entry)} disabled={entry.quantity <= 0}>{entry.item}, {entry.quantity > 0 ? amountText(entry.quantity, entry.unit) + ' left' : 'none left'}</option>)}</select></label>
                {item && <div>{quantityField(Math.min(item.quantity, rules.maxPerFarmer && suggested !== null ? rules.maxPerFarmer : Infinity))}<p className="mt-1 text-sm text-gov-muted">In {item.unit === 'bag' || item.unit === 'pack' ? item.unit + 's' : item.unit}. Program rate: {program.defaultQuantity}, farm size {(line?.eligibleHa || 0).toFixed(2)} ha{suggested !== null && `, approved amount ${amountText(suggested, item.unit)}`}.</p>{over && <p role="status" className="mt-1 text-sm font-semibold text-amber-900">{isAdmin ? 'This is more than the approved amount. Write why in the last step.' : 'This is more than the approved amount. Only the Central Admin can give more.'}</p>}</div>}
              </div>)}
          </div>}
        </Step>
        {!loading && !blocked && program && item && <Step title="Signed receipt">
          <div key={parcel.tagNumber + program.id + stockKey(item)} className="space-y-4 text-sm">
            {sharedWith.length > 0 && <div className="rounded-lg bg-amber-100 p-3 text-amber-950">
              <p className="font-semibold">Possible owner and tenant duplicate on the same land: {sharedWith.map((other) => other.raiserName).join(', ')}</p>
              {sharedClaims.length > 0 && <p role="alert" className="font-bold text-red-800">{Array.from(new Set(sharedClaims.map((entry) => entry.farmer_name))).join(', ')} already claimed this input under this program.</p>}
              <label className="mt-2 flex gap-2"><input required type="checkbox" /> I checked who farms this land. The owner and tenant are not both claiming for it.</label>
            </div>}
            {(sameSeason.length > 0 || earlier.length > 0) && <div className="rounded-lg bg-amber-100 p-3 text-amber-950">
              <p className="font-semibold">Already received {[...sameSeason.map((entry) => `${entry.item} (${amountText(entry.quantity, entry.unit)})${twinTags.has(entry.parcel_id || '') ? `, under ${entry.farmer_name}, ${entry.barangay}` : ''}`), ...earlier.map((entry) => `${entry.itemGiven} on ${entry.dateGiven || 'an unknown date'}`)].join(', ')}</p>
              <label className="mt-2 flex gap-2"><input required type="checkbox" /> {twinRelease ? 'As Central Admin, I checked that they are different people and approve this release.' : 'As Central Admin, I approve giving this input again.'}</label>
            </div>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Who received it?<input name="recipient" required minLength={2} defaultValue={chosen?.raiserName} className={field} /></label>
              <label className={label}>Number on the signed receipt<input name="acknowledgment" required minLength={3} className={field} />{lastReceipt && <span className="mt-1 block font-normal text-gov-muted">Last one saved: {lastReceipt}</span>}</label>
              <label className={label}>Why this farmer?<select required value={basis} onChange={(event) => setBasis(event.target.value)} className={field}><option value="">Choose a reason</option>{reasons.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
              <label className={label}>{basis === reasons[4] || over ? 'Explain the reason' : 'Note or approval number (optional)'}<input name="reason" required={basis === reasons[4] || over} minLength={basis === reasons[4] || over ? 12 : undefined} className={field} /></label>
            </div>
            <label className="flex gap-2 font-semibold"><input name="verified" required type="checkbox" /> The farmer received it and signed the receipt.</label>
            <button className="gov-btn gov-btn-primary min-h-11 w-full text-base sm:w-auto" disabled={busy}>{busy ? 'Saving…' : `Save: ${Number(quantity) > 0 ? amountText(Number(quantity), item.unit) + ' of ' : ''}${item.item}`}</button>
          </div>
        </Step>}
      </> : <Step title="What is the farmer asking for?">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{itemFields}{quantityField()}{unitField}
          <label className={label}>Season<input name="season" required defaultValue={season} list="distribution-seasons" className={field} /><datalist id="distribution-seasons">{getParcelSeasonOptions([parcel]).map((season) => <option key={season} value={season} />)}</datalist></label></div>
        {asked && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">This farmer already asked for {asked.entry.item} on {dayText(releaseDate(asked.entry.recorded_at))}. That request is still waiting, so there is no need for another.</p>}
        <button className="gov-btn gov-btn-primary mt-4 min-h-11" disabled={busy || !!asked}>{busy ? 'Saving…' : 'Save request'}</button>
      </Step>}
    </form>}

    {section === 'stock' && managed && <StockBatches data={aid.data!} stock={stock} isAdmin={isAdmin} onChanged={sync} warn={(entry) => [alerts(entry).state, alerts(entry).expiring].filter((text): text is string => !!text)}
      extra={(entry) => <div className="mt-1 space-y-2">{isAdmin && levelForm(entry)}<div className="flex flex-wrap gap-2">{isAdmin && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => addDelivery(entry)}>Add more</button>}<button type="button" className="gov-btn gov-btn-secondary" onClick={() => { setQuery(entry.item); movements.current?.scrollIntoView(); }}>See in and out</button></div></div>} />}
    {section === 'stock' && !managed && <section aria-label="What is left">
      {loading && !stock.length ? <p role="status" className={card}>Loading stock…</p> : !stock.length ? <p className={card}>Nothing in stock yet. {isAdmin && 'Add the first delivery below.'}</p> :
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{stock.map((entry) => {
          const delivered = moved(entry, 'Restock');
          const given = moved(entry, 'Release');
          const share = delivered > 0 ? Math.min(1, entry.quantity / delivered) : 1;
          const { state, expiring } = alerts(entry);
          return <li key={stockKey(entry)} className={card}>
            <div className="flex items-start justify-between gap-3"><h2 className="font-bold">{entry.item}</h2>{state && <span className={`shrink-0 rounded px-2 py-1 text-sm font-semibold ${entry.quantity <= 0 ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'}`}>{state}</span>}</div>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">{amountText(entry.quantity, entry.unit)}</p>
            <p className="text-sm text-gov-muted">{entry.category}{delivered > 0 && `, left from ${amountText(delivered, entry.unit)} delivered`}{given > 0 && `, ${amountText(given, entry.unit)} given out`}</p>
            {delivered > 0 && <div aria-hidden="true" className="mt-3 h-2 rounded bg-slate-200"><div className={`h-2 rounded ${share <= 0.2 ? 'bg-amber-500' : 'bg-gov-green'}`} style={{ width: `${share * 100}%` }} /></div>}
            {expiring && <p className="mt-2 text-sm font-semibold text-amber-900">{expiring}</p>}
            {isAdmin && levelForm(entry)}
            <div className="mt-4 flex flex-wrap gap-2">{isAdmin && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => addDelivery(entry)}>Add more</button>}
              <button type="button" className="gov-btn gov-btn-secondary" onClick={() => { setQuery(entry.item); movements.current?.scrollIntoView(); }}>See in and out</button></div>
          </li>;
        })}</ul>}
    </section>}
    {section === 'stock' && isAdmin && (adding || (loaded && !stock.length)) && <section ref={deliveryForm} className={card}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Add a delivery</h2>{stock.length > 0 && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setAdding(false)}>Close</button>}</div>
      <form onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{itemFields}{quantityField()}{unitField}</div>
        <p className="mt-2 min-h-5 text-sm text-gov-muted">{known ? `Already in stock. This adds to the ${amountText(known.quantity, known.unit)} left.` : delivery.item.trim() && 'This will be saved as a new item.'}</p>
        <details key={delivery.category} open={delivery.category === 'Pesticide' || undefined} className="mb-3"><summary className="cursor-pointer text-sm font-semibold text-gov-green">Supplier, batch and expiry {delivery.category === 'Pesticide' ? '(needed for pesticide)' : '(optional)'}</summary><div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>Supplier<input name="supplier" maxLength={120} className={field} /></label><label className={label}>Batch or lot number<input name="batch_no" required={delivery.category === 'Pesticide'} maxLength={80} className={field} /></label><label className={label}>{delivery.category === 'Seed' ? 'Good for planting until' : 'Expiry date'}<input name="expires_on" type="date" required={delivery.category === 'Pesticide'} className={field} /></label>
          {managed && <label className={label}>Delivery receipt number<input name="acknowledgment" maxLength={100} className={field} /></label>}
          {delivery.category !== 'Seed' && <><label className={label}>Brand<input name="brand" maxLength={80} className={field} /></label><label className={label}>Nutrients on the bag<input name="nutrients" maxLength={80} placeholder="For example 46-0-0" className={field} /></label></>}</div></details>
        <button className="gov-btn gov-btn-primary mt-2 min-h-11" disabled={busy}>{busy ? 'Saving…' : 'Add to stock'}</button>
      </form>
    </section>}

    {section === 'stock' && isAdmin && loaded && !managed && <SupplyPlan changes={changes} programs={openPrograms} parcels={available} stock={stock} sources={{ releases: log, history: subsidyHistory, claims: subsidyClaims }} />}

    {(section === 'stock' || !isAdmin) && <section ref={movements} aria-label={section === 'stock' ? 'Stock in and out' : 'All releases and requests'} className={`${card} scroll-mt-4`}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-bold">{section === 'stock' ? 'Stock in and out' : 'All releases and requests'}</h2>
        <label className={label}>Search<input type="search" className={field} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      </div>
      {loading ? <p role="status">Loading records…</p> : visibleLog.length === 0 ? <p className="text-sm">No records yet.</p> :
        <div className="max-h-[32rem] overflow-auto"><table className="stack-table w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-slate-100"><tr>{(section === 'stock' ? ['Date', 'What happened', 'Item', 'Quantity', ...(isAdmin ? ['Delete'] : [])] : ['Date', 'Farmer', 'What was given', 'Receipt']).map((name) => <th key={name} scope="col" className="p-3">{name}</th>)}</tr></thead>
          <tbody>{visibleLog.map((entry) => <tr key={entry.id} className="border-b border-gov-line align-top">
            <td className="whitespace-nowrap p-3">{new Date(entry.recorded_at).toLocaleDateString()}</td>
            {section === 'stock' ? <>
              <td className="p-3">{entry.entry_type === 'Restock' ? 'Delivery added' : entry.entry_type === 'Reversed' ? <>Reversed release of {farmButton(entry)}<span className="block">{entry.reversed_reason}</span></> : <>Given to {farmButton(entry)}</>}{entry.recorded_by && <span className="block text-gov-muted">Recorded by {entry.recorded_by}</span>}</td><td className="p-3">{entry.item}{entry.entry_type === 'Restock' && <span className="block text-gov-muted">{[entry.brand, entry.nutrients, entry.supplier && 'From ' + entry.supplier, entry.batch_no && 'Batch ' + entry.batch_no, entry.expires_on && 'Until ' + entry.expires_on].filter(Boolean).join(', ')}</span>}</td>
              <td data-label="Quantity" className={`p-3 font-semibold tabular-nums ${entry.entry_type === 'Restock' ? 'text-emerald-800' : ''}`}>{entry.entry_type === 'Restock' ? '+' : entry.entry_type === 'Reversed' ? 'Was ' : '−'}{amountText(entry.quantity, entry.unit)}</td>
              {isAdmin && <td className="p-3">{entry.entry_type !== 'Reversed' && <DeleteRecord reverse={managed && entry.entry_type === 'Release'} about={entry.entry_type === 'Restock' ? `the delivery of ${amountText(entry.quantity, entry.unit)}, ${entry.item}` : `the release to ${entry.farmer_name}`} signed onDelete={(why, returned) => removeEntry(entry.id, why, returned)} />}</td>}
            </> : <>
              <td className="p-3">{farmButton(entry)}<span className="block text-gov-muted">{entry.barangay}</span></td>
              <td className="p-3">{entry.item}, {amountText(entry.quantity, entry.unit)}<span className="block text-gov-muted">{entry.entry_type === 'Request' && 'Request only, '}{entry.entry_type === 'Reversed' && 'Reversed, '}{entry.season}</span></td>
              <td className="p-3">{entry.entry_type === 'Release' && <>{entry.acknowledgment}{entry.recorded_by && <span className="block text-gov-muted">Recorded by {entry.recorded_by}</span>}<button type="button" className="mt-1 block cursor-pointer font-semibold text-gov-green underline" onClick={() => receipt(entry)}>Print receipt</button></>}</td>
            </>}
          </tr>)}</tbody>
        </table></div>}
    </section>}
  </div>;
}
