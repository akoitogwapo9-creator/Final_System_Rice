import { emptyItem, itemDraft, itemPayload, itemProblem, programKind, programLabel } from '../data/assistance';
import { saveExcel, useAssistance } from '../utils/assistance';
import { ProgramPanel, ProgramSetupFields } from '../components/assistance/ProgramItems';
import type { ProgramSetup } from '../components/assistance/ProgramItems';
import { WaitingList } from '../components/assistance/WaitingList';
import { DistributionReport } from '../components/assistance/DistributionReport';
import { Fold } from '../components/Fold';
import { AssistanceLog } from '../components/assistance/AssistanceLog';
import { ApprovedAdvice } from '../components/CropAnalysis';
import { farmerKey, rsbsaReference } from '../data/officeRegistry';
import { AidFarmersTable, DeletedRecords, DeleteRecord, FarmerAidDialog } from '../components/AidRecords';
import { DuplicateAid } from '../components/DuplicateAid';
import { AidGuide } from '../components/AidGuide';
import { AidPriority } from '../components/AidPriority';
import { DistributionSummary } from '../components/DistributionSummary';
import { distributionBoard } from '../data/distributionBoard';
import { programWarnings } from '../data/aidRules';
import { useAllocationData } from '../utils/priorityChanges';
import { AidTotals, AID_LABELS } from '../components/AidTotals';
import { barangayTotals } from '../data/aidSummary';
import { findDuplicateAid, matchesWords, releaseDate, seasonKey } from '../data/aidPriority';
import { personKeys } from '../data/samePerson';
import { PageHead } from './OfficeViews';
import { ImportRecords } from '../components/ImportRecords';
import { cancelDistribution, reverseRelease, loadDistribution, printOfficeDocument } from '../utils/officeDistribution';
import { formatRegistryName } from '../data/registryPreferences';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BARANGAYS, getUserAssignedBarangays, isUserAuthorizedForBarangay, matchBarangay } from '../data/barangays';
import { SUBSIDY_CATEGORIES } from '../data/subsidies';
import type { PortalTab } from '../types';
import {
  FarmParcel,
  GovernmentSubsidyProgram,
  SubsidyCategory,
  SubsidyClaimRecord,
  SubsidyHistoryEntry
} from '../types';
import {
  OFFICE_INPUT_CLASS,
  OFFICE_LABEL_CLASS,
  OFFICE_SELECT_CLASS,
  OfficeModalHeader,
  OfficePanel
} from '../components/OfficeFormPrimitives';
import {
  Calendar,
  Check,
  Copy,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { SubsidyTalaanPrintModal } from '../components/SubsidyTalaanPrintModal';

type ClaimStatusFilter = 'all' | 'pending' | 'claimed';
type SubsidiesViewMode = 'checklist' | 'priority' | 'history';

const QUICK_QTY_CHIPS = [
  '1 bag',
  '2 bags',
  '3 bags',
  '4 bags',
  '20 kg seeds',
  '40 kg seeds',
  '1 pack'
];

/**
 * Shared one-click quantity preset selector used by both claim & giveaway log modals.
 */
const QuickQuantityChips: React.FC<{
  value: string;
  suggested?: string;
  onSelect: (qty: string) => void;
}> = ({ value, suggested, onSelect }) => (
  <div className="flex flex-wrap gap-1.5 mt-1.5">
    {suggested && (
      <button
        type="button"
        onClick={() => onSelect(suggested)}
        className="px-2 py-0.5 rounded-sm border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[10.5px] font-semibold cursor-pointer"
      >
        Suggested: {suggested}
      </button>
    )}
    {QUICK_QTY_CHIPS.map((preset) => (
      <button
        key={preset}
        type="button"
        onClick={() => onSelect(preset)}
        className={`px-2 py-0.5 rounded-sm border text-[10.5px] font-semibold cursor-pointer transition ${
          value === preset
            ? 'bg-emerald-800 text-white border-emerald-900'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        {preset}
      </button>
    ))}
  </div>
);

/**
 * Computes a clean suggested release quantity when a program defines a per-hectare rate
 * (e.g. "2 bags / ha" on a 1.25 ha parcel yields "2.5 bags").
 */
const computeSuggestedQuantity = (defaultQuantity: string, areaHa: number): string => {
  const match = defaultQuantity.match(/(\d+(?:\.\d+)?)\s*(bags?|sacks?|kg|packs?|bottles?)\s*\/\s*ha/i);
  if (!match || !areaHa || areaHa <= 0) return defaultQuantity;
  const rate = Number(match[1]);
  const unit = match[2];
  const calculated = Math.max(0.5, Math.round(rate * areaHa * 2) / 2);
  return `${calculated} ${unit}`;
};

interface ProgramFormDraft {
  id?: string;
  title: string;
  category: SubsidyCategory;
  itemDescription: string;
  defaultQuantity: string;
  fundingSource: string;
  season: string;
  targetBarangay: string;
  distributionDate: string;
  venue: string;
  bring: string;
  showPublic: boolean;
  status: 'Active' | 'Completed' | 'Upcoming';
}

interface ClaimModalState {
  parcel: FarmParcel;
  claimed: boolean;
  inputType: SubsidyCategory;
  itemGiven: string;
  claimedAt: string;
  quantityReceived: string;
  releasedBy: string;
  slipOrVoucherNo: string;
  recipientName: string;
  remarks: string;
}

interface PreviousGiveawayDraft {
  parcelTag: string;
  inputType: SubsidyCategory;
  itemGiven: string;
  quantityGiven: string;
  dateGiven: string;
  programTitle: string;
  fundingSource: string;
  releasedBy: string;
  slipOrVoucherNo: string;
  recipientName: string;
  remarks: string;
}

const CATEGORY_BADGE_STYLES: Record<SubsidyCategory, string> = {
  'Seedlings / Seeds': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Fertilizer: 'bg-amber-50 text-amber-800 border-amber-200',
  Pesticide: 'bg-red-50 text-red-800 border-red-200',
  'Farm Input Pack': 'bg-blue-50 text-blue-800 border-blue-200',
  'Cash / Voucher': 'bg-violet-50 text-violet-800 border-violet-200'
};

const releaseDay = (date: string) => {
  const day = new Date(date + 'T12:00:00');
  return Number.isNaN(day.getTime()) ? date : day.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

function ProgramSummary({ programs, served }: { programs: GovernmentSubsidyProgram[]; served: number }) {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const next = programs.filter((program) => program.status !== 'Completed' && program.distributionDate >= today).sort((a, b) => a.distributionDate.localeCompare(b.distributionDate))[0];
  const cells = [['Open programs', programs.filter((program) => program.status === 'Active').length], ['Farmers served by open programs', served],
    ['Next release day', next ? releaseDay(next.distributionDate) : 'None set'], ['Shown on the landing page', programs.filter((program) => program.showPublic && program.status !== 'Completed').length]];
  return <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg border border-gov-line bg-white p-4 sm:p-5 lg:grid-cols-4">{cells.map(([name, value]) =>
    <div key={name}><dt className="text-sm text-gov-muted">{name}</dt><dd className="mt-0.5 text-2xl font-extrabold tabular-nums">{value}</dd></div>)}</dl>;
}

const newSetup = (): ProgramSetup => ({ items: [emptyItem()], aidStatus: 'Draft', approvalRef: '', startsOn: '', endsOn: '', repeatNote: '', description: '' });

const csvCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

/**
 * Municipal Agriculture Office official distribution ledger (Talaan) for tracking
 * government-provided seedlings, fertilizer, and farm input distributions across
 * registered riceland owners, including release dates, voucher numbers, and full history.
 */
export const SubsidiesView: React.FC<{section:SubsidiesViewMode;onOpen:(tab:PortalTab)=>void;onRelease:(program:string,parcel:string)=>void}> = ({section,onOpen,onRelease}) => {
  const {
    currentUser,
    municipalBranding,
    parcels,
    seasons,
    permissions,
    subsidyPrograms,
    subsidyClaims: legacyClaims,
    subsidyHistory,
    addSubsidyProgram,
    updateSubsidyProgram,
    deleteSubsidyProgram,
    setOwnerSubsidyClaim,
    bulkMarkSubsidyClaims,
    addSubsidyHistoryEntry,
    deleteSubsidyHistoryEntry,
    registryPreferences
  } = useApp();

  const todayIso = () => releaseDate(new Date().toISOString());

  const [receipts,setReceipts] = useState<SubsidyClaimRecord[]>([]);
  const [ledgerError,setLedgerError] = useState(false);
  const [version,setVersion] = useState(0);
  useEffect(()=>{
    let active=true;
    loadDistribution(true).then(entries=>{
      if(active)setReceipts(entries.filter(e=>e.received && e.program_id).map(e=>({
        id:e.id,programId:e.program_id!,parcelTag:e.parcel_id!,rsbsaNo:'',ownerName:e.farmer_name||'',
        barangay:e.barangay||'',claimed:true,claimedAt:releaseDate(e.recorded_at),quantityReceived:e.quantity+' '+e.unit,
        recipientName:e.recipient,slipOrVoucherNo:e.acknowledgment,releasedBy:e.recorded_by,
        itemGiven:e.item,inputType:programKind(e.category),remarks:e.allocation_reason||'',updatedAt:e.recorded_at
      })));
    }).catch(()=>{if(active)setLedgerError(true)});
    return ()=>{active=false};
  },[version]);
  const subsidyClaims=useMemo(()=>[...legacyClaims,...receipts],[legacyClaims,receipts]);
  const allocation = useAllocationData();
  const aidSources = useMemo(() => ({ releases: [], history: subsidyHistory, claims: subsidyClaims }), [subsidyHistory, subsidyClaims]);
  // One count for every table, card and list, so the numbers always agree.
  const boards = useMemo(() => new Map(subsidyPrograms.map((program) => [program.id, distributionBoard({ program, parcels, stock: allocation.stock, changes: allocation.changes, ...aidSources })])), [subsidyPrograms, parcels, allocation.stock, allocation.changes, aidSources]);
  const assignedBrgys = useMemo(() => getUserAssignedBarangays(currentUser), [currentUser]);
  const isLftUser = Boolean(
    assignedBrgys && assignedBrgys.length > 0 && currentUser?.role === 'Barangay Focal Person'
  );

  const viewMode = section;
  // The assistance module: every item counted on its own. Older screens stay until its SQL is installed.
  const aid = useAssistance();
  const [setup, setSetup] = useState<ProgramSetup>(newSetup);
  const [programError, setProgramError] = useState('');
  const [savingProgram, setSavingProgram] = useState(false);
  const [historyTable, setHistoryTable] = useState<'farmers' | 'releases' | 'log'>('farmers');
  const [repeatOk, setRepeatOk] = useState('');
  const [selectedProgramId, setSelectedProgramId] = useState<string>(
    () => {
      let last: string | null = null;
      try { last = sessionStorage.getItem('silago_program'); } catch {}
      return (subsidyPrograms.find((p) => p.id === last) || subsidyPrograms.find((p) => p.status === 'Active') || subsidyPrograms[0])?.id || '';
    }
  );
  // Keeps the same program chosen when moving between the assistance pages.
  useEffect(() => { try { if (selectedProgramId) sessionStorage.setItem('silago_program', selectedProgramId); } catch {} }, [selectedProgramId]);
  const [quickDateGiven, setQuickDateGiven] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [barangayFilter, setBarangayFilter] = useState<string>(() => {
    const assigned = getUserAssignedBarangays(currentUser);
    if (assigned && assigned.length > 0 && currentUser?.role === 'Barangay Focal Person') {
      return 'ASSIGNED';
    }
    return 'All';
  });

  useEffect(() => {
    const assigned = getUserAssignedBarangays(currentUser);
    if (assigned && assigned.length > 0 && currentUser?.role === 'Barangay Focal Person') {
      setBarangayFilter('ASSIGNED');
    } else {
      setBarangayFilter('All');
    }
  }, [currentUser]);
  const [statusFilter, setStatusFilter] = useState<ClaimStatusFilter>('all');
  const [programQuery, setProgramQuery] = useState('');
  const [programStatus, setProgramStatus] = useState<'' | GovernmentSubsidyProgram['status']>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [noReceipt, setNoReceipt] = useState(false);
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'All' | SubsidyCategory>('All');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [payrollNo, setPayrollNo] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteProgramId, setConfirmDeleteProgramId] = useState<string | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [programDraft, setProgramDraft] = useState<ProgramFormDraft>({
    title: '',
    category: 'Seedlings / Seeds',
    itemDescription: '',
    defaultQuantity: '2 bags',
    fundingSource: 'DA / LGU-Silago MAO',
    season: seasons[0] || 'Wet Season (WS) 2026',
    targetBarangay: 'All Barangays',
    distributionDate: todayIso(),
    venue: '',
    bring: '',
    showPublic: true,
    status: 'Active'
  });

  const [claimModal, setClaimModal] = useState<ClaimModalState | null>(null);
  const [historyOwnerParcel, setHistoryOwnerParcel] = useState<FarmParcel | null>(null);
  const [logGiveawayOpen, setLogGiveawayOpen] = useState(false);
  useEffect(() => {
    if (!historyOwnerParcel) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setHistoryOwnerParcel(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [historyOwnerParcel]);
  const [logGiveawayDraft, setLogGiveawayDraft] = useState<PreviousGiveawayDraft>({
    parcelTag: '',
    inputType: 'Fertilizer',
    itemGiven: '',
    quantityGiven: '2 bags',
    dateGiven: todayIso(),
    programTitle: 'Previous Government Rice Subsidy',
    fundingSource: 'DA / LGU-Silago',
    releasedBy: currentUser?.name || 'MAO Staff',
    slipOrVoucherNo: '',
    recipientName: 'Owner (Self)',
    remarks: ''
  });

  /** Opens the ranked list right away. The program travels the same way as the shared choice. */
  const prioritize = (id: string) => { try { sessionStorage.setItem('silago_program', id); sessionStorage.setItem('silago_prioritize', id); } catch {} setSelectedProgramId(id); onOpen('aid_priority'); };
  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 7000);
  };

  const selectedProgram = useMemo(
    () =>
      subsidyPrograms.find((p) => p.id === selectedProgramId) ||
      subsidyPrograms[0] ||
      null,
    [subsidyPrograms, selectedProgramId]
  );

  // Active registered riceland parcels sorted cleanly by owner name
  const activeParcels = useMemo(
    () =>
      parcels
        .filter((p) => !p.isArchived)
        .slice()
        .sort((a, b) => (a.raiserName || '').localeCompare(b.raiserName || '')),
    [parcels]
  );

  // Respect program barangay targeting (if set to a specific barangay)
  const programEligibleParcels = useMemo(() => {
    const eligible = activeParcels.filter(p=>(!selectedProgram || selectedProgram.targetBarangay==='All Barangays' ||
      matchBarangay(p.barangay,selectedProgram.targetBarangay)) && (barangayFilter==='All' || (barangayFilter==='ASSIGNED' ?
        isUserAuthorizedForBarangay(currentUser,p.barangay) : matchBarangay(p.barangay,barangayFilter))));
    return Array.from(new Map(eligible.map(p=>[farmerKey(p),p])).values());
  }, [activeParcels, selectedProgram, barangayFilter,currentUser]);

  const selectedClaimMap = useMemo(() => {
    const map = new Map<string, SubsidyClaimRecord>();
    if (!selectedProgram) return map;
    for (const c of subsidyClaims) {
      if (c.programId === selectedProgram.id) {
        const source = parcels.find(p=>p.tagNumber===c.parcelTag);
        const target = source && programEligibleParcels.find(p=>farmerKey(p)===farmerKey(source));
        const tag = target?.tagNumber || c.parcelTag;
        if (!map.has(tag) || c.claimed) map.set(tag,c);
      }
    }
    return map;
  }, [subsidyClaims, selectedProgram, parcels, programEligibleParcels]);

  // Combined timeline of previous government giveaways per riceland owner (history + any legacy claims)
  const unifiedHistoryEntries = useMemo(() => {
    const programLookup = new Map(subsidyPrograms.map((p) => [p.id, p]));
    const byId = new Map<string, SubsidyHistoryEntry>();
    for (const entry of subsidyHistory) {
      byId.set(entry.id, entry);
    }
    for (const claim of subsidyClaims) {
      if (!claim.claimed) continue;
      const histKey = `hist::${claim.id}`;
      if (byId.has(histKey)) continue;
      const program = programLookup.get(claim.programId);
      byId.set(histKey, {
        id: histKey,
        programId: claim.programId,
        programTitle: program?.title || 'Government Assistance Program',
        fundingSource: program?.fundingSource || 'DA / LGU-Silago',
        parcelTag: claim.parcelTag,
        rsbsaNo: claim.rsbsaNo,
        ownerName: claim.ownerName,
        barangay: claim.barangay,
        inputType: claim.inputType || program?.category || 'Seedlings / Seeds',
        itemGiven: claim.itemGiven || program?.itemDescription || program?.title || 'Agricultural Input',
        quantityGiven: claim.quantityReceived || program?.defaultQuantity || '1 unit',
        dateGiven: claim.claimedAt || '',
        releasedBy: claim.releasedBy || 'MAO Staff',
        slipOrVoucherNo: claim.slipOrVoucherNo || '',
        recipientName: claim.recipientName || 'Owner (Self)',
        remarks: claim.remarks || '',
        recordedAt: claim.updatedAt
      });
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.dateGiven || b.recordedAt || '').localeCompare(a.dateGiven || a.recordedAt || '')
    );
  }, [subsidyHistory, subsidyClaims, subsidyPrograms]);

  const ledgerIds = useMemo(() => new Set(receipts.map((entry) => `hist::${entry.id}`)), [receipts]);
  const duplicates = useMemo(() => {
    const people = personKeys(parcels);
    const byTag = new Map(parcels.map((p) => [p.tagNumber, people.get(farmerKey(p)) || farmerKey(p)]));
    return findDuplicateAid(unifiedHistoryEntries.map((entry) => ({ ...entry, farmer: byTag.get(entry.parcelTag) || rsbsaReference(entry.rsbsaNo) || entry.parcelTag, category: entry.inputType, date: entry.dateGiven })));
  }, [parcels, unifiedHistoryEntries]);
  /** Any record at all, also from farmers who left the registry. Used only to protect a program from being deleted. */
  const claimedFarmers = (programId: string) => new Set(subsidyClaims.filter((claim) => claim.programId === programId && claim.claimed)
    .map((claim) => { const parcel = parcels.find((item) => item.tagNumber === claim.parcelTag); return parcel ? farmerKey(parcel) : claim.parcelTag; })).size;
  const servedByOpen = useMemo(() => new Set(subsidyPrograms.filter((program) => program.status === 'Active').flatMap((program) => boards.get(program.id)!.rows.filter((row) => row.status === 'Received').map((row) => row.key))).size, [subsidyPrograms, boards]);
  /** The approved plan decides when there is one, so the button, the count and the label always agree. */
  const statusOf = (program: GovernmentSubsidyProgram): GovernmentSubsidyProgram['status'] => {
    const plan = aid.data?.programs.find((item) => item.id === program.id);
    if (!plan || plan.cash || !plan.items.length) return program.status;
    return ['Active', 'Temporarily Out of Stock'].includes(plan.status) ? 'Active' : ['Completed', 'Closed', 'Cancelled'].includes(plan.status) ? 'Completed' : 'Upcoming';
  };
  const shownPrograms = subsidyPrograms.filter((program) => (!programStatus || statusOf(program) === programStatus) &&
    matchesWords(`${program.title} ${program.itemDescription} ${program.season} ${program.targetBarangay} ${program.fundingSource}`, programQuery));
  const recentCash = (parcel: FarmParcel) => unifiedHistoryEntries.find((entry) => entry.inputType === 'Cash / Voucher' && entry.programId !== selectedProgram?.id &&
    Date.now() - Date.parse(entry.dateGiven) <= 120 * 86400000 && parcels.some((item) => item.tagNumber === entry.parcelTag && farmerKey(item) === farmerKey(parcel)));
  /** Cash from another program in the last 4 months needs a second, deliberate click. */
  const stopRepeatCash = (parcel: FarmParcel) => {
    const earlier = recentCash(parcel);
    const key = 'cash/' + selectedProgram?.id + '/' + parcel.tagNumber;
    if (!earlier || repeatOk === key) return false;
    setRepeatOk(key);
    showNotice(`${parcel.raiserName} received ${earlier.itemGiven} on ${earlier.dateGiven} from ${earlier.programTitle}. Click again only if the MAO approved another release.`);
    return true;
  };
  const removeButton = (entry: SubsidyHistoryEntry) => <DeleteRecord about={`${entry.itemGiven}, ${entry.ownerName}`} signed={ledgerIds.has(entry.id)} reverse={aid.ready && ledgerIds.has(entry.id)} onDelete={async (why, returned) => {
    if (aid.ready && ledgerIds.has(entry.id)) { await reverseRelease(entry.id.slice(6), why, returned); setVersion((value) => value + 1); await aid.reload(); showNotice('Release reversed. The record stays in the history.'); return; }
    if (ledgerIds.has(entry.id)) { await cancelDistribution(entry.id.slice(6), why); setVersion((value) => value + 1); }
    else deleteSubsidyHistoryEntry(entry.id);
    showNotice('Record deleted.');
  }} />;

  /** The chosen program in the assistance module. Cash programs keep their own list. */
  const managed = aid.data?.programs.find((item) => item.id === selectedProgram?.id && !item.cash);

  const historyByParcel = useMemo(() => {
    const grouped = new Map<string, SubsidyHistoryEntry[]>();
    for (const item of unifiedHistoryEntries) {
      const source=parcels.find(p=>p.tagNumber===item.parcelTag);
      const tag=(source && programEligibleParcels.find(p=>farmerKey(p)===farmerKey(source))?.tagNumber)||item.parcelTag;
      const list = grouped.get(tag) || [];
      list.push(item);
      grouped.set(tag, list);
    }
    return grouped;
  }, [unifiedHistoryEntries,parcels,programEligibleParcels]);

  // Apply search, barangay, and claim status filters for Checklist view
  const filteredParcels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return programEligibleParcels.filter((p) => {
      if (barangayFilter === 'ASSIGNED') {
        if (!isUserAuthorizedForBarangay(currentUser, p.barangay)) {
          return false;
        }
      } else if (barangayFilter !== 'All' && !matchBarangay(p.barangay, barangayFilter)) {
        return false;
      }
      const claim = selectedClaimMap.get(p.tagNumber);
      const isClaimed = Boolean(claim?.claimed);
      if (statusFilter === 'claimed' && !isClaimed) return false;
      if (statusFilter === 'pending' && isClaimed) return false;

      if (!q) return true;
      const haystack = `${p.raiserName} ${p.swineNameOrId} ${p.tagNumber} ${p.barangay} ${p.contactNumber || ''} ${p.variety || p.breed || ''} ${claim?.slipOrVoucherNo || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [programEligibleParcels, barangayFilter, statusFilter, searchQuery, selectedClaimMap, currentUser]);

  // Apply filters for Previous Give-aways History view
  const filteredHistoryEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedHistoryEntries.filter((entry) => {
      if (noReceipt && entry.slipOrVoucherNo?.trim()) return false;
      if (historyTypeFilter !== 'All' && entry.inputType !== historyTypeFilter) return false;
      if (dateFrom && !(entry.dateGiven >= dateFrom) || dateTo && !(entry.dateGiven && entry.dateGiven <= dateTo)) return false;
      if (barangayFilter === 'ASSIGNED') {
        if (!isUserAuthorizedForBarangay(currentUser, entry.barangay)) return false;
      } else if (barangayFilter !== 'All' && !matchBarangay(entry.barangay, barangayFilter)) {
        return false;
      }
      if (!q) return true;
      const haystack = `${entry.ownerName.toUpperCase()} ${entry.rsbsaNo} ${entry.parcelTag} ${entry.barangay} ${entry.inputType} ${entry.itemGiven} ${entry.programTitle} ${entry.fundingSource} ${entry.slipOrVoucherNo || ''} ${entry.recipientName || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [unifiedHistoryEntries, historyTypeFilter, barangayFilter, searchQuery, currentUser, dateFrom, dateTo, noReceipt]);
  const withoutReceipt = unifiedHistoryEntries.filter((entry) => !entry.slipOrVoucherNo?.trim()).length;

  const historyTotals = useMemo(() => {
    const byTag = new Map(parcels.map((p) => [p.tagNumber, farmerKey(p)]));
    return barangayTotals(filteredHistoryEntries.map((entry) => ({ farmer: byTag.get(entry.parcelTag) || rsbsaReference(entry.rsbsaNo) || entry.parcelTag, barangay: entry.barangay, category: entry.inputType })));
  }, [filteredHistoryEntries, parcels]);
  const printHistory = () => {
    try {
      printOfficeDocument({ title: 'Assistance History Report', landscape: true, sections: [
        { title: `Farmers served by barangay, ${dateFrom || 'start of records'} to ${dateTo || todayIso()}`, rows: [['Barangay', 'Farmers', ...AID_LABELS], ...historyTotals.map((row) => [row.name, row.farmers, ...row.kinds])] },
        { title: `Releases, ${filteredHistoryEntries.length}`, rows: [['Date', 'Farmer', 'Barangay', 'What was given', 'Quantity', 'Program', 'Receipt'], ...filteredHistoryEntries.map((entry) => [entry.dateGiven || 'No date', entry.ownerName, entry.barangay, entry.itemGiven, entry.quantityGiven, entry.programTitle, entry.slipOrVoucherNo || 'None recorded'])] }
      ], signatories: ['Prepared by', 'Verified by', 'Noted by the Municipal Agriculturist'] });
    } catch (reason) { showNotice(reason instanceof Error ? reason.message : 'The report could not be printed.'); }
  };
  /** Opens everything one farmer received. */
  const openFarmer = (entry: SubsidyHistoryEntry) => {
    const source = parcels.find((p) => p.tagNumber === entry.parcelTag);
    if (source) setHistoryOwnerParcel(programEligibleParcels.find((p) => farmerKey(p) === farmerKey(source)) || source);
  };

  // Program KPI stats
  const stats = useMemo(() => {
    let claimedCount = 0;
    let totalHa = 0;
    const targetParcels = programEligibleParcels.filter((p) => {
      if (barangayFilter === 'ASSIGNED') {
        return isUserAuthorizedForBarangay(currentUser, p.barangay);
      }
      if (barangayFilter !== 'All') {
        return matchBarangay(p.barangay, barangayFilter);
      }
      return true;
    });

    for (const p of targetParcels) {
      totalHa += activeParcels.filter(x=>farmerKey(x)===farmerKey(p) &&
        (!selectedProgram||selectedProgram.targetBarangay==='All Barangays'||matchBarangay(x.barangay,selectedProgram.targetBarangay)) &&
        (barangayFilter==='All'||(barangayFilter==='ASSIGNED'?isUserAuthorizedForBarangay(currentUser,x.barangay):matchBarangay(x.barangay,barangayFilter))))
        .reduce((total,x)=>total+Number(x.areaHa||x.weightKg||0),0);
      if (selectedClaimMap.get(p.tagNumber)?.claimed) claimedCount += 1;
    }
    const eligibleCount = targetParcels.length;
    const pendingCount = Math.max(0, eligibleCount - claimedCount);
    const coveragePct = eligibleCount > 0 ? Math.round((claimedCount / eligibleCount) * 100) : 0;
    return { eligibleCount, claimedCount, pendingCount, coveragePct, totalHa };
  }, [programEligibleParcels, selectedClaimMap, barangayFilter, currentUser]);

  // Program modal helpers
  const openCreateProgram = () => {
    const defaultBrgy =
      !permissions.isCentralAdmin && currentUser?.barangay ? currentUser.barangay : 'All Barangays';
    setProgramDraft({
      title: '',
      category: 'Seedlings / Seeds',
      itemDescription: '',
      defaultQuantity: '2 bags / ha',
      fundingSource: 'DA / LGU-Silago MAO',
      season: seasons[0] || 'Wet Season (WS) 2026',
      targetBarangay: defaultBrgy,
      distributionDate: todayIso(),
      venue: '',
      bring: '',
      showPublic: true,
      status: 'Active'
    });
    setSetup(newSetup()); setProgramError('');
    setProgramModalOpen(true);
  };

  const openEditProgram = (program: GovernmentSubsidyProgram) => {
    setProgramDraft({
      id: program.id,
      title: program.title,
      category: program.category,
      itemDescription: program.itemDescription,
      defaultQuantity: program.defaultQuantity,
      fundingSource: program.fundingSource,
      season: program.season,
      targetBarangay: program.targetBarangay,
      distributionDate: program.distributionDate,
      venue: program.venue || '',
      bring: program.bring || '',
      showPublic: program.showPublic === true,
      status: program.status
    });
    const known = aid.data?.programs.find((item) => item.id === program.id);
    setSetup(known ? { items: known.items.length ? known.items.map(itemDraft) : [emptyItem(program.category === 'Fertilizer' ? 'Fertilizer' : program.category === 'Pesticide' ? 'Pesticide' : 'Seed')], aidStatus: known.status, approvalRef: known.approval_ref, startsOn: known.starts_on || '', endsOn: known.ends_on || '', repeatNote: known.repeat_note, description: known.description } : newSetup());
    setProgramError('');
    setProgramModalOpen(true);
  };

  /** Same details for a new season. Nobody is marked as served in the copy. */
  const copyProgram = (program: GovernmentSubsidyProgram) => {
    openEditProgram(program);
    setProgramDraft((draft) => ({ ...draft, id: undefined, season: seasons[0] || draft.season, distributionDate: '', status: 'Upcoming' }));
    setSetup((old) => ({ ...old, items: old.items.map((item) => ({ ...item, listed: 0 })), aidStatus: 'Draft', approvalRef: '', startsOn: '', endsOn: '', repeatNote: '' }));
  };

  const managedDraft = aid.ready && programDraft.category !== 'Cash / Voucher';
  const similarProgram = programModalOpen && !managedDraft && subsidyPrograms.find((program) => program.id !== programDraft.id && program.status !== 'Completed' && program.category === programDraft.category &&
    seasonKey(program.season) === seasonKey(programDraft.season) && (program.targetBarangay === programDraft.targetBarangay || [program.targetBarangay, programDraft.targetBarangay].includes('All Barangays')));

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!programDraft.title.trim() || savingProgram) return;
    const missing = managedDraft ? setup.items.map(itemProblem).find(Boolean) : '';
    if (missing) { setProgramError(missing); return; }
    setProgramError('');
    const payload = {
      title: programDraft.title.trim(),
      category: programDraft.category,
      itemDescription: programDraft.itemDescription.trim() || programDraft.title.trim(),
      defaultQuantity: programDraft.defaultQuantity.trim() || '1 unit',
      fundingSource: programDraft.fundingSource.trim() || 'Government Assistance',
      season: programDraft.season,
      targetBarangay: programDraft.targetBarangay,
      distributionDate: programDraft.distributionDate,
      venue: programDraft.venue.trim(),
      bring: programDraft.bring.trim(),
      showPublic: programDraft.showPublic,
      status: programDraft.status
    };
    if (managedDraft) {
      payload.itemDescription = setup.items.map((item) => item.generic.trim()).join(', ');
      payload.defaultQuantity = setup.items.map((item) => item.basis === 'Assessment' ? 'After a field check' : `${item.rate} ${item.unit}${item.basis === 'Per hectare' ? ' / ha' : ''}`).join(', ');
    }
    const extra = managedDraft ? { aidStatus: setup.aidStatus, approvalRef: setup.approvalRef, startsOn: setup.startsOn, endsOn: setup.endsOn, repeatNote: setup.repeatNote, description: setup.description.trim(), items: setup.items.map(itemPayload) } : undefined;
    setSavingProgram(true);
    if (programDraft.id) {
      const problem = await updateSubsidyProgram(programDraft.id, payload, extra);
      if (problem) { setProgramError(problem); setSavingProgram(false); return; }
      showNotice(`Updated "${payload.title}".`);
    } else {
      const created = await addSubsidyProgram(payload, extra);
      if (created.error) { setProgramError(created.error); setSavingProgram(false); return; }
      setSelectedProgramId(created.id);
      showNotice(`Added assistance program: "${payload.title}".`);
    }
    setSavingProgram(false);
    setProgramModalOpen(false);
    await aid.reload();
  };

  /** Marking as received always asks for the signed receipt. Undo clears the mark. */
  const handleQuickMark = (parcel: FarmParcel, claimed: boolean) => {
    if (!selectedProgram) return;
    if (claimed) { openClaimDetailsModal(parcel); return; }
    setOwnerSubsidyClaim(selectedProgram.id, parcel, { claimed, inputType: selectedProgram.category, itemGiven: selectedProgram.itemDescription || selectedProgram.title, claimedAt: '', quantityReceived: '', recipientName: '' });
    showNotice(`${parcel.raiserName} is back to not yet received.`);
  };

  /** Why this farmer cannot receive yet, from the same list as Prioritize. */
  const heldBack = (parcel: FarmParcel) => {
    const row = selectedProgram && boards.get(selectedProgram.id)?.rows.find((item) => item.parcels.some((lot) => lot.tagNumber === parcel.tagNumber));
    return row && row.status !== 'Received' && (row.stop || row.status === 'Not eligible') ? row.hold || 'This farmer is not eligible for this program.' : '';
  };

  const openClaimDetailsModal = (parcel: FarmParcel) => {
    if (!selectedProgram) return;
    const existing = selectedClaimMap.get(parcel.tagNumber);
    const held = existing?.claimed ? '' : heldBack(parcel);
    if (held) { showNotice(`${parcel.raiserName} cannot receive yet. ${held} Click Prioritize to settle it.`); return; }
    const areaHa = Number(parcel.areaHa || parcel.weightKg || 0);
    const suggestedQty = computeSuggestedQuantity(selectedProgram.defaultQuantity, areaHa);
    setClaimModal({
      parcel,
      claimed: true,
      inputType: existing?.inputType || selectedProgram.category,
      itemGiven: existing?.itemGiven || selectedProgram.itemDescription || selectedProgram.title,
      claimedAt: existing?.claimedAt || quickDateGiven || todayIso(),
      quantityReceived: existing?.quantityReceived || suggestedQty,
      releasedBy: existing?.releasedBy || currentUser?.name || 'MAO Staff',
      slipOrVoucherNo: existing?.slipOrVoucherNo || '',
      recipientName: existing?.recipientName || 'Owner (Self)',
      remarks: existing?.remarks || ''
    });
  };

  const handleSaveClaimModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimModal || !selectedProgram) return;
    const isNew = claimModal.claimed && !selectedClaimMap.get(claimModal.parcel.tagNumber)?.claimed;
    const reference = claimModal.slipOrVoucherNo.trim().toLowerCase();
    if (isNew && selectedProgram.status !== 'Active') { showNotice('This program is not open, so no new release can be recorded.'); return; }
    if (claimModal.claimed && !reference) { showNotice('Type the number on the signed receipt first.'); return; }
    if (isNew && unifiedHistoryEntries.some((entry) => entry.inputType === claimModal.inputType && entry.slipOrVoucherNo?.trim().toLowerCase() === reference)) { showNotice('That receipt number is already used. Check the History.'); return; }
    if (isNew && stopRepeatCash(claimModal.parcel)) return;
    setOwnerSubsidyClaim(selectedProgram.id, claimModal.parcel, {
      claimed: claimModal.claimed,
      inputType: claimModal.inputType,
      itemGiven: claimModal.itemGiven.trim() || selectedProgram.itemDescription,
      claimedAt: claimModal.claimedAt || todayIso(),
      quantityReceived: claimModal.quantityReceived.trim() || selectedProgram.defaultQuantity,
      releasedBy: claimModal.releasedBy.trim() || currentUser?.name || 'MAO Staff',
      slipOrVoucherNo: claimModal.slipOrVoucherNo.trim(),
      recipientName: claimModal.recipientName.trim() || 'Owner (Self)',
      remarks: claimModal.remarks.trim()
    });
    showNotice(
      claimModal.claimed
        ? `Saved claim record for ${claimModal.parcel.raiserName} (${claimModal.inputType} • ${claimModal.claimedAt}).`
        : `Updated ${claimModal.parcel.raiserName} to Pending.`
    );
    setClaimModal(null);
  };

  const openLogPreviousGiveaway = (preselectedParcel?: FarmParcel) => {
    setLogGiveawayDraft({
      parcelTag: preselectedParcel?.tagNumber || '',
      inputType: 'Fertilizer',
      itemGiven: '',
      quantityGiven: '',
      dateGiven: todayIso(),
      programTitle: 'Previous Government Input Distribution',
      fundingSource: 'DA / LGU-Silago MAO',
      releasedBy: currentUser?.name || 'MAO Staff',
      slipOrVoucherNo: '',
      recipientName: 'Owner (Self)',
      remarks: ''
    });
    setLogGiveawayOpen(true);
  };

  const handleSavePreviousGiveaway = (e: React.FormEvent) => {
    e.preventDefault();
    const parcel = activeParcels.find((p) => p.tagNumber === logGiveawayDraft.parcelTag);
    if (!parcel) return;
    if (!logGiveawayDraft.slipOrVoucherNo.trim() || unifiedHistoryEntries.some(h=>h.slipOrVoucherNo?.trim().toLowerCase()===logGiveawayDraft.slipOrVoucherNo.trim().toLowerCase() && h.inputType===logGiveawayDraft.inputType)) {
      showNotice('Enter a unique signed receipt reference for this input.'); return;
    }
    const sameKind = unifiedHistoryEntries.filter((entry) => entry.inputType === logGiveawayDraft.inputType && parcels.some((item) => item.tagNumber === entry.parcelTag && farmerKey(item) === farmerKey(parcel)));
    if (sameKind.some((entry) => entry.dateGiven === logGiveawayDraft.dateGiven)) {
      showNotice(`${parcel.raiserName} already has a ${logGiveawayDraft.inputType} record on that date.`); return;
    }
    const near = sameKind.find((entry) => Math.abs(Date.parse(entry.dateGiven) - Date.parse(logGiveawayDraft.dateGiven)) <= 120 * 86400000);
    const repeatKey = [parcel.tagNumber, logGiveawayDraft.inputType, logGiveawayDraft.dateGiven].join('/');
    if (near && repeatOk !== repeatKey) {
      setRepeatOk(repeatKey);
      showNotice(`${parcel.raiserName} received ${near.itemGiven} on ${near.dateGiven}. Save again only if this is a different release.`); return;
    }
    const saved = addSubsidyHistoryEntry(
      {
        programTitle: logGiveawayDraft.programTitle.trim() || 'Government Assistance',
        fundingSource: logGiveawayDraft.fundingSource.trim() || 'DA / LGU-Silago',
        parcelTag: parcel.tagNumber,
        rsbsaNo: parcel.swineNameOrId || parcel.rsbsa_no || '',
        ownerName: formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames),
        barangay: parcel.barangay,
        inputType: logGiveawayDraft.inputType,
        itemGiven: logGiveawayDraft.itemGiven.trim() || logGiveawayDraft.inputType,
        quantityGiven: logGiveawayDraft.quantityGiven.trim() || '1 unit',
        dateGiven: logGiveawayDraft.dateGiven || todayIso(),
        releasedBy: logGiveawayDraft.releasedBy.trim() || currentUser?.name || 'MAO Staff',
        slipOrVoucherNo: logGiveawayDraft.slipOrVoucherNo.trim(),
        recipientName: logGiveawayDraft.recipientName.trim() || 'Owner (Self)',
        remarks: logGiveawayDraft.remarks.trim()
      },
      parcel
    );
    if (saved) {
      showNotice(
        `Logged ${saved.inputType} give-away for ${parcel.raiserName} (${saved.dateGiven}).`
      );
      setLogGiveawayOpen(false);
    }
  };

  const authorizedFiltered = useMemo(
    () => filteredParcels.filter((p) => isUserAuthorizedForBarangay(currentUser, p.barangay)),
    [filteredParcels, currentUser]
  );

  const authorizedPendingTags = useMemo(
    () =>
      authorizedFiltered
        .filter((p) => !selectedClaimMap.get(p.tagNumber)?.claimed)
        .map((p) => p.tagNumber),
    [authorizedFiltered, selectedClaimMap]
  );

  const allAuthorizedSelected =
    authorizedFiltered.length > 0 &&
    authorizedFiltered.every((p) => selectedTags.includes(p.tagNumber));

  const toggleSelectAll = () => {
    if (allAuthorizedSelected) {
      setSelectedTags([]);
    } else {
      setSelectedTags(authorizedFiltered.map((p) => p.tagNumber));
    }
  };

  const toggleSelectRow = (tagNumber: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagNumber) ? prev.filter((t) => t !== tagNumber) : [...prev, tagNumber]
    );
  };

  const handleBulkAction = (claimed: boolean) => {
    if (!selectedProgram || selectedTags.length === 0) return;
    const payroll = payrollNo.trim();
    if (claimed && selectedProgram.status !== 'Active') { showNotice('This program is not open, so no new release can be recorded.'); return; }
    if (claimed && !payroll) { showNotice('Type the number of the signed payroll first.'); return; }
    if (claimed && unifiedHistoryEntries.some((entry) => entry.slipOrVoucherNo?.trim().toLowerCase().startsWith(payroll.toLowerCase() + '-'))) { showNotice('That payroll number is already used. Check the History.'); return; }
    const chosen = programEligibleParcels.filter((p) => selectedTags.includes(p.tagNumber));
    const targetParcels = claimed ? chosen.filter((p) => !recentCash(p) && !heldBack(p)) : chosen;
    const skipped = chosen.length - targetParcels.length;
    if (!targetParcels.length) { showNotice('Nothing was saved. These farmers need checking first, or received cash from another program in the last 4 months.'); return; }
    bulkMarkSubsidyClaims(
      selectedProgram.id,
      targetParcels,
      claimed,
      selectedProgram.defaultQuantity,
      claimed ? quickDateGiven || todayIso() : undefined,
      selectedProgram.category,
      selectedProgram.itemDescription || selectedProgram.title,
      payroll
    );
    setPayrollNo('');
    showNotice(
      claimed
        ? `Marked ${targetParcels.length} as received.${skipped ? ` Skipped ${skipped} who need checking first or got cash from another program in the last 4 months.` : ''}`
        : `Reverted ${targetParcels.length} riceland owner(s) to Not Yet Claimed.`
    );
    setSelectedTags([]);
  };

  const handleExportCsv = () => {
    if (viewMode === 'history') {
      const headers = [
        'No.',
        'Date Given',
        'Give-away Type',
        'Item Given',
        'Quantity',
        'Riceland Owner',
        'RSBSA No.',
        'Parcel ID',
        'Barangay',
        'Program / Batch',
        'Funding Agency',
        'Claim Slip / Voucher No.',
        'Received By',
        'Released By',
        'Remarks'
      ];
      const rows = filteredHistoryEntries.map((h, idx) =>
        [
          idx + 1,
          h.dateGiven,
          h.inputType,
          h.itemGiven,
          h.quantityGiven,
          h.ownerName.toUpperCase(),
          h.rsbsaNo,
          h.parcelTag,
          h.barangay,
          h.programTitle,
          h.fundingSource,
          h.slipOrVoucherNo || '',
          h.recipientName || 'Owner (Self)',
          h.releasedBy,
          h.remarks
        ]
          .map(csvCell)
          .join(',')
      );
      const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `silago-previous-govt-giveaways-${todayIso()}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      return;
    }

    if (!selectedProgram) return;
    const headers = [
      'No.',
      'Assistance Program',
      'Give-away Type',
      'Item Given',
      'Riceland Owner',
      'Contact No.',
      'RSBSA No.',
      'Parcel ID',
      'Barangay',
      'Area (ha)',
      'Claim Status',
      'Date Given',
      'Quantity Received',
      'Claim Slip / Voucher No.',
      'Received By',
      'Released By',
      'Remarks'
    ];
    const rows = filteredParcels.map((p, idx) => {
      const claim = selectedClaimMap.get(p.tagNumber);
      const areaHa = Number(p.areaHa || p.weightKg || 0).toFixed(2);
      return [
        idx + 1,
        selectedProgram.title,
        claim?.inputType || selectedProgram.category,
        claim?.itemGiven || selectedProgram.itemDescription,
        p.raiserName,
        p.contactNumber || '',
        p.swineNameOrId || '',
        p.tagNumber,
        p.barangay,
        areaHa,
        claim?.claimed ? 'Already Claimed' : 'Not Yet Claimed',
        claim?.claimed ? claim.claimedAt : '',
        claim?.claimed ? claim.quantityReceived : '',
        claim?.claimed ? claim.slipOrVoucherNo || '' : '',
        claim?.claimed ? claim.recipientName || 'Owner (Self)' : '',
        claim?.claimed ? claim.releasedBy : '',
        claim?.remarks || ''
      ]
        .map(csvCell)
        .join(',');
    });
    const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `silago-subsidy-claims-${selectedProgram.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-20">
      {importOpen && <ImportRecords kind="aid" onClose={() => setImportOpen(false)} />}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-md px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {viewMode === 'checklist' ? <PageHead part title="Programs" text="Plan each giveaway here: what, how much, when and where. Click a program to see who has received.">
        <button type="button" onClick={openCreateProgram} className="gov-btn gov-btn-primary"><Plus className="h-4 w-4" /> Add program</button></PageHead> :
      viewMode === 'priority' ? <PageHead part title="Who should receive first" text={managed ? 'Farmers with nothing yet come first. The MAO approves the list.' : 'The same rules score every farmer, and the MAO approves the list.'}>
        <button type="button" onClick={() => onOpen('aid_programs')} className="gov-btn gov-btn-secondary">Back to programs</button></PageHead> :
      <PageHead part title="Who already received" text="See every farmer, what each one received, and who recorded it. Click a farmer to open the history.">
        <button type="button" onClick={handleExportCsv} className="gov-btn gov-btn-secondary"><Download className="h-4 w-4" /> Export CSV</button>
        <button type="button" onClick={() => void saveExcel('assistance-history', [['Date', 'Farmer', 'Barangay', 'Kind', 'Item', 'Quantity', 'Program', 'Receipt', 'Received by', 'Released by'], ...filteredHistoryEntries.map((entry) => [entry.dateGiven || '', entry.ownerName, entry.barangay, entry.inputType, entry.itemGiven, entry.quantityGiven, entry.programTitle, entry.slipOrVoucherNo || '', entry.recipientName || '', entry.releasedBy])]).catch((reason) => showNotice(reason.message))} disabled={!filteredHistoryEntries.length} className="gov-btn gov-btn-secondary">Export Excel</button>
        <button type="button" onClick={printHistory} disabled={!filteredHistoryEntries.length} className="gov-btn gov-btn-secondary"><Printer className="h-4 w-4" /> Print report</button>
        <button type="button" onClick={() => setImportOpen(true)} className="gov-btn gov-btn-secondary">Import past assistance</button>
        <button type="button" onClick={() => openLogPreviousGiveaway()} className="gov-btn gov-btn-primary"><Plus className="h-4 w-4" /> Add past release</button></PageHead>}
      <AidGuide managed={aid.ready} page={viewMode === 'checklist' ? 'aid_programs' : viewMode === 'priority' ? 'aid_priority' : 'aid_history'} isAdmin={permissions.isCentralAdmin} />

      {viewMode !== 'history' ? (
        <>
          {viewMode === 'priority' ? (managed ? <><label className="block max-w-md text-sm font-semibold">Program
              <select value={managed.id} onChange={(event) => setSelectedProgramId(event.target.value)} className={`${OFFICE_SELECT_CLASS} mt-1 block !py-2.5 !text-base`}>{subsidyPrograms.map((program) => <option key={program.id} value={program.id}>{program.title}, {program.season}</option>)}</select></label>
            <WaitingList key={managed.id} program={managed} plantingFirst={(selectedProgram?.rules as { plantingFirst?: boolean } | undefined)?.plantingFirst === true} onChanged={aid.reload}
              onPlantingFirst={async (on) => { const problem = await updateSubsidyProgram(managed.id, { rules: { ...selectedProgram?.rules, plantingFirst: on } as GovernmentSubsidyProgram['rules'] }); if (problem) throw new Error(problem); }} /></> : !allocation.loaded || !aid.loaded ? <p role="status" className="text-sm">Loading the stock and the list…</p> : selectedProgram ? <AidPriority key={selectedProgram.id} program={selectedProgram} parcels={parcels} sources={aidSources} stock={allocation.stock} changes={allocation.changes} ready={allocation.ready} onChanged={allocation.reload} ledgerError={ledgerError || allocation.failed}
            onRules={(rules) => { void updateSubsidyProgram(selectedProgram.id, { rules }).then((problem) => problem && showNotice(problem)); showNotice('Rules saved. The list now follows them.'); }} onRelease={onRelease} onHistory={setHistoryOwnerParcel}
            picker={<label className="block text-sm font-semibold">Program
              <select value={selectedProgram.id} onChange={(event) => setSelectedProgramId(event.target.value)} className={`${OFFICE_SELECT_CLASS} mt-1 block !py-2.5 !text-base`}>
                {subsidyPrograms.map((program) => <option key={program.id} value={program.id}>{program.title}, {program.season}{program.status === 'Active' ? '' : ` (${program.status === 'Completed' ? 'finished' : 'coming soon'})`}</option>)}</select></label>} /> :
            <OfficePanel title="No program yet"><p className="text-sm">Set up a program first, then come back to see who to prioritize.</p></OfficePanel>) : <>
          {!subsidyPrograms.length && <OfficePanel title="No program yet"><p className="text-sm">Click Add program to set up the first giveaway.</p></OfficePanel>}
          {subsidyPrograms.length > 0 && <ProgramSummary programs={subsidyPrograms} served={servedByOpen} />}
          <ApprovedAdvice parcels={parcels} onGive={(tag) => onRelease('', tag)} />
          {subsidyPrograms.length > 0 && <div className="flex flex-wrap items-end gap-3">
            <label className="w-full max-w-sm text-sm font-semibold">Find a program<input type="search" value={programQuery} onChange={(event) => setProgramQuery(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter programs by status">{([['', 'All'], ['Active', 'Open'], ['Upcoming', 'Coming soon'], ['Completed', 'Finished']] as const).map(([value, name]) =>
              <button key={name} type="button" aria-pressed={programStatus === value} onClick={() => setProgramStatus(value)} className={`gov-btn ${programStatus === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name} {value ? subsidyPrograms.filter((program) => statusOf(program) === value).length : subsidyPrograms.length}</button>)}</div>
          </div>}
          {subsidyPrograms.length > 0 && !shownPrograms.length && <p className="text-sm">No program matches. Clear the search or choose All.</p>}
          {shownPrograms.length > 0 && <div className="overflow-x-auto rounded-lg border border-gov-line bg-white"><table aria-label="Programs" className="stack-table w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-100"><tr>{['Program', 'Season and place', 'Release day', 'Farmers served', 'Status', ''].map((name) => <th key={name} scope="col" className="p-3">{name || <span className="sr-only">Action</span>}</th>)}</tr></thead>
            <tbody>{shownPrograms.map((program) => {
            const selected = selectedProgram?.id === program.id;
            const { served, eligible: total, verify } = boards.get(program.id)!.totals;
            const known = aid.data?.programs.find((item) => item.id === program.id), given = known?.items.length ? known.served : served, all = known?.items.length ? known.people : total;
            const warnings = known && !known.cash ? known.items.length ? [] : ['Add the approved items and rates before giving again'] : programWarnings(program, todayIso());
            const pick = () => { setSelectedProgramId(program.id); setSelectedTags([]); setConfirmDeleteProgramId(null); };
            return <tr key={program.id} onClick={pick} className={`cursor-pointer border-t border-gov-line align-top ${selected ? 'bg-gov-green-soft' : 'hover:bg-slate-50'}`}>
              <td className="p-3"><button type="button" aria-pressed={selected} className="cursor-pointer text-left text-base font-bold text-gov-green underline">{program.title}</button><span className="block text-gov-muted">{[program.itemDescription, program.defaultQuantity].filter(Boolean).join(', ')}</span>
                {program.showPublic && program.status !== 'Completed' && <span className="block font-semibold text-gov-green">Shown on the landing page</span>}{warnings.map((note) => <span key={note} className="mt-1 block text-amber-900">{note}</span>)}</td>
              <td className="p-3">{program.season}<span className="block text-gov-muted">{program.targetBarangay}</span></td>
              <td data-label="Release day" className="p-3">{program.distributionDate ? releaseDay(program.distributionDate) : 'Not set'}{program.venue && <span className="block text-gov-muted">{program.venue}</span>}</td>
              <td data-label="Farmers served" className="p-3"><strong className="tabular-nums">{given} of {all}</strong>{!known?.items.length && verify > 0 && <span className="block text-amber-900">{verify} to check first</span>}<span aria-hidden="true" className="mt-2 block h-2 w-28 rounded bg-slate-200"><span className="block h-2 rounded bg-gov-green" style={{ width: `${all ? Math.min(100, given / all * 100) : 0}%` }} /></span></td>
              <td className="p-3"><span className={`inline-block whitespace-nowrap rounded px-2 py-1 font-semibold ${statusOf(program) === 'Active' ? 'bg-emerald-100 text-emerald-950' : 'bg-slate-100 text-slate-800'}`}>{known && !known.cash && known.items.length ? programLabel(known.status, known.reject_note) : program.status === 'Active' ? 'Open' : program.status === 'Completed' ? 'Finished' : 'Coming soon'}</span></td>
              <td className="stack-action p-3 text-right"><button type="button" className="gov-btn gov-btn-primary" aria-label={`Prioritize farmers for ${program.title}`} onClick={(event) => { event.stopPropagation(); prioritize(program.id); }}>Prioritize</button></td></tr>;
          })}</tbody></table></div>}
          {selectedProgram && <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="mr-2 text-lg font-bold">{selectedProgram.title}</h2>
            {!managed && selectedProgram.status === 'Active' && selectedProgram.category !== 'Cash / Voucher' && <button type="button" onClick={() => onOpen('subsidies')} className="gov-btn gov-btn-primary">Give to farmers</button>}
            <span aria-hidden="true" className="hidden h-8 w-px bg-gov-line-strong lg:block" />
            <button type="button" onClick={() => setPrintModalOpen(true)} className="gov-btn gov-btn-secondary"><Printer className="h-4 w-4" /> Print official list</button>
            <button type="button" onClick={handleExportCsv} className="gov-btn gov-btn-secondary"><Download className="h-4 w-4" /> Export CSV</button>
            {permissions.isCentralAdmin && <button type="button" onClick={() => openEditProgram(selectedProgram)} className="gov-btn gov-btn-secondary"><Pencil className="h-4 w-4" /> Edit program</button>}
            {permissions.isCentralAdmin && <button type="button" onClick={() => copyProgram(selectedProgram)} className="gov-btn gov-btn-secondary"><Copy className="h-4 w-4" /> Copy for a new season</button>}
            {permissions.isCentralAdmin && (!managed || ['Active', 'Completed'].includes(managed.status)) && <button type="button" onClick={() => { const next = statusOf(selectedProgram) === 'Active' ? 'Completed' : 'Active'; void updateSubsidyProgram(selectedProgram.id, { status: next }).then((problem) => { showNotice(problem || (next === 'Active' ? `${selectedProgram.title} is open. Farmers can receive now.` : `${selectedProgram.title} is finished. No one can receive from it until you open it again.`)); return aid.reload(); }); }} className="gov-btn gov-btn-secondary"><CheckCircle2 className="h-4 w-4" /> {statusOf(selectedProgram) === 'Active' ? 'Mark as finished' : 'Open this program'}</button>}
            {permissions.isCentralAdmin && subsidyPrograms.length > 1 && claimedFarmers(selectedProgram.id) === 0 && (confirmDeleteProgramId === selectedProgram.id ?
              <span className="inline-flex flex-wrap items-center gap-2 text-sm">Delete {selectedProgram.title}?
                <button type="button" className="gov-btn gov-btn-danger" onClick={() => { setConfirmDeleteProgramId(null); void deleteSubsidyProgram(selectedProgram.id).then((problem) => { showNotice(problem || `Removed "${selectedProgram.title}".`); return aid.reload(); }); }}>Yes, delete</button>
                <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setConfirmDeleteProgramId(null)}>Keep it</button></span> :
              <button type="button" onClick={() => setConfirmDeleteProgramId(selectedProgram.id)} className="gov-btn gov-btn-danger"><Trash2 className="h-4 w-4" /> Delete program</button>)}
            {permissions.isCentralAdmin && claimedFarmers(selectedProgram.id) > 0 && <span className="text-sm text-gov-muted">Farmers already received from it, so it cannot be deleted. Mark it as finished instead.</span>}
          </div>}

          {selectedProgram && !managed && aid.loaded && <DistributionSummary board={boards.get(selectedProgram.id)!} />}
          {managed && <ProgramPanel key={managed.id} program={managed} onEdit={() => openEditProgram(selectedProgram!)} onQueue={() => prioritize(managed.id)} onGive={() => onRelease(managed.id, '')} onStock={() => onOpen('aid_stock')}
            onFinish={() => void updateSubsidyProgram(managed.id, { status: 'Completed' }).then((problem) => { showNotice(problem || `${managed.title} is finished.`); return aid.reload(); })} onChanged={aid.reload} />}
          {aid.data && <Fold title="Totals and report" hint="Approved, released and remaining, with filters, Excel and PDF"><DistributionReport data={aid.data} /></Fold>}
          {aid.error && <p role="alert" className="text-sm font-semibold text-red-800">{aid.error} <button type="button" className="underline" onClick={() => void aid.reload()}>Try again</button></p>}

          {/* STEP 2. OFFICIAL RICELAND OWNER DISTRIBUTION TALAAN */}
          {!managed && <OfficePanel
            title={selectedProgram ? 'Who has received: ' + selectedProgram.title : 'Farmers'}
            subtitle={(!selectedProgram ? '' : selectedProgram.category === 'Cash / Voucher' ? 'Record cash here after the farmer signs. ' : 'This list is for checking. To record a release, open Give. ') + `${filteredParcels.length} ${filteredParcels.length === 1 ? 'farmer' : 'farmers'} listed`}
            noPadding
            rightContent={
              <div className="flex items-center gap-1 flex-wrap">
                {(['all', 'pending', 'claimed'] as ClaimStatusFilter[]).map((mode) => {
                  const label =
                    mode === 'all'
                      ? 'All farmers'
                      : mode === 'pending'
                      ? `Not yet received (${stats.pendingCount})`
                      : `Received (${stats.claimedCount})`;
                  const active = statusFilter === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setStatusFilter(mode)}
                      className={`gov-btn ${active ? 'gov-btn-primary' : 'gov-btn-secondary'}`} aria-pressed={active}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            }
          >
            {/* Filter Bar + Date Given Selector + Quick Bulk Helpers */}
            <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 flex-wrap">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search a farmer" aria-label="Search a farmer"
                    className={`${OFFICE_INPUT_CLASS} pl-9`}
                  />
                </div>

                <div className="w-full sm:w-56">
                  <select
                    value={barangayFilter}
                    onChange={(e) => setBarangayFilter(e.target.value)}
                    className={OFFICE_SELECT_CLASS}
                    aria-label="Filter by barangay"
                  >
                    {isLftUser ? (
                      <>
                        <option value="ASSIGNED">
                          My Assigned Sector ({assignedBrgys?.length || 0} Barangays)
                        </option>
                        <optgroup label="My Assigned Barangays">
                          {assignedBrgys?.map((b) => (
                            <option key={b} value={b}>
                              Brgy. {b}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Municipal Overview">
                          <option value="All">All 15 Silago Barangays (Read-Only Outside)</option>
                        </optgroup>
                      </>
                    ) : (
                      <>
                        <option value="All">All 15 Silago Barangays</option>
                        {BARANGAYS.map((b) => (
                          <option key={b.name} value={b.name}>
                            Brgy. {b.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div hidden={selectedProgram?.category!=="Cash / Voucher"} className="items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <label htmlFor="quick-date-given" className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                    Date Given:
                  </label>
                  <input
                    id="quick-date-given"
                    type="date"
                    value={quickDateGiven}
                    onChange={(e) => setQuickDateGiven(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-900 outline-none cursor-pointer"
                  />
                </div>
              </div>

              {selectedProgram?.category !== 'Cash / Voucher' ? null : selectedTags.length > 0 ? (
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-1.5 shrink-0">
                  <span className="text-[11px] font-bold text-emerald-900">
                    {selectedTags.length} selected
                  </span>
                  <input aria-label="Signed payroll number" placeholder="Signed payroll number" value={payrollNo} onChange={(event) => setPayrollNo(event.target.value)} className={`${OFFICE_INPUT_CLASS} !w-44`} />
                  <button
                    type="button"
                    hidden={selectedProgram?.category!=="Cash / Voucher"} onClick={() => handleBulkAction(true)}
                    className="px-2.5 py-1 rounded-sm bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Mark as received
                  </button>
                  <button
                    type="button"
                    hidden={selectedProgram?.category!=="Cash / Voucher"} onClick={() => handleBulkAction(false)}
                    className="px-2.5 py-1 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Mark as not received
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTags([])}
                    className="text-[11px] text-slate-600 hover:text-slate-900 underline cursor-pointer ml-1"
                  >
                    Clear
                  </button>
                </div>
              ) : authorizedPendingTags.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedTags(authorizedPendingTags)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                >
                  Select everyone not yet served ({authorizedPendingTags.length})
                </button>
              ) : null}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse sm:min-w-[600px] text-left text-sm">
                <thead className="bg-slate-100"><tr>
                  {selectedProgram?.category === 'Cash / Voucher' && <th scope="col" className="w-8 p-3"><input type="checkbox" checked={allAuthorizedSelected} onChange={toggleSelectAll} aria-label="Select all farmers" className="accent-emerald-700" /></th>}
                  {['Farmer', 'Received before', 'This program', ''].map((name, index) => <th key={index} scope="col" className={`p-3 ${index === 1 ? 'hidden sm:table-cell' : ''}`}>{name || <span className="sr-only">Action</span>}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredParcels.length === 0 ? (
                    <tr><td colSpan={5} className="py-10 text-center text-slate-600">No farmer matches. Clear the search or choose another barangay.</td></tr>
                  ) : (
                    filteredParcels.map((parcel) => {
                      const claim = selectedClaimMap.get(parcel.tagNumber);
                      const isClaimed = Boolean(claim?.claimed);
                      const canEditRow = isUserAuthorizedForBarangay(currentUser, parcel.barangay);
                      const areaHa = Number(parcel.areaHa || parcel.weightKg || 0);
                      const ownerHistory = historyByParcel.get(parcel.tagNumber) || [];

                      return (
                        <tr key={parcel.tagNumber} className="align-top hover:bg-slate-50">
                          {selectedProgram?.category === 'Cash / Voucher' && <td className="p-3"><input type="checkbox" disabled={!canEditRow} checked={selectedTags.includes(parcel.tagNumber)} onChange={() => toggleSelectRow(parcel.tagNumber)} aria-label={`Select ${parcel.raiserName}`} className="mt-1 accent-emerald-700" /></td>}
                          <td className="p-3"><button type="button" onClick={() => setHistoryOwnerParcel(parcel)} className="cursor-pointer text-left font-bold text-gov-green underline">{formatRegistryName(parcel.raiserName, registryPreferences.uppercaseNames)}</button><span className="block text-gov-muted">{parcel.barangay}, {areaHa.toFixed(2)} ha</span></td>
                          <td className="hidden p-3 sm:table-cell">{!ownerHistory.length ? <span className="text-gov-muted">Nothing yet</span> :
                            <button type="button" onClick={() => setHistoryOwnerParcel(parcel)} className="cursor-pointer text-left font-semibold text-gov-green underline">{ownerHistory[0].inputType === 'Seedlings / Seeds' ? 'Seeds' : ownerHistory[0].inputType}, {ownerHistory[0].dateGiven || 'no date'}{ownerHistory.length > 1 && ` and ${ownerHistory.length - 1} more`}</button>}</td>
                          <td className="p-3">{isClaimed ? <><strong className="text-emerald-800">Received</strong><span className="block text-gov-muted">{[claim?.claimedAt, claim?.quantityReceived].filter(Boolean).join(', ')}</span></> : 'Not yet'}</td>

                          <td className="whitespace-nowrap p-3 text-right">
                            {!canEditRow ? (
                              <span className="text-[10px] font-medium text-slate-400 italic">
                                Outside Assigned Sector
                              </span>
                            ) : selectedProgram && selectedProgram.category !== 'Cash / Voucher' ? (
                              ledgerError ? <span>Past releases not loaded</span> : isClaimed ? <span className="text-gov-muted">{claim?.slipOrVoucherNo ? 'Receipt ' + claim.slipOrVoucherNo : 'No receipt number'}</span> : null
                            ) : isClaimed ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openClaimDetailsModal(parcel)}
                                  className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickMark(parcel, false)}
                                  className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Undo</span>
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleQuickMark(parcel, true)}
                                  className="px-2.5 py-1 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                  <span>Mark as received</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </OfficePanel>}
          </>}
        </>
      ) : (
        /* PREVIOUS GOVERNMENT GIVE-AWAYS HISTORY TAB */
        <>
          <DuplicateAid groups={duplicates} action={removeButton} />

          <div className="flex flex-wrap gap-2" role="group" aria-label="Choose the table">{([['farmers', 'By farmer'], ['releases', 'Every release'], ...(aid.ready ? [['log', 'Blocked claims and changes'] as const] : [])] as const).map(([value, name]) =>
            <button key={value} type="button" aria-pressed={historyTable === value} onClick={() => setHistoryTable(value)} className={`gov-btn ${historyTable === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{name}</button>)}</div>
          {historyTable === 'farmers' && (ledgerError ? <p role="alert" className="text-sm text-red-800">The signed releases could not be loaded, so the table would be wrong. Check the connection and open this page again.</p> :
            <AidFarmersTable parcels={parcels} lines={unifiedHistoryEntries} onOpen={setHistoryOwnerParcel} />)}

          {historyTable === 'log' && aid.data && <AssistanceLog data={aid.data} version={version} />}
          {historyTable === 'releases' && <OfficePanel title="All releases" subtitle={`${filteredHistoryEntries.length} of ${unifiedHistoryEntries.length} records`} noPadding>
            {/* History Filters */}
            <div className="flex flex-wrap items-end gap-3 px-4 pt-3 text-sm">
              <label className="font-semibold">Given from<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
              <label className="font-semibold">Given until<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
              {withoutReceipt > 0 && <button type="button" aria-pressed={noReceipt} className={'gov-btn ' + (noReceipt ? 'gov-btn-primary' : 'gov-btn-secondary')} onClick={() => setNoReceipt(!noReceipt)}>No receipt number ({withoutReceipt})</button>}
              {(noReceipt || dateFrom || dateTo || searchQuery || historyTypeFilter !== 'All') && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => { setDateFrom(''); setDateTo(''); setSearchQuery(''); setHistoryTypeFilter('All'); setNoReceipt(false); }}>Clear filters</button>}
            </div>
            <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search a farmer, item or receipt" aria-label="Search the history"
                    className={`${OFFICE_INPUT_CLASS} pl-9`}
                  />
                </div>

                <div className="w-full sm:w-44">
                  <select
                    value={historyTypeFilter}
                    onChange={(e) => setHistoryTypeFilter(e.target.value as 'All' | SubsidyCategory)}
                    className={OFFICE_SELECT_CLASS}
                    aria-label="Filter by give-away type"
                  >
                    <option value="All">All types</option>
                    {(aid.ready ? [managedDraft ? programDraft.category : 'Seedlings / Seeds' as const, 'Cash / Voucher' as const] : SUBSIDY_CATEGORIES.filter((cat) => cat !== 'Pesticide')).map((cat) => (
                      <option key={cat} value={cat}>
                        {aid.ready && cat !== 'Cash / Voucher' ? 'Seed, fertilizer or pesticide' : cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-56">
                  <select
                    value={barangayFilter}
                    onChange={(e) => setBarangayFilter(e.target.value)}
                    className={OFFICE_SELECT_CLASS}
                    aria-label="Filter history by barangay"
                  >
                    {isLftUser ? (
                      <>
                        <option value="ASSIGNED">
                          My Assigned Sector ({assignedBrgys?.length || 0} Barangays)
                        </option>
                        <optgroup label="My Assigned Barangays">
                          {assignedBrgys?.map((b) => (
                            <option key={b} value={b}>
                              Brgy. {b}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Municipal Overview">
                          <option value="All">All 15 Silago Barangays (Read-Only Outside)</option>
                        </optgroup>
                      </>
                    ) : (
                      <>
                        <option value="All">All 15 Silago Barangays</option>
                        {BARANGAYS.map((b) => (
                          <option key={b.name} value={b.name}>
                            Brgy. {b.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="stack-table w-full min-w-[640px] border-collapse text-left text-sm">
                <thead className="bg-slate-100"><tr>{['Date', 'Farmer', 'What was given', 'Receipt', ''].map((name, index) => <th key={index} scope="col" className="p-3">{name || <span className="sr-only">Action</span>}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredHistoryEntries.length === 0 ? <tr><td colSpan={5} className="py-10 text-center text-slate-600">No record matches. Clear the search, or add a past release.</td></tr> :
                    filteredHistoryEntries.map((entry) => <tr key={entry.id} className="align-top hover:bg-slate-50">
                      <td className="whitespace-nowrap p-3 tabular-nums">{entry.dateGiven || 'No date'}</td>
                      <td className="p-3">{parcels.some((p) => p.tagNumber === entry.parcelTag) ? <button type="button" onClick={() => openFarmer(entry)} title="See everything this farmer received" className="cursor-pointer text-left font-bold text-gov-green underline">{entry.ownerName.toUpperCase()}</button> : <strong>{entry.ownerName.toUpperCase()}</strong>}<span className="block text-gov-muted">{entry.barangay}</span></td>
                      <td className="p-3"><strong>{entry.itemGiven}</strong>, {entry.quantityGiven}<span className="block text-gov-muted">{entry.programTitle}</span></td>
                      <td className="p-3">{entry.slipOrVoucherNo || 'None recorded'}{entry.recipientName && entry.recipientName !== 'Owner (Self)' && <span className="block text-gov-muted">Received by {entry.recipientName}</span>}{entry.releasedBy && <span className="block text-gov-muted">Recorded by {entry.releasedBy}</span>}</td>
                      <td className="p-3 text-right">{permissions.isCentralAdmin && removeButton(entry)}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>
          </OfficePanel>}
          <DeletedRecords version={version} />
          {historyTable === 'releases' && <AidTotals rows={historyTotals} />}
        </>
      )}

      {/* MODAL: ADD / EDIT GOVERNMENT SEEDLINGS & FERTILIZER PROGRAM */}
      {programModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label={programDraft.id ? 'Edit program' : 'Add a program'} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-md border border-slate-300 bg-white shadow-xl">
            <OfficeModalHeader
              title={
                programDraft.id
                  ? 'Edit program'
                  : 'Add a program'
              }
              subtitle="One program is one giveaway, for one season"
              onClose={() => setProgramModalOpen(false)}
            />
            <form onSubmit={handleSaveProgram} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className={OFFICE_LABEL_CLASS}>Program name *</label>
                <input
                  type="text"
                  required
                  value={programDraft.title}
                  onChange={(e) => setProgramDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Free Certified Palay Seedlings Batch 2"
                  className={`${OFFICE_INPUT_CLASS} mt-1`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>What kind of program? *</label>
                  <select
                    value={programDraft.category}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, category: e.target.value as SubsidyCategory }))
                    }
                    className={`${OFFICE_SELECT_CLASS} mt-1`}
                  >
                    {SUBSIDY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {!managedDraft && <div>
                  <label className={OFFICE_LABEL_CLASS}>How much per farmer? *</label>
                  <input
                    type="text"
                    required
                    value={programDraft.defaultQuantity}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, defaultQuantity: e.target.value }))
                    }
                    placeholder="e.g. 2 bags / ha"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>}
              </div>

              {!managedDraft && <div>
                <label className={OFFICE_LABEL_CLASS}>Variety or fertilizer name</label>
                <input
                  type="text"
                  value={programDraft.itemDescription}
                  onChange={(e) =>
                    setProgramDraft((p) => ({ ...p, itemDescription: e.target.value }))
                  }
                  placeholder="e.g. NSIC Rc 222 Seeds (20kg) or Complete 14-14-14 Fertilizer"
                  className={`${OFFICE_INPUT_CLASS} mt-1`}
                />
              </div>}
              {managedDraft && <ProgramSetupFields setup={setup} products={aid.data!.products} onChange={setSetup} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Who is funding it?</label>
                  <input
                    type="text"
                    value={programDraft.fundingSource}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, fundingSource: e.target.value }))
                    }
                    placeholder="e.g. DA-RFO VIII / RCEF / LGU-Silago"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>

                <div>
                  <label className={OFFICE_LABEL_CLASS}>Season</label>
                  <select
                    value={programDraft.season}
                    onChange={(e) => setProgramDraft((p) => ({ ...p, season: e.target.value }))}
                    className={`${OFFICE_SELECT_CLASS} mt-1`}
                  >
                    {seasons.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>For which barangay?</label>
                  <select
                    value={programDraft.targetBarangay}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, targetBarangay: e.target.value }))
                    }
                    className={`${OFFICE_SELECT_CLASS} mt-1`}
                  >
                    <option value="All Barangays">All Barangays</option>
                    {BARANGAYS.map((b) => (
                      <option key={b.name} value={b.name}>
                        Brgy. {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={OFFICE_LABEL_CLASS}>Release Date</label>
                  <input
                    type="date"
                    value={programDraft.distributionDate}
                    onChange={(e) =>
                      setProgramDraft((p) => ({ ...p, distributionDate: e.target.value }))
                    }
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>

                {!managedDraft && <div>
                  <label className={OFFICE_LABEL_CLASS}>Status</label>
                  <select
                    value={programDraft.status}
                    onChange={(e) =>
                      setProgramDraft((p) => ({
                        ...p,
                        status: e.target.value as GovernmentSubsidyProgram['status']
                      }))
                    }
                    className={`${OFFICE_SELECT_CLASS} mt-1`}
                  >
                    <option value="Active">Open now</option>
                    <option value="Upcoming">Coming soon</option>
                    <option value="Completed">Finished</option>
                  </select>
                </div>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className={OFFICE_LABEL_CLASS}>Where will it be given?<input type="text" maxLength={160} value={programDraft.venue} onChange={(e) => setProgramDraft((p) => ({ ...p, venue: e.target.value }))} placeholder="e.g. Municipal covered court, 8 AM to 3 PM" className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
                <label className={OFFICE_LABEL_CLASS}>What should farmers bring?<input type="text" maxLength={300} value={programDraft.bring} onChange={(e) => setProgramDraft((p) => ({ ...p, bring: e.target.value }))} placeholder="e.g. Valid ID and RSBSA number" className={`${OFFICE_INPUT_CLASS} mt-1`} /></label>
              </div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={programDraft.showPublic} onChange={(e) => setProgramDraft((p) => ({ ...p, showPublic: e.target.checked }))} /> Show on the landing page while it is open or coming soon</label>

              {similarProgram && <p role="status" className="rounded bg-amber-100 p-3 text-sm text-amber-950">{similarProgram.title} already gives {similarProgram.category === 'Fertilizer' ? 'fertilizer' : similarProgram.category === 'Seedlings / Seeds' ? 'seeds' : similarProgram.category.toLowerCase()} this season. A farmer served there cannot receive it again from this one unless you approve it.</p>}

              {programError && <p role="alert" className="rounded bg-red-50 p-3 text-sm font-semibold text-red-900">{programError}</p>}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProgramModalOpen(false)}
                  className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white font-semibold cursor-pointer"
                >
                  {savingProgram ? 'Saving…' : programDraft.id ? 'Save Changes' : 'Create Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RECORD / EDIT OWNER CLAIM DETAILS (TYPE, DATE GIVEN, VOUCHER, RECIPIENT) */}
      {claimModal && selectedProgram && (() => {
        const modalAreaHa = Number(claimModal.parcel.areaHa || claimModal.parcel.weightKg || 0);
        const modalSuggested = computeSuggestedQuantity(selectedProgram.defaultQuantity, modalAreaHa);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white border border-slate-300 rounded-md w-full max-w-xl overflow-hidden shadow-xl my-auto">
              <OfficeModalHeader
                title="Record Assistance Release / Claim"
                subtitle={`${claimModal.parcel.raiserName} • Brgy. ${claimModal.parcel.barangay}`}
                onClose={() => setClaimModal(null)}
              />
              <form onSubmit={handleSaveClaimModal} className="p-5 space-y-3.5 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      Selected Government Program
                    </span>
                    <span className="text-[10.5px] font-semibold text-emerald-800">
                      Area: {modalAreaHa.toFixed(2)} ha &bull; Suggested: {modalSuggested}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">{selectedProgram.title}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap gap-x-2">
                    <span>Parcel: {claimModal.parcel.tagNumber}</span>
                    <span>&bull; RSBSA: {claimModal.parcel.swineNameOrId || 'Unrecorded'}</span>
                    {claimModal.parcel.contactNumber && (
                      <span>&bull; Tel: {claimModal.parcel.contactNumber}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border border-slate-200 rounded-md p-3">
                  <div>
                    <span className="font-bold text-slate-800 block">Claim Status</span>
                    <span className="text-[11px] text-slate-500">
                      Mark whether the riceland owner has already received this input
                    </span>
                  </div>
                  <select
                    value={claimModal.claimed ? 'claimed' : 'pending'}
                    onChange={(e) =>
                      setClaimModal((prev) =>
                        prev ? { ...prev, claimed: e.target.value === 'claimed' } : null
                      )
                    }
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md font-semibold text-xs text-slate-900 bg-white"
                  >
                    <option value="claimed">Already Claimed</option>
                    <option value="pending">Not Yet Claimed</option>
                  </select>
                </div>

                {claimModal.claimed && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={OFFICE_LABEL_CLASS}>Give-away Type (Seeds / Fertilizer) *</label>
                        <select
                          value={claimModal.inputType}
                          onChange={(e) =>
                            setClaimModal((prev) =>
                              prev ? { ...prev, inputType: e.target.value as SubsidyCategory } : null
                            )
                          }
                          className={`${OFFICE_SELECT_CLASS} mt-1`}
                        >
                          {SUBSIDY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={OFFICE_LABEL_CLASS}>Date Given *</label>
                        <input
                          type="date"
                          required
                          value={claimModal.claimedAt}
                          onChange={(e) =>
                            setClaimModal((prev) =>
                              prev ? { ...prev, claimedAt: e.target.value } : null
                            )
                          }
                          className={`${OFFICE_INPUT_CLASS} mt-1`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={OFFICE_LABEL_CLASS}>Specific Seed Variety / Fertilizer Grade Given</label>
                      <input
                        type="text"
                        value={claimModal.itemGiven}
                        onChange={(e) =>
                          setClaimModal((prev) =>
                            prev ? { ...prev, itemGiven: e.target.value } : null
                          )
                        }
                        placeholder="e.g. NSIC Rc 222 Certified Seeds or Urea 46-0-0"
                        className={`${OFFICE_INPUT_CLASS} mt-1`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className={OFFICE_LABEL_CLASS}>Quantity Received</label>
                        <span className="text-[10px] text-slate-500">Quick fill:</span>
                      </div>
                      <input
                        type="text"
                        value={claimModal.quantityReceived}
                        onChange={(e) =>
                          setClaimModal((prev) =>
                            prev ? { ...prev, quantityReceived: e.target.value } : null
                          )
                        }
                        placeholder="e.g. 2 bags (40 kg)"
                        className={`${OFFICE_INPUT_CLASS} mt-1`}
                      />
                      <QuickQuantityChips
                        value={claimModal.quantityReceived}
                        suggested={
                          modalSuggested !== selectedProgram.defaultQuantity
                            ? modalSuggested
                            : undefined
                        }
                        onSelect={(qty) =>
                          setClaimModal((prev) =>
                            prev ? { ...prev, quantityReceived: qty } : null
                          )
                        }
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={OFFICE_LABEL_CLASS}>Claim Slip / RSBSA Voucher No.</label>
                        <input
                          type="text"
                          required={claimModal.claimed}
                          value={claimModal.slipOrVoucherNo}
                          onChange={(e) =>
                            setClaimModal((prev) =>
                              prev ? { ...prev, slipOrVoucherNo: e.target.value } : null
                            )
                          }
                          placeholder="e.g. SLG-2026-0041"
                          className={`${OFFICE_INPUT_CLASS} mt-1`}
                        />
                      </div>
                      <div>
                        <label className={OFFICE_LABEL_CLASS}>Received By (Owner / Representative)</label>
                        <input
                          type="text"
                          value={claimModal.recipientName}
                          onChange={(e) =>
                            setClaimModal((prev) =>
                              prev ? { ...prev, recipientName: e.target.value } : null
                            )
                          }
                          placeholder="Owner (Self) or Spouse / Representative"
                          className={`${OFFICE_INPUT_CLASS} mt-1`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={OFFICE_LABEL_CLASS}>Released / Verified By (MAO Staff)</label>
                      <input
                        type="text"
                        value={claimModal.releasedBy}
                        onChange={(e) =>
                          setClaimModal((prev) =>
                            prev ? { ...prev, releasedBy: e.target.value } : null
                          )
                        }
                        className={`${OFFICE_INPUT_CLASS} mt-1`}
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className={OFFICE_LABEL_CLASS}>Remarks / Release Note</label>
                  <input
                    type="text"
                    value={claimModal.remarks}
                    onChange={(e) =>
                      setClaimModal((prev) => (prev ? { ...prev, remarks: e.target.value } : null))
                    }
                    placeholder="Optional (e.g. Verified RSBSA ID & signed distribution talaan)"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClaimModal(null)}
                    className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white font-semibold cursor-pointer"
                  >
                    Save Claim Status
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <FarmerAidDialog parcel={historyOwnerParcel} onClose={() => setHistoryOwnerParcel(null)} onGive={(parcel) => onRelease('', parcel.tagNumber)}
        onAdd={permissions.isCentralAdmin ? openLogPreviousGiveaway : undefined} onChanged={() => setVersion((value) => value + 1)} />

      {/* MODAL: LOG PREVIOUS / EXTRA GOVERNMENT GIVE-AWAY */}
      {logGiveawayOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-300 rounded-md w-full max-w-xl overflow-hidden shadow-xl my-auto">
            <OfficeModalHeader
              title="Add a past release"
              subtitle="For assistance given before this system was used"
              onClose={() => setLogGiveawayOpen(false)}
            />
            <form onSubmit={handleSavePreviousGiveaway} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className={OFFICE_LABEL_CLASS}>Farmer *</label>
                <select
                  required
                  value={logGiveawayDraft.parcelTag}
                  onChange={(e) =>
                    setLogGiveawayDraft((p) => ({ ...p, parcelTag: e.target.value }))
                  }
                  className={`${OFFICE_SELECT_CLASS} mt-1`}
                >
                  <option value="">Choose a farmer</option>
                  {activeParcels
                    .filter((p) => isUserAuthorizedForBarangay(currentUser, p.barangay))
                    .map((p) => (
                      <option key={p.tagNumber} value={p.tagNumber}>
                        {p.raiserName} • Brgy. {p.barangay} ({p.swineNameOrId || p.tagNumber})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Give-away Type (Fertilizer / Seeds) *</label>
                  <select
                    value={logGiveawayDraft.inputType}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({
                        ...p,
                        inputType: e.target.value as SubsidyCategory
                      }))
                    }
                    className={`${OFFICE_SELECT_CLASS} mt-1`}
                  >
                    {SUBSIDY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={OFFICE_LABEL_CLASS}>Date Given *</label>
                  <input
                    type="date"
                    required
                    value={logGiveawayDraft.dateGiven}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, dateGiven: e.target.value }))
                    }
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
              </div>

              <div>
                <label className={OFFICE_LABEL_CLASS}>Item / Seed or Fertilizer Name *</label>
                <input
                  type="text"
                  required
                  value={logGiveawayDraft.itemGiven}
                  onChange={(e) =>
                    setLogGiveawayDraft((p) => ({ ...p, itemGiven: e.target.value }))
                  }
                  placeholder="e.g. Urea 46-0-0 / NSIC Rc 222"
                  className={`${OFFICE_INPUT_CLASS} mt-1`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className={OFFICE_LABEL_CLASS}>Quantity Given *</label>
                  <span className="text-[10px] text-slate-500">Quick fill:</span>
                </div>
                <input
                  type="text"
                  required
                  value={logGiveawayDraft.quantityGiven}
                  onChange={(e) =>
                    setLogGiveawayDraft((p) => ({ ...p, quantityGiven: e.target.value }))
                  }
                  placeholder="e.g. 2 bags"
                  className={`${OFFICE_INPUT_CLASS} mt-1`}
                />
                <QuickQuantityChips
                  value={logGiveawayDraft.quantityGiven}
                  onSelect={(qty) =>
                    setLogGiveawayDraft((p) => ({ ...p, quantityGiven: qty }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Program / Batch Title</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.programTitle}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, programTitle: e.target.value }))
                    }
                    placeholder="e.g. Dry Season 2026 Subsidy"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Funding Agency / Source</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.fundingSource}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, fundingSource: e.target.value }))
                    }
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Signed receipt number *</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.slipOrVoucherNo}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, slipOrVoucherNo: e.target.value }))
                    }
                    required
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Received By (Owner / Representative)</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.recipientName}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, recipientName: e.target.value }))
                    }
                    placeholder="Owner (Self) or Representative"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Released By</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.releasedBy}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, releasedBy: e.target.value }))
                    }
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
                <div>
                  <label className={OFFICE_LABEL_CLASS}>Remarks</label>
                  <input
                    type="text"
                    value={logGiveawayDraft.remarks}
                    onChange={(e) =>
                      setLogGiveawayDraft((p) => ({ ...p, remarks: e.target.value }))
                    }
                    placeholder="Optional note"
                    className={`${OFFICE_INPUT_CLASS} mt-1`}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogGiveawayOpen(false)}
                  className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white font-semibold cursor-pointer"
                >
                  Save past release
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE OFFICIAL LGU DISTRIBUTION TALAAN (LOGBOOK) MODAL */}
      {printModalOpen && (
        viewMode === 'checklist' ? (
          <SubsidyTalaanPrintModal
            mode="checklist"
            program={selectedProgram}
            parcels={filteredParcels}
            claimMap={selectedClaimMap}
            preparedBy={currentUser?.name || 'MAO Staff'}
            municipalityName={municipalBranding?.municipalityName}
            onClose={() => setPrintModalOpen(false)}
          />
        ) : (
          <SubsidyTalaanPrintModal
            mode="history"
            historyEntries={filteredHistoryEntries}
            preparedBy={currentUser?.name || 'MAO Staff'}
            municipalityName={municipalBranding?.municipalityName}
            onClose={() => setPrintModalOpen(false)}
          />
        )
      )}
    </div>
  );
};
