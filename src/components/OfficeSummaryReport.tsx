import { ReportPreview, type ReportPrinter } from './ReportPreview';
import { StandardReportHeader } from './StandardReportHeader';
import type { Paper } from '../utils/reportPages';
import { useState, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import { OFFICIAL_15_BARANGAYS, getDisplayBarangay } from '../data/barangays';
import { farmerKey } from '../data/officeRegistry';
import { documentRows, loadDistribution } from '../utils/officeDistribution';
import type { OfficeDocument } from '../utils/officeDistribution';

export function OfficeSummaryReport({paper}:{paper:Paper}) {
  const [initialExport,setInitialExport]=useState<'xlsx'|'docx'|null>(null);
  const [summary,setSummary]=useState<OfficeDocument|null>(null);
  const { currentUser, parcels } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (currentUser?.role !== 'Central Admin') return null;

  async function exportReport(format: 'print' | 'docx' | 'xlsx' | 'csv' | 'data') {
    setBusy(true);
    setError('');
    try {
      const log = await loadDistribution(true);
      const active = parcels.filter(parcel => !parcel.isArchived && !parcel.isPendingSync);
      function summarize(label: string, records: typeof active) {
        let total = 0;
        let irrigated = 0;
        let rainfed = 0;
        for (const parcel of records) {
          const area = Number(parcel.areaHa ?? parcel.weightKg) || 0;
          const ecosystem = (parcel.ecosystem || parcel.purpose || '').trim().toLowerCase();
          total += area;
          if (/^irrigated\b/.test(ecosystem)) irrigated += area;
          if (/^rainfed\b/.test(ecosystem)) rainfed += area;
        }
        return [label, new Set(records.map(farmerKey)).size, records.length,
          ...[irrigated, rainfed, total - irrigated - rainfed, total].map(value => Number(value.toFixed(3)))];
      }
      const barangays = OFFICIAL_15_BARANGAYS.map(name => summarize(name,
        active.filter(parcel => getDisplayBarangay(parcel.barangay) === name)));
      const unresolved = active.filter(parcel => !OFFICIAL_15_BARANGAYS.some(name => name === getDisplayBarangay(parcel.barangay)));
      if (unresolved.length) barangays.push(summarize('Location pending review', unresolved));
      const report: OfficeDocument = {
        title: 'Municipal Rice Registry and Input Distribution Summary',
        sections: [
          { title: `Registered rice area · ${new Date().toLocaleDateString('en-PH')}`, rows: [
            ['Barangay', 'Farmers', 'Parcels', 'Irrigated (ha)', 'Rainfed (ha)', 'Other (ha)', 'Total (ha)'],
            ...barangays, summarize('Municipal total', active)
          ] },
          { title: 'Seed and fertilizer releases', rows: [
            ['Date', 'Barangay', 'Farmer', 'Farm', 'Parcel ID', 'Season', 'Category', 'Item / Variety', 'Quantity', 'Unit', 'Acknowledgment', 'Recorded by'],
            ...log.map(item => [new Date(item.recorded_at).toLocaleDateString('en-PH'), item.barangay || '',
              item.farmer_name || '', item.farm_label || '', item.parcel_id || '', item.season, item.category,
              item.item, item.quantity, item.unit, item.acknowledgment || '', item.recorded_by])
          ] }
        ],
        signatories: [`Prepared by · ${currentUser.name}`, 'Reviewed by', 'Approved by · Municipal Agriculturist']
      };
      if (format === 'print' || format==='docx' || format==='xlsx') {
        setInitialExport(format==='print'?null:format);
        setSummary(report);
        return;
      }
      const rows = documentRows(report);
      const sanitized = format === 'csv' ? rows.map(row => row.map(cell =>
        typeof cell === 'string' && /^[\s]*[=+@-]/.test(cell) ? "'" + cell : cell)) : rows;
      const sheet = XLSX.utils.aoa_to_sheet(sanitized);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, 'Municipal summary');
      XLSX.writeFile(workbook, `Silago-MAO-Rice-Summary.${format==='data'?'xlsx':'csv'}`, { bookType: format==='data'?'xlsx':'csv' });
    } catch (error) {
      setError(error?.message || 'Unable to load or export the municipal summary.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">Municipal registry and distribution summary</h2>
        <p className="text-sm text-slate-600">Registered rice area and input releases across Silago’s 15 barangays.</p></div>
      <div className="flex flex-wrap gap-2">
        {([['print', 'Print / Save PDF'], ['docx', 'Word'], ['xlsx', 'Excel'], ['data','Data only (.xlsx)'], ['csv', 'CSV']] as const).map(([format, label]) =>
          <button key={format} type="button" disabled={busy} onClick={() => void exportReport(format)}
            className="rounded-lg border border-emerald-800 px-3 py-2 text-sm font-semibold text-emerald-900 disabled:opacity-50">{label}</button>
        )}
      </div>
    </div>
    {busy && <p role="status" className="mt-2 text-sm">Preparing report…</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    {summary && <SummaryPreview initial={initialExport} report={summary} paper={paper} close={()=>setSummary(null)}/>}
  </section>;
}

function SummaryPreview({initial,report,paper,close}:{initial:'xlsx'|'docx'|null;report:OfficeDocument;paper:Paper;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const source=useRef<HTMLDivElement>(null);
  const printer=useRef<ReportPrinter|null>(null);
  const [count,setCount]=useState(0);
  const [message,status]=useState('');
  const pending=useRef(initial);
  async function download(format:'docx'|'xlsx'){
    status('Preparing '+format.toUpperCase()+'...');
    try {await printer.current?.exportFile(report.title,format);status('')}
    catch(error){status(error instanceof Error?error.message:'Export failed.')}
  }
  useEffect(()=>{
    if(count && pending.current){void download(pending.current);pending.current=null}
  },[count]);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} aria-label="Municipal summary print preview" onCancel={close}
    onKeyDown={event=>{
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='p') {
        event.preventDefault();
        event.stopPropagation();
        printer.current?.print(report.title);
      }
    }}
    className="m-auto bg-white rounded-xl w-[96vw] max-h-[94vh] backdrop:bg-black/50">
    <div className="sticky top-0 z-10 flex flex-wrap justify-between gap-2 items-center bg-white p-4">
      <strong>Municipal summary &middot; {count} pages</strong>
      <span>{paper.width} &times; {paper.height} &middot; {paper.padding} margins</span>
      <div className="flex gap-4">
        <span role="status">{message}</span>
        <button type="button" onClick={close}>Close</button>
        <button type="button" onClick={()=>void download('docx')}>Word</button>
        <button type="button" onClick={()=>void download('xlsx')}>Excel</button>
        <button type="button" className="bg-emerald-800 rounded-lg px-4 py-2 text-white"
          onClick={()=>printer.current?.print(report.title)}>Print / Save PDF</button>
      </div>
    </div>
    <div className="bg-slate-100 p-4 overflow-auto">
      <div hidden ref={source} id="summary-source">
        <div className="word-paper-sheet"><div className="report-body"><div>
          <StandardReportHeader/>
          <h1 className="font-bold text-center text-lg">{report.title}</h1>
          {report.sections.map(section=><div key={section.title}>
            <h2 className="text-sm font-bold py-2">{section.title}</h2>
            <table>
              <thead><tr>{section.rows[0].map((cell,i)=><th key={i}>{cell}</th>)}</tr></thead>
              <tbody>{section.rows.slice(1).map((row,i)=><tr key={i}>
                {row.map((cell,j)=><td key={j}>{cell}</td>)}
              </tr>)}</tbody>
            </table>
          </div>)}
          <div className="break-inside-avoid flex gap-6 text-xs">
            {report.signatories.map((name,i)=><div className="grow pt-10" key={i}><p className="border-t border-black">{name}</p></div>)}
          </div>
        </div></div></div>
      </div>
      <ReportPreview source={source} printer={printer} paper={paper} single={false}
        index={1} zoom={1} editing={false} onCount={setCount}/>
    </div>
  </dialog>;
}
