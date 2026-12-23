import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import { checkAid, checkFarms, findHeader, guessMapping, IMPORT_FIELDS } from '../data/importRecords';
import type { ImportKind, Mapping } from '../data/importRecords';
import { newLocalReference } from '../data/officeRegistry';
import type { FarmParcel } from '../types';
import { saveCsv } from '../utils/download';

const MAX_ROWS = 2000;
export const IMPORT_EVENT = 'rice-import-file';
let waiting: File | null = null;

/** Lets the assistant hand a file to the importer on the records page. */
export function requestImport(file: File) {
  waiting = file;
  window.dispatchEvent(new Event(IMPORT_EVENT));
}
export function takeImport() {
  const file = waiting;
  waiting = null;
  return file;
}

type Sheet = { name: string; rows: unknown[][] };

async function readFile(file: File): Promise<Sheet[]> {
  const type = file.name.split('.').pop()?.toLowerCase();
  if (file.size > 5 * 1024 * 1024) throw new Error('The file is over 5 MB. Split it into smaller files.');
  if (type === 'json') {
    const data = JSON.parse(await file.text());
    const list: unknown = Array.isArray(data) ? data : data?.parcels || data?.records;
    if (!Array.isArray(list) || !list.every((item) => item && typeof item === 'object')) throw new Error('The JSON file has no list of records.');
    const headers = [...new Set(list.flatMap((item) => Object.keys(item)))].filter((key) => list.every((item) => typeof item[key] !== 'object' || item[key] === null));
    return [{ name: file.name, rows: [headers, ...list.map((item) => headers.map((key) => item[key] ?? ''))] }];
  }
  if (!['csv', 'xlsx', 'xls'].includes(type || '')) throw new Error('Choose a CSV, Excel or JSON file.');
  const book = type === 'csv' ? XLSX.read(await file.text(), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return book.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, raw: true, defval: '', blankrows: true }) }))
    .filter((sheet) => sheet.rows.some((row) => row.some((cell) => String(cell).trim())));
}

export function ImportRecords({ kind: initialKind, file: initialFile, accept = '.csv,.xlsx,.xls,.json', onClose }: { kind: ImportKind; file?: File | null; accept?: string; onClose: () => void }) {
  const { parcels, subsidyHistory, addParcel, addSubsidyHistoryEntries, registryPreferences } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState(initialKind);
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [extra, setExtra] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ saved: number; queued: number; failed: { row: number; name: string; note: string }[] } | null>(null);
  const [view, setView] = useState('');
  const fields = IMPORT_FIELDS[kind];
  const headerRow = useMemo(() => sheets[sheet] ? findHeader(sheets[sheet].rows, kind) : 0, [sheets, sheet, kind]);
  const headers = sheets[sheet]?.rows[headerRow] || [];
  const body = useMemo(() => (sheets[sheet]?.rows || []).slice(headerRow + 1).map((cells, index) => ({ cells, row: headerRow + index + 2 }))
    .filter(({ cells }) => cells.some((cell) => String(cell ?? '').trim())), [sheets, sheet, headerRow]);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (initialFile) void open(initialFile); }, [initialFile]);
  useEffect(() => { setMapping(guessMapping(headers, kind)); setExtra([]); }, [sheets, sheet, kind]);

  async function open(file: File) {
    setReading(true);
    setError('');
    try {
      const next = await readFile(file);
      if (!next.length) throw new Error('The file is empty.');
      const best = next.map((item) => Object.keys(guessMapping(item.rows[findHeader(item.rows, kind)] || [], kind)).length);
      setSheets(next);
      setSheet(best.indexOf(Math.max(...best)));
      setFileName(file.name);
      setStep(2);
    } catch (reason) {
      setError(reason instanceof SyntaxError ? 'The JSON file could not be read. Check that it is complete.' : reason instanceof Error ? reason.message : 'The file could not be read.');
    } finally { setReading(false); }
  }

  const checked = useMemo(() => {
    if (step !== 3) return [];
    const rows = body.map((item) => item.cells);
    const list = kind === 'farms'
      ? checkFarms(rows, mapping, { parcels, headers, extra, newId: () => newLocalReference().replace('SLG-REF', registryPreferences.parcelPrefix || 'SLG') })
      : checkAid(rows, mapping, { parcels, history: subsidyHistory, newId: () => crypto.randomUUID() });
    return list.map((item, index) => ({ ...item, row: body[index].row }));
  }, [step]);
  const ready = checked.filter((item) => 'parcel' in item && item.parcel || 'entry' in item && item.entry);
  const statuses = [...new Set(checked.map((item) => item.status))];
  const named = mapping.familyName !== undefined && mapping.givenName !== undefined || mapping.fullName !== undefined || kind === 'aid' && mapping.rsbsa !== undefined;
  const missing = [...fields.filter((field) => field.required && mapping[field.key] === undefined).map((field) => field.label), ...(named ? [] : [kind === 'aid' ? 'RSBSA number or farmer name' : 'Farmer name'])];
  const unused = headers.map((header, index) => ({ header: String(header).trim(), index })).filter(({ header, index }) => header && !Object.values(mapping).includes(index));

  const save = async () => {
    if (!navigator.onLine) return setError('Connect to the internet before saving, so every record is checked against the registry.');
    setError('');
    setStep(4);
    const failed: { row: number; name: string; note: string }[] = [];
    let saved = 0;
    if (kind === 'aid') {
      setProgress({ done: 0, total: ready.length });
      try {
        await addSubsidyHistoryEntries(ready.flatMap((item) => 'entry' in item && item.entry ? [item.entry] : []));
        saved = ready.length;
      } catch (reason) { failed.push(...ready.map((item) => ({ row: item.row, name: item.name, note: reason instanceof Error ? reason.message : 'Not saved' }))); }
    } else {
      const items = ready.flatMap((item) => 'parcel' in item && item.parcel ? [{ row: item.row, name: item.name, parcel: item.parcel as FarmParcel }] : []);
      for (let start = 0; start < items.length; start += 20) {
        const batch = items.slice(start, start + 20);
        setProgress({ done: start, total: items.length });
        try {
          await addParcel(batch[0].parcel, batch.slice(1).map((item) => item.parcel));
          saved += batch.length;
        } catch {
          // The database rejects a whole batch, so save these one at a time to find the rows with a problem.
          for (const item of batch) {
            try { await addParcel(item.parcel); saved++; }
            catch (reason) { failed.push({ row: item.row, name: item.name, note: (reason as { message?: string })?.message || 'Not saved' }); }
          }
        }
      }
    }
    setProgress(null);
    setResult({ saved, queued: 0, failed });
  };

  const template = (type: 'xlsx' | 'csv') => {
    const labels = fields.map((field) => field.label);
    if (type === 'csv') return saveCsv(`silago-${kind}-template`, [labels]);
    const book = XLSX.utils.book_new();
    const page = XLSX.utils.aoa_to_sheet([labels]);
    page['!cols'] = labels.map((label) => ({ wch: Math.max(14, label.length + 2) }));
    XLSX.utils.book_append_sheet(book, page, 'Records');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['How to fill this in'], ['Write one farm or one release per row on the Records sheet.'], ['Dates: 2026-07-01 or 07/01/2026 (month first).'], ['RSBSA number: 15 digits, such as 08-64-16-001-000123. Leave it blank if there is none.'],
      ['Leave unknown details blank. The system will not guess them.'], ['Required columns:', fields.filter((field) => field.required).map((field) => field.label).join(', ')]]), 'Guide');
    XLSX.writeFile(book, `silago-${kind}-template.xlsx`);
  };
  const busy = Boolean(progress);
  const problems = [...checked.filter((item) => item.status === 'Error' || item.status === 'Duplicate').map((item) => ({ row: item.row, name: item.name, note: item.notes.join('. ') })), ...(result?.failed || [])];

  return <dialog ref={dialog} aria-labelledby="import-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    className="m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-2xl p-0 text-gov-ink shadow-2xl backdrop:bg-slate-950/60">
    <div className="flex max-h-[92dvh] flex-col">
      <header className="flex items-start justify-between gap-4 bg-gradient-to-br from-[#173f30] to-[#286044] px-6 py-4 text-white">
        <div><h2 id="import-title" className="text-lg font-bold">Import records</h2><p className="text-sm text-emerald-50">CSV, Excel or JSON. Every row is checked before anything is saved.</p></div>
        <button type="button" aria-label="Close import" disabled={busy} onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/15 disabled:opacity-40"><X className="h-5 w-5" /></button>
      </header>
      <ol className="flex flex-wrap gap-x-6 gap-y-1 border-b border-gov-line px-6 py-3 text-sm">{['Upload file', 'Match columns', 'Check records', 'Save'].map((label, index) =>
        <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={step === index + 1 ? 'font-bold text-emerald-800' : 'text-slate-600'}>{index + 1}. {label}</li>)}</ol>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6 text-sm">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}

        {step === 1 && <>
          <fieldset className="flex flex-wrap gap-2"><legend className="mb-2 font-semibold">What are you importing?</legend>
            {([['farms', 'Farmers and farms'], ['aid', 'Past seed and fertilizer releases']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`gov-btn ${kind === value ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{label}</button>)}</fieldset>
          <label onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) void open(file); }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-12 text-center focus-within:ring-2 focus-within:ring-emerald-600 ${dragging ? 'border-emerald-700 bg-emerald-100' : 'border-emerald-400 bg-emerald-50'}`}>
            <FileUp className="h-8 w-8 text-emerald-700" /><strong className="text-base">{reading ? 'Reading the file…' : 'Drop a file here or choose one'}</strong><span>.csv, .xlsx, .xls or .json, up to {MAX_ROWS.toLocaleString()} rows</span>
            <input type="file" aria-label="Choose a file to import" accept={accept} className="sr-only" disabled={reading} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void open(file); }} /></label>
          <div className="flex flex-wrap items-center gap-3"><span>Need a blank file to fill in?</span><button type="button" className="gov-btn gov-btn-secondary" onClick={() => template('xlsx')}>Excel template</button><button type="button" className="gov-btn gov-btn-secondary" onClick={() => template('csv')}>CSV template</button></div>
        </>}

        {step === 2 && <>
          <p><strong>{fileName}</strong>, {body.length} {body.length === 1 ? 'row' : 'rows'}. Check that each detail points to the right column.</p>
          {sheets.length > 1 && <label className="block font-semibold">Sheet<select value={sheet} onChange={(event) => setSheet(Number(event.target.value))} className="gov-input mt-1 max-w-xs">{sheets.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}</select></label>}
          {body.length > MAX_ROWS && <p role="alert" className="text-red-800">Only {MAX_ROWS.toLocaleString()} rows can be imported at a time. Split the file.</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map((field) => <label key={field.key} className="font-semibold">{field.label}{field.required && ' (required)'}
            <select value={mapping[field.key] ?? ''} onChange={(event) => { const next = { ...mapping }; if (event.target.value === '') delete next[field.key]; else next[field.key] = Number(event.target.value); setMapping(next); }} className="gov-input mt-1">
              <option value="">Not in this file</option>{headers.map((header, index) => String(header).trim() && <option key={index} value={index}>{String(header)}{body[0] && String(body[0].cells[index] ?? '').trim() ? ` (${String(body[0].cells[index]).slice(0, 24)})` : ''}</option>)}</select></label>)}</div>
          {unused.length > 0 && <fieldset><legend className="font-semibold">{kind === 'farms' ? 'Other columns. Tick the ones to keep as extra details on the farm record.' : 'Columns that will not be imported'}</legend>
            {kind === 'farms' ? <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{unused.map(({ header, index }) => <label key={index} className="flex items-center gap-2"><input type="checkbox" checked={extra.includes(index)} onChange={(event) => setExtra(event.target.checked ? [...extra, index] : extra.filter((item) => item !== index))} />{header}</label>)}</div> : <p>{unused.map(({ header }) => header).join(', ')}</p>}</fieldset>}
          {missing.length > 0 && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">Choose a column for: {missing.join(', ')}.</p>}
        </>}

        {step === 3 && <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter checked rows">{['', ...statuses].map((status) => <button key={status} type="button" aria-pressed={view === status} onClick={() => setView(status)} className={`gov-btn ${view === status ? 'gov-btn-primary' : 'gov-btn-secondary'}`}>{status || 'All'} {status ? checked.filter((item) => item.status === status).length : checked.length}</button>)}</div>
          <p>{ready.length} of {checked.length} rows will be saved. Rows marked Error or Duplicate are left out.</p>
          <div className="overflow-x-auto rounded-xl border border-gov-line"><table className="w-full text-left"><thead><tr>{['Row', 'Farmer', 'Result'].map((label) => <th key={label} scope="col" className="bg-slate-50 p-3">{label}</th>)}</tr></thead>
            <tbody>{checked.filter((item) => !view || item.status === view).slice(0, 200).map((item) => <tr key={item.row} className="border-t border-gov-line align-top"><td className="p-3 tabular-nums">{item.row}</td><td className="p-3"><strong>{item.name}</strong>{item.notes.length > 0 && <span className="block">{item.notes.join('. ')}</span>}</td>
              <td className={`p-3 font-semibold ${item.status === 'Error' ? 'text-red-800' : item.status === 'Duplicate' ? 'text-amber-900' : 'text-emerald-800'}`}>{item.status}</td></tr>)}</tbody></table></div>
          {checked.length > 200 && <p>Showing up to 200 rows. All rows are checked.</p>}
        </>}

        {step === 4 && (progress ? <div role="status" className="space-y-2 py-8"><p className="font-semibold">Saving {progress.done} of {progress.total}. Keep this window open.</p><progress className="w-full accent-emerald-700" max={progress.total} value={progress.done} /></div> :
          result && <div className="space-y-3"><p className="text-lg font-bold">{result.saved} {result.saved === 1 ? 'record' : 'records'} saved</p>
            {result.failed.length > 0 && <><p role="alert" className="text-red-800">{result.failed.length} could not be saved:</p><ul className="list-disc pl-5">{result.failed.slice(0, 50).map((item) => <li key={item.row}>Row {item.row}, {item.name}: {item.note}</li>)}</ul></>}
            {kind === 'farms' && result.saved > 0 && <p>New farms start as Pending Verification. Map the ones without GPS from their farm record.</p>}</div>)}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gov-line px-6 py-4">
        <div>{problems.length > 0 && step > 2 && !busy && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => saveCsv('silago-import-problems', [['Row', 'Farmer', 'Problem'], ...problems.map((item) => [item.row, item.name, item.note])])}>Download problem rows</button>}</div>
        <div className="flex gap-2">
          {(step === 2 || step === 3) && <button type="button" className="gov-btn gov-btn-secondary" onClick={() => setStep(step - 1)}>Back</button>}
          {step === 2 && <button type="button" className="gov-btn gov-btn-primary" disabled={missing.length > 0 || !body.length || body.length > MAX_ROWS} onClick={() => { setView(''); setStep(3); }}>Check records</button>}
          {step === 3 && <button type="button" className="gov-btn gov-btn-primary" disabled={!ready.length} onClick={() => void save()}>Save {ready.length} {ready.length === 1 ? 'record' : 'records'}</button>}
          {(step === 1 || step === 4) && <button type="button" className={`gov-btn ${step === 4 ? 'gov-btn-primary' : 'gov-btn-secondary'}`} disabled={busy} onClick={onClose}>{step === 4 ? 'Done' : 'Cancel'}</button>}
        </div>
      </footer>
    </div>
  </dialog>;
}
