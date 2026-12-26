import { gpsProblems } from '../data/gpsCheck';
import { barangayAt } from '../data/barangayAt';
import { OfficialSealsTrio as SharedMarks } from '../components/Seals';
import { farmLabel, farmerKey, groupRegistryRows } from '../data/officeRegistry';
import { formatRegistryDate, formatRegistryName } from '../data/registryPreferences';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  BARANGAYS,
  ASSIGNED_10_BARANGAYS,
  matchBarangay,
  getDisplayBarangay,
  getBarangayLabel,
  getBarangayPublicSector,
  getPublicSectorLabel,
  getUserAssignedBarangays,
  isUserAuthorizedForBarangay,
} from '../data/barangays';
import { ACTIVE_SEASON, getParcelSeasonOptions, getRecordedCropValue, getSeasonRecord, hasActualProduction, matchesSeasonFilter, getShortSeasonName } from '../data/seasonalProduction';
import { FarmParcel, SeasonalProductionRecord } from '../types';
import { getLandPhoto } from '../data/photos';
import { SeasonalProductionModal } from '../components/SeasonalProductionModal';
import { PhotoPreviewModal } from '../components/PhotoPreviewModal';
import { SafeImage } from '../components/SafeImage';
import { IMPORT_EVENT, ImportRecords, takeImport } from '../components/ImportRecords';
import type { ImportKind } from '../data/importRecords';
import { hasFarmPoint } from '../data/landOverlap';
import { harvestBoard } from '../data/farmPlan';
import { currentCrop, READY_NOTE } from '../data/officeViews';
import { farmArea, matchesColumns, recordColumns, sortByColumn } from '../data/recordColumns';
import type { CropFacts, RecordColumn } from '../data/recordColumns';
import { ActionMenu, ColumnDialog, SideScroller } from '../components/RecordMenus';
import type { MenuGroup } from '../components/RecordMenus';
import { canUserRecordSeasonalProduction } from '../utils/rbac';
import { saveCsv } from '../utils/download';
import { printOfficeDocument } from '../utils/officeDistribution';
import { recordPdf } from '../utils/recordPdf';
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowDown, ArrowUp, CheckCircle2, CheckSquare, ChevronDown, ChevronRight, CircleCheck, Columns2,
  EllipsisVertical, Eye, FileDown, FileSpreadsheet, FileText, HandHeart, Loader2, Lock, MapPin, PackageCheck, Pencil, Plus, Printer, QrCode, RefreshCw,
  Search, Sparkles, Tag, Trash2, Upload, User as UserIcon, Wheat, X
} from 'lucide-react';

interface DatabaseViewProps {
  onSelectParcel: (parcel: FarmParcel) => void;
  onEditParcel: (parcel: FarmParcel) => void;
  onOpenAddParcel: () => void;
  onAddFarm: (parcel: FarmParcel) => void;
  onOpenCropPlanting?: (parcel?: FarmParcel | null) => void;
  onOpenPublicInterface?: () => void;
  onNavigateToReports?: (barangay?: string) => void;
  onLocateOnMap?: (parcel: FarmParcel) => void;
  onGive?: (parcel: FarmParcel) => void;
  initialSearchQuery?: string;
  openCertificateOnLoad?: boolean;
  onCertificateRouteHandled?: () => void;
}

const FARMERS_PER_PAGE = 25;
const PRINT_DEFAULT = ['rsbsa', 'barangay', 'variety', 'ecosystem', 'area', 'production', 'status'];
const savedList = (key: string, fallback: string[]) => {
  try { const saved = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : fallback; } catch { return fallback; }
};
const remember = (key: string, value: string[]) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const chip = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold';
const tones: Record<string, string> = {
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800', amber: 'border-amber-300 bg-amber-50 text-amber-900', red: 'border-red-200 bg-red-50 text-red-800',
  purple: 'border-purple-200 bg-purple-100 text-purple-800', gray: 'border-stone-200 bg-stone-100 text-stone-800'
};

export const DatabaseView: React.FC<DatabaseViewProps> = ({
  onSelectParcel, onEditParcel, onOpenAddParcel, onAddFarm, onOpenCropPlanting, onNavigateToReports, onLocateOnMap, onGive,
  initialSearchQuery, openCertificateOnLoad = false, onCertificateRouteHandled
}) => {
  const { registryPreferences, municipalBranding, parcels, deleteParcel, deleteBulkParcels, updateParcel, addSeasonalRecord, updateSeasonalRecord,
    currentUser, barangayProfiles, landingPageConfig, activeSeason, permissions, syncWithSupabase, t } = useApp();

  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || '');
  // Synchronize external filter triggers from RiceSsistant
  useEffect(() => { if (initialSearchQuery !== undefined) setSearchQuery(initialSearchQuery); }, [initialSearchQuery]);
  const [searchScope, setSearchScope] = useState<'all' | 'tag' | 'farmer'>('all');
  const [selectedBarangay, setSelectedBarangay] = useState('ALL');
  const [selectedSeason, setSelectedSeason] = useState('ALL_SEASONS');
  const [statusFilter, setStatusFilter] = useState('all');
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [readyOnly, setReadyOnly] = useState(false);
  const [sort, setSort] = useState({ id: 'farmer', descending: false });
  const [currentPage, setCurrentPage] = useState(1);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState(() => savedList('silago_records_hidden', []));
  const [printColumns, setPrintColumns] = useState(() => savedList('silago_records_print', PRINT_DEFAULT));
  const [choosing, setChoosing] = useState<'view' | 'print' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [parcelToDelete, setParcelToDelete] = useState<FarmParcel | null>(null);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [importing, setImporting] = useState<{ kind: ImportKind; file?: File | null; accept?: string } | null>(null);
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const receive = () => { const file = permissions.canAddParcels ? takeImport() : null; if (file) setImporting({ kind: 'farms', file }); };
    receive();
    window.addEventListener(IMPORT_EVENT, receive);
    return () => window.removeEventListener(IMPORT_EVENT, receive);
  }, [permissions.canAddParcels]);
  useEffect(() => { setSelectedTags([]); setCurrentPage(1); }, [selectedBarangay, selectedSeason, searchQuery, searchScope, statusFilter, columnFilters, readyOnly, showArchived]);
  useEffect(() => {
    if (!actionNotice) return;
    const timer = setTimeout(() => setActionNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [actionNotice]);

  // Certificate Modal state
  const [certificateParcel, setCertificateParcel] = useState<FarmParcel | null>(null);
  const [certificateBarangayScope, setCertificateBarangayScope] = useState('ALL');
  const [certificateSeasonScope, setCertificateSeasonScope] = useState('ALL_SEASONS');
  const [certificatePaperSize, setCertificatePaperSize] = useState<'folio' | 'letter' | 'a4'>('folio');
  const [certificateOrientation, setCertificateOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [certificateZoom, setCertificateZoom] = useState(85);
  useEffect(() => {
    if (!openCertificateOnLoad || parcels.length === 0) return;
    setCertificateParcel(parcels[0]);
    onCertificateRouteHandled?.();
  }, [openCertificateOnLoad, onCertificateRouteHandled, parcels]);

  const userAssigned = useMemo(() => getUserAssignedBarangays(currentUser), [currentUser]);

  // Harvest log
  const [seasonalModalOpen, setSeasonalModalOpen] = useState(false);
  const [seasonalFarmer, setSeasonalFarmer] = useState<FarmParcel | null>(null);
  const [seasonalRecordToEdit, setSeasonalRecordToEdit] = useState<SeasonalProductionRecord | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ isOpen: boolean; photoUrl: string; photoType: 'profile' | 'field'; parcel: FarmParcel | null }>({ isOpen: false, photoUrl: '', photoType: 'profile', parcel: null });

  const getFarmerDisplayName = (parcel: FarmParcel): string => {
    const name = parcel.farmerFamilyName && parcel.farmerGivenName
      ? `${parcel.farmerFamilyName.trim().toUpperCase()}, ${[parcel.farmerGivenName, parcel.farmerMiddleName, parcel.farmerSuffix].map((part) => part?.trim()).filter(Boolean).join(' ')}`
      : parcel.raiserName?.trim();
    return name ? formatRegistryName(name, registryPreferences.uppercaseNames) : 'UNNAMED FARMER';
  };
  const barangayName = (parcel: FarmParcel) => getBarangayLabel(getDisplayBarangay(parcel.barangay), barangayProfiles);
  const farmPlace = (parcel: FarmParcel) => parcel.farmLocation?.trim() || [getRecordedCropValue(parcel.purok), `Brgy. ${barangayName(parcel)}`].filter(Boolean).join(', ');

  const cropFacts = (parcel: FarmParcel): CropFacts => {
    const record = getSeasonRecord(parcel, selectedSeason);
    const current = currentCrop(parcel);
    const shown = matchesSeasonFilter(parcel.croppingSeason || parcel.season, selectedSeason);
    const volumes = (parcel.seasonalRecords || []).filter((item) => matchesSeasonFilter(item.season, selectedSeason) && hasActualProduction(item));
    return {
      variety: getRecordedCropValue(record?.seedVariety ?? (shown ? parcel.breed : '')), seedType: getRecordedCropValue(record?.seedType ?? (shown ? parcel.seedType : '')),
      tenure: getRecordedCropValue(record?.tenure ?? (shown ? parcel.sex : '')), ecosystem: getRecordedCropValue(record?.ecosystem ?? (shown ? parcel.purpose || parcel.ecosystem : '')),
      season: getRecordedCropValue(record?.season || (shown ? parcel.croppingSeason || parcel.season : '')) && getShortSeasonName(record?.season || parcel.croppingSeason || parcel.season || ''),
      production: volumes.length ? volumes.reduce((sum, item) => sum + item.actualProductionVolumeMt, 0) : undefined,
      status: getRecordedCropValue(current?.productionStatus)
    };
  };
  const columns = useMemo(() => recordColumns({ parcels, crop: cropFacts, date: (value) => formatRegistryDate(value, registryPreferences.dateFormat), precision: registryPreferences.areaPrecision }), [parcels, selectedSeason, registryPreferences]);
  const visibleColumns = columns.filter((column) => !hiddenColumns.includes(column.id));
  const readyTags = useMemo(() => new Set(harvestBoard(parcels).filter((row) => row.status !== 'Ripening').map((row) => row.parcel.tagNumber)), [parcels]);

  const filteredParcels = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const has = (...values: (string | undefined)[]) => values.some((value) => value?.toLowerCase().includes(q));
    const rows = parcels.filter((p) => {
      if (Boolean(p.isArchived || p.is_archived) !== showArchived || readyOnly && !readyTags.has(p.tagNumber)) return false;
      if (q && !(searchScope === 'tag' ? has(p.tagNumber, p.swineNameOrId) : has(p.raiserName, getFarmerDisplayName(p)) ||
        searchScope === 'all' && has(p.tagNumber, p.swineNameOrId, p.breed, p.barangay, p.purok, p.focalPerson))) return false;
      if (selectedBarangay === 'MY_ASSIGNED' ? userAssigned && !userAssigned.some((b) => matchBarangay(p.barangay, b)) :
        selectedBarangay.startsWith('SECTOR:') ? getBarangayPublicSector(p.barangay, barangayProfiles) !== selectedBarangay.slice(7) :
        selectedBarangay === 'ASSIGNED_10' ? !ASSIGNED_10_BARANGAYS.some((b) => matchBarangay(p.barangay, b)) :
        selectedBarangay !== 'ALL' && !matchBarangay(p.barangay, selectedBarangay)) return false;
      if (statusFilter === 'rejected' && p.farmerVerificationStatus !== 'Rejected' || statusFilter === 'gps' && !gpsProblems(p, barangayAt).length) return false;
      const status = p.farmerVerificationStatus === 'Rejected' ? 'Rejected' : p.parcelVerificationStatus || 'Pending Verification';
      if (statusFilter === 'verified' && status !== 'Verified by MAO' || statusFilter === 'pending' && status !== 'Pending Verification' || statusFilter === 'flagged' && status !== 'Flagged / Needs Revision') return false;
      if (['irrigated', 'rainfed'].includes(statusFilter) && !(p.purpose || '').toLowerCase().includes(statusFilter)) return false;
      if (['owner', 'tenant'].includes(statusFilter) && !(p.sex || '').toLowerCase().includes(statusFilter)) return false;
      return matchesColumns(p, columns, columnFilters);
    });
    const column = sort.id === 'farmer' ? { value: getFarmerDisplayName } : sort.id === 'tag' ? { value: (p: FarmParcel) => p.tagNumber } : columns.find((item) => item.id === sort.id) || { value: getFarmerDisplayName };
    return sortByColumn(rows, column, sort.descending);
  }, [parcels, searchQuery, searchScope, statusFilter, selectedBarangay, columnFilters, columns, readyOnly, readyTags, userAssigned, showArchived, sort, barangayProfiles, registryPreferences]);

  const archivedCount = parcels.filter((p) => Boolean(p.isArchived || p.is_archived)).length;
  const advancedCount = Object.values(columnFilters).filter((value) => value.trim()).length + (selectedSeason !== 'ALL_SEASONS' ? 1 : 0);
  const filterCount = advancedCount + [searchQuery.trim(), searchScope !== 'all', selectedBarangay !== 'ALL', statusFilter !== 'all', showArchived, readyOnly].filter(Boolean).length;
  const resetFilters = () => { setSearchQuery(''); setSearchScope('all'); setSelectedBarangay('ALL'); setStatusFilter('all'); setSelectedSeason('ALL_SEASONS'); setColumnFilters({}); setShowArchived(false); setReadyOnly(false); };

  const farmerGroups = useMemo(() => groupRegistryRows(filteredParcels), [filteredParcels]);
  const totalPages = Math.max(1, Math.ceil(farmerGroups.length / FARMERS_PER_PAGE));
  useEffect(() => setCurrentPage((page) => Math.min(page, totalPages)), [totalPages]);
  const pageGroups = farmerGroups.slice((currentPage - 1) * FARMERS_PER_PAGE, currentPage * FARMERS_PER_PAGE);
  const farmsBefore = farmerGroups.slice(0, (currentPage - 1) * FARMERS_PER_PAGE).reduce((sum, group) => sum + group.length, 0);
  const farmsHere = pageGroups.reduce((sum, group) => sum + group.length, 0);
  const totalArea = filteredParcels.reduce((sum, parcel) => sum + farmArea(parcel), 0);
  const seasonOptions = useMemo(() => getParcelSeasonOptions(parcels), [parcels]);

  const certificateCandidates = useMemo(
    () => filteredParcels.filter((parcel) => (certificateBarangayScope === 'ALL' || matchBarangay(parcel.barangay, certificateBarangayScope)) &&
      (certificateSeasonScope === 'ALL_SEASONS' || (parcel.seasonalRecords || []).some((record) => matchesSeasonFilter(record.season, certificateSeasonScope) || matchesSeasonFilter(record.seasonName, certificateSeasonScope)))),
    [filteredParcels, certificateBarangayScope, certificateSeasonScope]
  );
  const certificatePageSize = certificatePaperSize === 'folio'
    ? (certificateOrientation === 'portrait' ? '8.5in 13in' : '13in 8.5in')
    : certificatePaperSize === 'a4'
      ? (certificateOrientation === 'portrait' ? '210mm 297mm' : '297mm 210mm')
      : (certificateOrientation === 'portrait' ? '8.5in 11in' : '11in 8.5in');
  const certificatePageWidth = certificatePaperSize === 'folio'
    ? (certificateOrientation === 'portrait' ? '816px' : '1248px')
    : certificatePaperSize === 'a4'
      ? (certificateOrientation === 'portrait' ? '794px' : '1123px')
      : (certificateOrientation === 'portrait' ? '816px' : '1056px');
  useEffect(() => {
    if (certificateParcel && !certificateCandidates.some((parcel) => parcel.tagNumber === certificateParcel.tagNumber) && certificateCandidates[0]) setCertificateParcel(certificateCandidates[0]);
  }, [certificateCandidates, certificateParcel]);

  // Records on paper and in files
  const recordRows = (parcel: FarmParcel): [string, string][] => [['Farm / Parcel ID', `${farmLabel(parcel)}, ${parcel.tagNumber}`], ['Farmer', getFarmerDisplayName(parcel)], ['Farm Location', farmPlace(parcel)],
    ...columns.map((column): [string, string] => [column.label, column.value(parcel) || 'Not recorded'])];
  const attempt = (work: () => void) => { try { work(); } catch (error) { setActionNotice(error instanceof Error ? error.message : 'This could not be opened. Try again.'); } };
  const printRecord = (parcel: FarmParcel) => attempt(() => printOfficeDocument({ title: 'Rice Farm Record', sections: [{ title: getFarmerDisplayName(parcel), rows: [['Field', 'Details'], ...recordRows(parcel)] }], signatories: ['Farmer', 'LFT Officer', 'Municipal Agriculture Office'] }));
  const downloadPdf = (parcel: FarmParcel) => attempt(() => {
    const bytes = recordPdf({ heading: ['Republic of the Philippines', 'Province of Southern Leyte', 'Municipality of Silago', 'Office of the Municipal Agriculturist (DA-MAO)'], title: 'Rice Farm Record', rows: recordRows(parcel),
      signatories: ['Farmer', 'LFT Officer', 'Municipal Agriculture Office'], footer: `${parcel.tagNumber}, printed ${new Date().toLocaleDateString('en-PH')}.` });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rice-farm-${parcel.tagNumber.replace(/[^\w-]+/g, '-')}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const listColumns = (list: RecordColumn[]): string[][] => [['No.', 'Farm / Parcel ID', 'Farmer', ...list.map((column) => column.label)],
    ...filteredParcels.map((parcel, index) => [String(index + 1), parcel.tagNumber, getFarmerDisplayName(parcel), ...list.map((column) => column.value(parcel) || '')])];
  const paperColumns = columns.filter((column) => printColumns.includes(column.id));
  const scopeTitle = `${showArchived ? 'Archived records' : 'Active records'}, ${filteredParcels.length} ${filteredParcels.length === 1 ? 'farm' : 'farms'}, ${totalArea.toFixed(registryPreferences.areaPrecision)} ha`;
  const signatories = ['Prepared by', registryPreferences.agriculturistName ? `${registryPreferences.agriculturistName}, Municipal Agriculturist` : 'Municipal Agriculturist'];
  const printList = () => attempt(() => printOfficeDocument({ title: 'Official Rice Farm Registry', landscape: paperColumns.length > 5, sections: [{ title: scopeTitle, rows: listColumns(paperColumns) }], signatories }));
  const exportCsv = () => saveCsv('silago-rice-records', listColumns(columns));
  const exportWord = () => {
    const safe = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
    const [head, ...body] = listColumns(paperColumns);
    const html = `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Rice Farm Registry</title><style>@page{size:A4 landscape;margin:1.5cm}body{font:10pt Arial}h1,p{text-align:center;margin:2pt}table{border-collapse:collapse;width:100%;margin-top:12pt}th,td{border:1px solid #888;padding:4pt;text-align:left}th{background:#214e39;color:#fff}</style></head><body>
      <p>Republic of the Philippines</p><p>Province of Southern Leyte</p><p><b>${safe(municipalBranding.municipalityName)}</b></p><h1>Official Rice Farm Registry</h1><p>${safe(scopeTitle)}</p>
      <table><tr>${head.map((cell) => `<th>${safe(cell)}</th>`).join('')}</tr>${body.map((row) => `<tr>${row.map((cell) => `<td>${safe(cell)}</td>`).join('')}</tr>`).join('')}</table>
      <br><br><table style="border:0"><tr>${signatories.map((name) => `<td style="border:0;padding-top:30pt">______________________________<br>${safe(name)}</td>`).join('')}</tr></table></body></html>`;
    const url = URL.createObjectURL(new Blob(['\ufeff', html], { type: 'application/msword' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `silago-rice-records-${new Date().toISOString().slice(0, 10)}.doc`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Record changes
  const readyMark = (parcel: FarmParcel) => currentCrop(parcel)?.fieldNotes?.[READY_NOTE] || '';
  const toggleReady = async (parcel: FarmParcel) => {
    const crop = currentCrop(parcel);
    if (!parcel.plantingDate || crop && crop.productionStatus !== 'Standing Crop') { setActionNotice('Record the planting of the current crop first, then mark it ready for harvest.'); return; }
    const marked = readyMark(parcel);
    const fieldNotes = { ...crop?.fieldNotes, [READY_NOTE]: marked ? '' : new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10) };
    try {
      if (crop) await updateSeasonalRecord(parcel.tagNumber, crop.id, { fieldNotes });
      else await addSeasonalRecord(parcel.tagNumber, {
        season: parcel.croppingSeason || ACTIVE_SEASON, seedVariety: parcel.breed, seedType: (parcel.seedType || '') as SeasonalProductionRecord['seedType'], plantingDate: parcel.plantingDate,
        estimatedHarvestDate: '', harvestedAreaHa: farmArea(parcel) || undefined, actualProductionVolumeMt: 0, yieldMtPerHa: 0, productionStatus: 'Standing Crop', lftOfficerName: currentUser?.name || '', fieldNotes
      });
      setActionNotice(marked ? `${getFarmerDisplayName(parcel)} is no longer marked ready.` : `${getFarmerDisplayName(parcel)} is ready for harvest. Set the day in Ready for Harvest.`);
    } catch (error) { setActionNotice(error instanceof Error ? error.message : 'The mark could not be saved. Try again.'); }
  };
  const setArchive = async (rows: FarmParcel[], archive: boolean) => {
    let done = 0;
    try {
      for (const parcel of rows) { await updateParcel(parcel.tagNumber, { isArchived: archive, is_archived: archive }); done++; }
      setSelectedTags([]);
      setActionNotice(`${done} ${done === 1 ? 'farm' : 'farms'} ${archive ? 'moved to Record Archives' : 'restored to the active records'}.`);
    } catch (error) { setActionNotice(`${done} of ${rows.length} saved. ${error instanceof Error ? error.message : 'Try the rest again.'}`); }
  };
  const logHarvest = (parcel: FarmParcel) => { setSeasonalFarmer(parcel); setSeasonalRecordToEdit(currentCrop(parcel) || (selectedSeason === 'ALL_SEASONS' ? null : getSeasonRecord(parcel, selectedSeason)) || null); setSeasonalModalOpen(true); };

  const selectedParcels = useMemo(() => parcels.filter((p) => selectedTags.includes(p.tagNumber)), [parcels, selectedTags]);
  const allSelected = filteredParcels.length > 0 && filteredParcels.every((p) => selectedTags.includes(p.tagNumber));
  useEffect(() => { if (headerCheckboxRef.current) headerCheckboxRef.current.indeterminate = selectedTags.length > 0 && !allSelected; }, [selectedTags, allSelected]);
  const select = (tags: string[], on: boolean) => setSelectedTags((previous) => on ? [...new Set([...previous, ...tags])] : previous.filter((tag) => !tags.includes(tag)));
  const handleBulkDeleteSubmit = async () => {
    if (!permissions.canDeleteParcels) { setActionNotice('Only the Central Admin can delete records.'); setShowBulkDeleteModal(false); return; }
    setIsBulkDeleting(true);
    try {
      const count = selectedTags.length;
      await deleteBulkParcels(selectedTags);
      setSelectedTags([]);
      setShowBulkDeleteModal(false);
      setActionNotice(`${count} farm records deleted.`);
    } catch (error) { setActionNotice(error?.message || 'The records could not be deleted.'); } finally { setIsBulkDeleting(false); }
  };

  const rowActions = (parcel: FarmParcel, onPhone: boolean): MenuGroup[] => {
    const inScope = isUserAuthorizedForBarangay(currentUser, parcel.barangay);
    const canLog = canUserRecordSeasonalProduction(currentUser, parcel.barangay);
    const archived = Boolean(parcel.isArchived || parcel.is_archived);
    return [{ items: [
      { label: 'View Details', icon: Eye, onSelect: () => onSelectParcel(parcel) },
      // The phone list already shows every farm of the farmer.
      ...(onPhone ? [] : [{ label: expanded.includes(farmerKey(parcel)) ? 'Hide Farmer’s Farms' : 'View Farmer’s Farms', icon: UserIcon, onSelect: () => toggleGroup(farmerKey(parcel)) }]),
      ...(permissions.canAddParcels && inScope && !archived ? [{ label: 'Add Farm', icon: Plus, onSelect: () => onAddFarm(parcel) }] : []),
      ...(permissions.canEditParcels && inScope ? [{ label: 'Edit Record', icon: Pencil, onSelect: () => onEditParcel(parcel) }] : []),
      ...(onLocateOnMap && hasFarmPoint(parcel) ? [{ label: 'View on GIS Map', icon: MapPin, onSelect: () => onLocateOnMap(parcel) }] : []),
      { label: 'Print Record', icon: Printer, onSelect: () => printRecord(parcel) },
      { label: 'Download PDF', icon: FileDown, onSelect: () => downloadPdf(parcel) },
      { label: 'Generate Certificate', icon: FileText, onSelect: () => setCertificateParcel(parcel) },
      ...(onGive && inScope && !archived ? [{ label: 'Give Seed & Fertilizer', icon: HandHeart, onSelect: () => onGive(parcel) }] : []),
      ...(canLog && !archived ? [
        ...(onOpenCropPlanting ? [{ label: 'Crop Registry', icon: Wheat, onSelect: () => onOpenCropPlanting(parcel) }] : []),
        { label: readyMark(parcel) ? 'Remove Ready Mark' : 'Mark Ready for Harvest', icon: CircleCheck, onSelect: () => void toggleReady(parcel) },
        { label: 'Mark as Harvested', icon: PackageCheck, onSelect: () => logHarvest(parcel) }] : []),
      ...(permissions.canEditParcels && inScope ? [{ label: archived ? 'Restore Record' : 'Archive Record', icon: archived ? ArchiveRestore : Archive, onSelect: () => void setArchive([parcel], !archived) }] : []),
      ...(permissions.canDeleteParcels ? [{ label: 'Delete Record', icon: Trash2, tone: 'text-red-700', onSelect: () => setParcelToDelete(parcel) }] : [])
    ] }];
  };
  const toggleGroup = (key: string) => setExpanded((list) => list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  const moreActions: MenuGroup[] = [
    { title: 'Records', items: [{ label: 'Refresh Records', icon: RefreshCw, onSelect: async () => { try { await syncWithSupabase(); setActionNotice('Records refreshed.'); } catch { setActionNotice('The records could not be refreshed. Check the connection and try again.'); } } }] },
    { title: 'Display', items: [
      { label: readyOnly ? 'Show all records' : `Ready for Harvest (${readyTags.size})`, icon: Sparkles, tone: 'text-orange-600', onSelect: () => setReadyOnly(!readyOnly) },
      { label: 'Choose visible columns', icon: Columns2, tone: 'text-emerald-700', onSelect: () => setChoosing('view') }] },
    { title: 'Import records', items: permissions.canAddParcels ? [
      { label: 'Import CSV', icon: FileSpreadsheet, tone: 'text-purple-700', onSelect: () => setImporting({ kind: 'farms', accept: '.csv' }) },
      { label: 'Import Excel Spreadsheet', icon: FileSpreadsheet, tone: 'text-purple-700', onSelect: () => setImporting({ kind: 'farms', accept: '.xlsx,.xls' }) },
      { label: 'Import JSON / Records File', icon: Upload, tone: 'text-purple-700', onSelect: () => setImporting({ kind: 'farms', accept: '.json' }) },
      { label: 'Import past assistance', icon: Upload, tone: 'text-purple-700', onSelect: () => setImporting({ kind: 'aid' }) }] : [] },
    { title: 'Print and export', items: permissions.canExportDatabase ? [
      { label: `Print current records (${filteredParcels.length})`, icon: Printer, tone: 'text-emerald-700', onSelect: printList },
      { label: 'Export Excel (.CSV)', icon: FileSpreadsheet, tone: 'text-emerald-700', onSelect: exportCsv },
      { label: 'Export Word (.DOC)', icon: FileText, tone: 'text-blue-700', onSelect: exportWord },
      { label: 'Select print columns', icon: Columns2, tone: 'text-emerald-700', onSelect: () => setChoosing('print') },
      { label: 'Production reports', icon: Printer, tone: 'text-emerald-700', onSelect: () => onNavigateToReports?.() }] : [] }
  ];

  const cell = (column: RecordColumn, parcel: FarmParcel) => {
    const value = column.value(parcel);
    if (!value) return <span className="text-stone-500">—</span>;
    if (column.id === 'age') return <span className={`${chip} ${tones.green} !px-2.5 !py-1 !text-xs`}><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{value}</span>;
    if (column.id === 'area') return <span className={`${chip} ${tones.green} !rounded`}>{value}</span>;
    if (column.id === 'scale') return <span className={`${chip} ${tones.purple} !rounded`}>{value}</span>;
    if (column.id === 'ecosystem' || column.id === 'seedType') return <span className={`${chip} ${tones.gray}`}>{value}</span>;
    if (column.id === 'map') return <span className={`${chip} !rounded ${value === 'Not mapped' ? tones.amber : tones.green}`}>{value}</span>;
    if (column.id === 'verification') return <span className={`${chip} ${/verified by/i.test(value) ? tones.green : /flagged|rejected/i.test(value) ? tones.red : tones.amber}`}>{value}</span>;
    if (column.id === 'status') return <span className={`${chip} ${/damaged|failure/i.test(value) ? tones.red : /no crop/i.test(value) ? tones.gray : tones.green}`}>{value}</span>;
    return <span className={`inline-block max-w-[260px] whitespace-normal break-words ${['variety', 'barangay', 'production'].includes(column.id) ? 'font-semibold' : 'font-medium'}`}>{column.id === 'barangay' ? `Brgy. ${barangayName(parcel)}` : value}</span>;
  };
  const synced = (parcel: FarmParcel) => parcel.is_pending_sync || parcel.isPendingSync
    ? <span className={`${chip} ${tones.amber}`} title="Saved on this device. It will be sent when the connection returns.">Waiting to sync</span>
    : <span className={`${chip} ${tones.green}`}><CheckCircle2 className="h-3 w-3" /> Synced</span>;
  const registered = (parcel: FarmParcel) => parcel.registrationDate ? `Reg: ${formatRegistryDate(parcel.registrationDate, registryPreferences.dateFormat)}` : 'Reg: not recorded';
  const photo = (parcel: FarmParcel, size: string) => { const url = getLandPhoto(parcel); const box = `${size} shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 text-stone-500`;
    return url ? <button type="button" aria-label={`View photo of ${parcel.tagNumber}`} onClick={() => setPhotoPreview({ isOpen: true, photoUrl: url, photoType: 'field', parcel })} className={`${box} cursor-pointer`}><SafeImage src={url} alt="" fallbackType="field" className="h-full w-full object-cover" /></button>
      : <span aria-hidden="true" className={`${box} grid place-items-center`}><Wheat className="h-4 w-4" /></span>; };
  const actions = (parcel: FarmParcel, onPhone = false) => <ActionMenu label={`Actions for ${parcel.tagNumber}`} groups={rowActions(parcel, onPhone)}
    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"><EllipsisVertical className="h-4 w-4" /><span>Actions</span></ActionMenu>;
  const farmCard = (parcel: FarmParcel, onPhone = false) => <article key={parcel.tagNumber} className="rounded-xl border border-stone-200 bg-white p-3">
    <div className="flex flex-wrap items-center gap-3">
      <input type="checkbox" aria-label={`Select ${parcel.tagNumber}`} checked={selectedTags.includes(parcel.tagNumber)} onChange={(event) => select([parcel.tagNumber], event.target.checked)} className="h-4 w-4 accent-emerald-700" />
      {photo(parcel, 'h-12 w-12')}
      <div className="min-w-0 flex-1 space-y-0.5 text-xs"><p className="font-mono font-bold text-emerald-950">{parcel.tagNumber}</p><p className="text-stone-600">{farmLabel(parcel)}, {registered(parcel)} {synced(parcel)}</p>
        <p className="font-semibold">{columns.find((column) => column.id === 'variety')?.value(parcel) || 'Variety not recorded'}</p>
        <p className="text-stone-700">{['tenure', 'ecosystem', 'area', 'age'].map((id) => columns.find((column) => column.id === id)?.value(parcel)).filter(Boolean).join(' · ')} · Brgy. {barangayName(parcel)}</p>
        <p className="text-stone-700">{columns.find((column) => column.id === 'status')?.value(parcel)} · {parcel.parcelVerificationStatus || 'Pending Verification'}{readyMark(parcel) && ' · Marked ready for harvest'}</p></div>
      {actions(parcel, onPhone)}
    </div></article>;
  const header = (id: string, label: string, className = '') => <th key={id} scope="col" aria-sort={sort.id === id ? sort.descending ? 'descending' : 'ascending' : undefined} className={`records-th border-r border-stone-200 !p-0 ${className}`}>
    <button type="button" onClick={() => { setSort({ id, descending: sort.id === id && !sort.descending }); setCurrentPage(1); }} className="flex w-full cursor-pointer items-center gap-1.5 px-4 py-[15px] text-left uppercase hover:bg-stone-200/50">
      {id === 'tag' && <Lock className="h-3 w-3 text-stone-500" />}{label}{sort.id === id && (sort.descending ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}</button></th>;
  const searching = Boolean(searchQuery.trim());

  return (
    <div className="records-page mx-auto max-w-[1400px] space-y-6 text-gov-ink">
      {actionNotice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-950">
        {actionNotice}<button type="button" aria-label="Close message" onClick={() => setActionNotice(null)} className="cursor-pointer p-1"><X className="h-4 w-4" /></button></div>}

      <section className="records-card p-5">
        <div className="flex flex-wrap items-center gap-2.5"><h1 className="text-[22px] font-bold leading-tight tracking-tight">{t('database.title', 'Rice Farm Records Registry')}</h1>
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-sm font-bold text-emerald-900">{parcels.filter((p) => !(p.isArchived || p.is_archived)).length} Farms</span></div>
        <p className="mt-1.5 text-sm text-stone-600">Central list of Silago rice farms with fixed farm ID tags, crop age counted from planting, and MAO verification.</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button type="button" aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)} className={`records-btn ${showArchived ? '!border-amber-400 !bg-amber-50' : ''}`}><Archive className="h-4 w-4" /> {showArchived ? 'Back to active records' : 'Record Archives'} <span className="tabular-nums">{archivedCount}</span></button>
          <ActionMenu wide label="More actions" groups={moreActions} className="records-btn">More actions <ChevronDown className="h-4 w-4" /></ActionMenu>
          {permissions.canAddParcels && <button type="button" onClick={onOpenAddParcel} className="records-btn records-btn-main"><Plus className="h-4 w-4" /> Register Farm</button>}
        </div>
      </section>

      {importing && <ImportRecords kind={importing.kind} file={importing.file} accept={importing.accept} onClose={() => setImporting(null)} />}
      {choosing && <ColumnDialog title={choosing === 'view' ? 'Choose visible columns' : 'Select print columns'} columns={columns} chosen={choosing === 'view' ? visibleColumns.map((column) => column.id) : printColumns}
        onChange={(ids) => { if (choosing === 'print') { setPrintColumns(ids); remember('silago_records_print', ids); } else { const hidden = columns.filter((column) => !ids.includes(column.id)).map((column) => column.id); setHiddenColumns(hidden); remember('silago_records_hidden', hidden); } }} onClose={() => setChoosing(null)} />}

      <section aria-label="Search and filters" className="records-card space-y-4 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
            <input type="search" aria-label="Search records" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search by Farm ID Tag or Farmer Name" className="records-input !pl-11" /></div>
          <div role="group" aria-label="Search scope" className="flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-100 p-1 text-xs font-semibold">
            <span className="hidden px-2 text-[11px] font-bold uppercase tracking-wider text-stone-600 sm:inline">Scope:</span>
            {([['all', 'All Fields', null], ['tag', 'Tag ID', Tag], ['farmer', 'Owner Name', UserIcon]] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={searchScope === id} onClick={() => setSearchScope(id)}
              className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 ${searchScope === id ? 'bg-white font-bold text-gov-ink shadow-sm' : 'text-stone-700 hover:bg-white/60'}`}>{Icon && <Icon className="h-3.5 w-3.5" />}{label}</button>)}</div>
        </div>
        <div className="grid gap-3 text-sm font-semibold md:grid-cols-2">
          <label>Barangay<select value={selectedBarangay} onChange={(event) => setSelectedBarangay(event.target.value)} className="records-input mt-1.5">
            <option value="ALL">All Barangays (15)</option>{userAssigned && <option value="MY_ASSIGNED">My assigned barangays</option>}
            {(['coastal', 'inland'] as const).map((sector) => <option key={sector} value={'SECTOR:' + sector}>{getPublicSectorLabel(sector, landingPageConfig)}</option>)}
            <option value="ASSIGNED_10">Official barangays (consolidated)</option>{BARANGAYS.map((b) => <option key={b.name} value={b.name}>{getBarangayLabel(b.name, barangayProfiles)}</option>)}</select></label>
          <label>Record status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="records-input mt-1.5">
            <option value="all">All Statuses</option><option value="verified">Verified by MAO</option><option value="pending">Pending Verification</option><option value="flagged">Flagged / Needs Revision</option><option value="rejected">Rejected registration</option><option value="gps">Farm location to check</option>
            <option value="irrigated">Irrigated Lowland (NIA)</option><option value="rainfed">Rainfed Lowland</option><option value="owner">Owner-Cultivated</option><option value="tenant">Tenanted / Leased</option></select></label>
        </div>
        <div className="border-t border-stone-100 pt-3">
          <button type="button" aria-expanded={showAdvancedFilters} onClick={() => setShowAdvancedFilters(!showAdvancedFilters)} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><ChevronDown className={`h-4 w-4 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} /> Advanced filters <span className={`${chip} ${tones.gray}`}>{advancedCount} active</span></button>
          {showAdvancedFilters && <div className="mt-2 grid gap-3 text-sm font-semibold sm:grid-cols-2 lg:grid-cols-3">
            <label>Season<select value={selectedSeason} onChange={(event) => setSelectedSeason(event.target.value)} className="records-input mt-1.5"><option value="ALL_SEASONS">All Seasons</option>{seasonOptions.map((season) => <option key={season} value={season}>{getShortSeasonName(season)}</option>)}</select></label>
            {columns.filter((column) => !['barangay', 'season'].includes(column.id)).map((column) => <label key={column.id}>{column.label}<input value={columnFilters[column.id] || ''} onChange={(event) => setColumnFilters({ ...columnFilters, [column.id]: event.target.value })} placeholder={`Filter ${column.label}...`} className="records-input mt-1.5" /></label>)}
          </div>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-sm text-stone-600">
          <p className="flex flex-wrap items-center gap-2"><span className={`${chip} ${tones.gray} !text-xs`}>{filterCount} active {filterCount === 1 ? 'filter' : 'filters'}</span>
            Showing {farmsHere ? `${farmsBefore + 1}–${farmsBefore + farmsHere}` : '0'} of {filteredParcels.length} {searching ? 'matching farms' : 'farms'}
            {filterCount > 0 && <button type="button" onClick={resetFilters} className="cursor-pointer font-bold text-emerald-800 underline">Reset</button>}</p>
          <p>Database Total: {parcels.length} recorded farms ({totalArea.toFixed(registryPreferences.areaPrecision)} ha shown)</p>
        </div>
      </section>

      {selectedTags.length > 0 && <div role="region" aria-label="Selected records" className="sticky top-2 z-40 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm shadow-lg">
        <p className="flex items-center gap-2 font-bold"><CheckSquare className="h-4 w-4 text-emerald-800" /> {selectedTags.length} {selectedTags.length === 1 ? 'farm' : 'farms'} selected, {selectedParcels.reduce((sum, p) => sum + farmArea(p), 0).toFixed(2)} ha</p>
        <div className="flex flex-wrap gap-2"><button type="button" className="records-btn" onClick={() => setSelectedTags([])}>Clear</button>
          {permissions.canEditParcels && <button type="button" className="records-btn" onClick={() => void setArchive(selectedParcels, !showArchived)}>{showArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} {showArchived ? 'Restore' : 'Archive'}</button>}
          {permissions.canDeleteParcels && <button type="button" className="records-btn !border-red-300 !text-red-800" onClick={() => setShowBulkDeleteModal(true)}><Trash2 className="h-4 w-4" /> Delete</button>}</div></div>}

      <section aria-label="Farm records" className="records-card overflow-clip">
        {!pageGroups.length ? <div className="px-5 py-14 text-center text-sm"><p className="font-semibold">No farm matches your search and filters.</p>
          {filterCount > 0 && <button type="button" onClick={resetFilters} className="records-btn mt-4">Clear all filters</button>}</div> : <>
        <div ref={tableRef} className="records-scroll hidden overflow-x-auto md:block">
          <table className="records-table w-full min-w-[1250px] whitespace-nowrap text-left text-xs">
            <thead className="border-b border-stone-200"><tr>
              <th scope="col" className="records-th sticky left-0 z-20 w-10 min-w-10 border-r border-stone-200 !px-3 text-center"><input ref={headerCheckboxRef} type="checkbox" aria-label="Select all farms" checked={allSelected} onChange={() => select(filteredParcels.map((p) => p.tagNumber), !allSelected)} className="h-4 w-4 cursor-pointer accent-emerald-700" /></th>
              {header('tag', 'Farm ID Tag', 'sticky left-[39px] z-20 w-48 min-w-48')}{header('farmer', 'Farmer Name', 'min-w-[230px]')}
              {visibleColumns.map((column) => header(column.id, column.label))}
              <th scope="col" className="records-th sticky right-0 z-30 w-[120px] min-w-[120px] border-l border-stone-200 !px-2 text-center">Actions</th></tr></thead>
            <tbody>{pageGroups.map((group) => { const parcel = group[0]; const key = farmerKey(parcel); const open = expanded.includes(key); const tags = group.map((item) => item.tagNumber); const picked = tags.filter((tag) => selectedTags.includes(tag)).length;
              return <React.Fragment key={key}>
                <tr className={`group border-b border-stone-200 ${picked ? 'is-picked' : ''}`}>
                  <td className="records-fixed sticky left-0 z-20 border-r border-stone-200 !px-3 text-center"><input type="checkbox" aria-label={`Select all ${group.length} farms of ${getFarmerDisplayName(parcel)}`} checked={picked === tags.length} ref={(node) => { if (node) node.indeterminate = picked > 0 && picked < tags.length; }} onChange={(event) => select(tags, event.target.checked)} className="h-4 w-4 cursor-pointer accent-emerald-700" /></td>
                  <td className="records-fixed sticky left-[39px] z-10 border-r border-stone-200"><div className="flex items-center gap-2.5">{photo(parcel, 'h-9 w-9')}<div className="space-y-0.5"><span className="flex items-center gap-1 font-mono font-bold text-emerald-950"><Lock className="h-3 w-3 text-stone-500" />{parcel.tagNumber}</span><span className="block text-stone-500">{registered(parcel)}</span>{synced(parcel)}</div></div></td>
                  <td className="border-r border-stone-200"><div className="flex items-start gap-1.5"><button type="button" aria-label={`${open ? 'Hide' : 'Show'} farms of ${getFarmerDisplayName(parcel)}`} aria-expanded={open} onClick={() => toggleGroup(key)} className="mt-0.5 cursor-pointer rounded-sm text-stone-600 hover:text-emerald-800"><ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} /></button>
                    <div className="min-w-0 space-y-0.5"><button type="button" onClick={() => onSelectParcel(parcel)} className="cursor-pointer text-left text-sm font-bold hover:text-emerald-800">{getFarmerDisplayName(parcel)}</button>
                      <span className="block text-emerald-800">Farm: {farmPlace(parcel)}</span>{getRecordedCropValue(parcel.contactNumber) && <span className="block font-mono text-stone-600">{parcel.contactNumber}</span>}
                      <span className={`${chip} ${tones.gray} !rounded`}>{group.length} {group.length === 1 ? 'farm' : 'farms'}</span></div></div></td>
                  {visibleColumns.map((column) => <td key={column.id} className="border-r border-stone-200">{cell(column, parcel)}</td>)}
                  <td className="records-fixed sticky right-0 z-20 border-l border-stone-200 !px-2 text-center">{actions(parcel)}</td></tr>
                {open && <tr className="records-open border-b border-stone-200"><td colSpan={visibleColumns.length + 4} className="bg-stone-50"><div className="sticky left-4 w-[min(64rem,calc(100vw-24rem))] space-y-2"><h3 className="text-xs font-bold text-stone-700">Farms of {getFarmerDisplayName(parcel)}, {group.reduce((sum, item) => sum + farmArea(item), 0).toFixed(2)} ha in all</h3>{group.map((item) => farmCard(item))}</div></td></tr>}
              </React.Fragment>; })}</tbody>
          </table>
        </div>
        <SideScroller target={tableRef} watch={`${visibleColumns.length}/${pageGroups.length}`} />
        <ul className="divide-y divide-stone-200 md:hidden">{pageGroups.map((group) => <li key={farmerKey(group[0])} className="space-y-2 p-4"><h2 className="font-bold">{getFarmerDisplayName(group[0])}</h2>{group.map((item) => farmCard(item, true))}</li>)}</ul></>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 bg-stone-50 px-4 py-3 text-sm">
          <p>Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> ({farmerGroups.length} {farmerGroups.length === 1 ? 'farmer' : 'farmers'} · {filteredParcels.length} {filteredParcels.length === 1 ? 'record' : 'records'})</p>
          <div className="flex flex-wrap items-center gap-1.5">{([['First', 1, currentPage === 1], ['Previous', currentPage - 1, currentPage === 1]] as const).map(([label, page, off]) => <button key={label} type="button" disabled={off} onClick={() => setCurrentPage(page)} className="records-btn">{label}</button>)}
            <span aria-current="page" className="inline-flex min-h-11 items-center rounded-lg bg-emerald-100 px-3 font-bold text-emerald-900">Page {currentPage} of {totalPages}</span>
            {([['Next', currentPage + 1, currentPage === totalPages], ['Last', totalPages, currentPage === totalPages]] as const).map(([label, page, off]) => <button key={label} type="button" disabled={off} onClick={() => setCurrentPage(page)} className="records-btn">{label}</button>)}</div>
        </div>
      </section>

      {/* Seasonal Production Modal for LFT Input */}
      {seasonalModalOpen && seasonalFarmer && (
        <SeasonalProductionModal
          isOpen={seasonalModalOpen}
          onClose={() => {
            setSeasonalModalOpen(false);
            setSeasonalFarmer(null);
            setSeasonalRecordToEdit(null);
          }}
          farmer={seasonalFarmer}
          existingRecord={seasonalRecordToEdit}
          defaultSeason={selectedSeason === 'ALL_SEASONS' ? activeSeason : selectedSeason}
        />
      )}

      {/* Bulk Delete Confirmation Modal */}
      {showBulkDeleteModal && selectedTags.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 border border-slate-200 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-100 rounded-xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Confirm Bulk Deletion ({selectedTags.length} Records)
                </h3>
                <p className="text-xs text-slate-500">
                  Are you sure you want to delete {selectedTags.length} selected farm records from Supabase?
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs max-h-48 overflow-y-auto">
              <div className="font-bold text-slate-700 pb-1 border-b border-slate-200 flex justify-between">
                <span>Selected Farmer Registrations</span>
                <span className="text-slate-500 font-mono font-normal">{selectedTags.length} total</span>
              </div>
              {selectedParcels.slice(0, 10).map((p) => (
                <div key={p.tagNumber} className="flex justify-between items-center py-1 border-b border-slate-100 last:border-0">
                  <div>
                    <span className="font-bold text-slate-900">{p.raiserName}</span>
                    <span className="text-[10px] text-slate-500 block">Brgy. {p.barangay}</span>
                  </div>
                  <span className="font-mono text-xs text-blue-900 font-bold">{p.swineNameOrId || p.tagNumber}</span>
                </div>
              ))}
              {selectedParcels.length > 10 && (
                <div className="text-center text-[11px] text-slate-500 pt-1 font-semibold">
                  ...and {selectedParcels.length - 10} more records
                </div>
              )}
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Warning: This action will permanently remove these records from the Supabase database and cannot be undone.</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => setShowBulkDeleteModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={handleBulkDeleteSubmit}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                {isBulkDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting from Supabase...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Yes, Delete {selectedTags.length} Records</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {parcelToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-slate-200 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-100 rounded-xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Delete Farmer Registration
                </h3>
                <p className="text-xs text-slate-500">
                  Are you sure you want to permanently delete this registration?
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Tag ID:</span>
                <span className="font-mono font-bold text-slate-900">{parcelToDelete.tagNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Farmer / Tiller:</span>
                <span className="font-bold text-slate-900">{parcelToDelete.raiserName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-medium">Location:</span>
                <span className="font-semibold text-slate-900">Brgy. {parcelToDelete.barangay}</span>
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Warning: This will remove all linked seasonal production records.</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setParcelToDelete(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const { tagNumber, raiserName } = parcelToDelete;
                  try {
                    await deleteParcel(tagNumber);
                    setActionNotice(`Farm parcel ${tagNumber} (${raiserName}) was deleted.`);
                  } catch (error) {
                    setActionNotice(error?.message || 'Unable to delete this farm parcel.');
                  } finally {
                    setParcelToDelete(null);
                    setTimeout(() => setActionNotice(null), 5000);
                  }
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Registration</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Georeference Certificate Modal */}
      {certificateParcel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-6xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto animate-in zoom-in-95">
            <style>{`@media print { @page { size: ${certificatePageSize}; margin: 12mm; } #printable-certificate-document { transform: none !important; width: 100% !important; max-width: 100% !important; min-height: 0 !important; box-shadow: none !important; } }`}</style>

            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-800">
                  <QrCode className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">Certificate preview</h3>
                  <p className="text-xs text-slate-500">Georeference and RSBSA parcel certificate</p>
                </div>
              </div>
              <button type="button" onClick={() => setCertificateParcel(null)} aria-label="Close certificate preview" className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="no-print grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-3 xl:grid-cols-6">
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Template
                <select value="georeference" disabled className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800 disabled:cursor-default disabled:opacity-100">
                  <option value="georeference">Rice parcel georeference</option>
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Barangay scope
                <select value={certificateBarangayScope} onChange={(e) => setCertificateBarangayScope(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800">
                  <option value="ALL">All barangays</option>
                  {BARANGAYS.map((barangay) => <option key={barangay.name} value={barangay.name}>{barangay.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Season / category
                <select value={certificateSeasonScope} onChange={(e) => setCertificateSeasonScope(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800">
                  <option value="ALL_SEASONS">All records</option>
                  {seasonOptions.map((season) => <option key={season} value={season}>{getShortSeasonName(season)}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Parcel
                <select value={certificateParcel.tagNumber} onChange={(e) => {
                  const found = certificateCandidates.find((parcel) => parcel.tagNumber === e.target.value);
                  if (found) setCertificateParcel(found);
                }} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800">
                  {certificateCandidates.some((parcel) => parcel.tagNumber === certificateParcel.tagNumber) && null}
                  {!certificateCandidates.some((parcel) => parcel.tagNumber === certificateParcel.tagNumber) && <option value={certificateParcel.tagNumber}>{certificateParcel.raiserName} · {certificateParcel.barangay}</option>}
                  {certificateCandidates.map((parcel) => <option key={parcel.tagNumber} value={parcel.tagNumber}>{parcel.raiserName} · {parcel.barangay} · {parcel.tagNumber}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Paper size
                <select value={certificatePaperSize} onChange={(e) => setCertificatePaperSize(e.target.value as typeof certificatePaperSize)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800">
                  <option value="folio">Folio</option><option value="letter">Letter</option><option value="a4">A4</option>
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Orientation
                <select value={certificateOrientation} onChange={(e) => setCertificateOrientation(e.target.value as typeof certificateOrientation)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800">
                  <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
                </select>
              </label>
            </div>

            {/* Certificate document centered on a neutral preview stage */}
            <div className="overflow-auto rounded-2xl border border-slate-200 bg-[#eef2ec] p-3 sm:p-5">
              <div
                id="printable-certificate-document"
                className="mx-auto border border-emerald-900/20 bg-white px-6 py-7 sm:px-10 sm:py-10 shadow-[0_12px_32px_rgba(15,23,42,0.10)] space-y-6 text-slate-900 origin-top transition-transform print:shadow-none print:border-none"
                style={{
                  width: certificatePageWidth,
                  maxWidth: '100%',
                  minHeight: certificateOrientation === 'landscape' ? '816px' : '1056px',
                  transform: `scale(${certificateZoom / 100})`,
                  transformOrigin: 'top center'
                }}
              >
              {/* Official Seal Header */}
              <div className="flex flex-col items-center gap-2 border-b-2 border-emerald-900/20 pb-4"><SharedMarks/>

                <div className="text-center space-y-0.5">
                  <div className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-slate-600">
                    Republic of the Philippines
                  </div>
                  <div className="text-xs sm:text-sm font-black text-emerald-900 uppercase tracking-wide">
                    Department of Agriculture • Region VIII
                  </div>
                  <div className="text-[10.5px] sm:text-xs font-bold text-slate-700 uppercase">
                    Province of Southern Leyte • Municipality of Silago
                  </div>
                  <div className="text-[9.5px] sm:text-[10.5px] font-extrabold text-emerald-800 uppercase tracking-tight">
                    Municipal Agriculture Office (MAO)
                  </div>
                </div>

              </div>

              {/* Certificate Title */}
              <div className="text-center space-y-1">
                <h4 className="text-base sm:text-lg font-serif font-black uppercase text-emerald-950 tracking-wide">
                  Certificate of Rice Parcel Georeferencing
                </h4>
                <p className="text-[11px] text-slate-500 font-medium">
                  Verified against the Registry System for Basic Sectors in Agriculture (RSBSA) &amp; Municipal GIS Boundary Records
                </p>
                <div className="inline-block px-3 py-0.5 mt-1 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 uppercase">
                  Certificate No: SIL-RICE-2026-{certificateParcel.tagNumber.replace(/[^0-9]/g, '').slice(-4) || '0101'}
                </div>
              </div>

              {/* Certified Parcel Facts Table */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white/80 p-4 rounded-xl border border-slate-200">
                <div className="space-y-2">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Registered Farmer / Tiller</span>
                    <span className="font-bold text-slate-900 text-sm">{certificateParcel.raiserName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">RSBSA Reference Number</span>
                    <span className="font-mono font-bold text-emerald-900">{certificateParcel.swineNameOrId}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Contact Number</span>
                    <span className="font-medium text-slate-700">{certificateParcel.contactNumber || 'Not recorded'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Location (Barangay &amp; Purok)</span>
                    <span className="font-bold text-slate-800">
                      Brgy. {certificateParcel.barangay}, {certificateParcel.purok}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">GIS Parcel Tag ID</span>
                    <span className="font-mono font-bold text-blue-900">{certificateParcel.tagNumber}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Surveyed Physical Rice Area</span>
                    <span className="font-bold text-slate-900 text-sm">{Number(certificateParcel.areaHa || certificateParcel.weightKg || 0).toFixed(2)} ha</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Rice Variety &amp; Ecosystem</span>
                    <span className="font-semibold text-slate-800">
                      {getRecordedCropValue(certificateParcel.breed) || 'N/A'} • {getRecordedCropValue(certificateParcel.purpose) || 'N/A'} ({getRecordedCropValue(certificateParcel.seedType) || 'N/A'})
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Georeference Coordinates</span>
                    <span className="font-mono text-slate-700 text-[11px]">
                      {Number.isFinite(certificateParcel.lat) && Number.isFinite(certificateParcel.lng)
                        ? `${certificateParcel.lat.toFixed(6)}° N, ${certificateParcel.lng.toFixed(6)}° E`
                        : 'Not recorded'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Signatories Row */}
              <div className="pt-6 grid grid-cols-2 gap-2 text-center text-[10.5px]">
                <div>
                  <div className="h-9 flex items-end justify-center font-serif font-bold text-slate-800">
                    Engr. Arnaldo M. Valdez
                  </div>
                  <div className="border-t border-slate-400 pt-1 font-extrabold text-slate-900 uppercase">
                    Municipal Agriculturist
                  </div>
                  <div className="text-[9.5px] text-slate-500">OMAS Silago, So. Leyte</div>
                </div>

                <div>
                  <div className="h-9 flex items-end justify-center font-serif font-bold text-slate-800">
                    Hon. Lemuel P. Honor
                  </div>
                  <div className="border-t border-slate-400 pt-1 font-extrabold text-slate-900 uppercase">
                    Municipal Mayor
                  </div>
                  <div className="text-[9.5px] text-slate-500">Municipality of Silago</div>
                </div>
              </div>
            </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">Page 1 of 1</span>
                <button type="button" aria-label="Zoom out" onClick={() => setCertificateZoom((zoom) => Math.max(50, zoom - 10))} className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100">−</button>
                <input aria-label="Preview zoom" type="range" min="50" max="120" step="5" value={certificateZoom} onChange={(e) => setCertificateZoom(Number(e.target.value))} className="w-24 accent-emerald-600" />
                <button type="button" aria-label="Zoom in" onClick={() => setCertificateZoom((zoom) => Math.min(120, zoom + 10))} className="rounded-lg px-2.5 py-1.5 hover:bg-slate-100">+</button>
                <span className="w-10 text-center font-mono text-emerald-800">{certificateZoom}%</span>
                <button type="button" onClick={() => setCertificateZoom(85)} className="rounded-lg bg-slate-100 px-2.5 py-1.5 hover:bg-slate-200">Fit</button>
              </div>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800">
                <Printer className="h-4 w-4" /> Print certificate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Preview Lightbox Modal */}
      <PhotoPreviewModal
        isOpen={photoPreview.isOpen}
        onClose={() => setPhotoPreview((prev) => ({ ...prev, isOpen: false }))}
        photoUrl={photoPreview.photoUrl}
        photoType={photoPreview.photoType}
        parcel={photoPreview.parcel}
      />
    </div>
  );
};
