export type ReportKind = 'Farm inspection' | 'Pest or disease' | 'Flood' | 'Post-harvest' | 'Complaint' | 'Request' | 'Feedback';
export type ReportStatus = 'New' | 'Being checked' | 'Confirmed' | 'Not confirmed' | 'Settled';
export interface FieldReport {
  id: string; kind: ReportKind; parcel_id: string | null; farmer_name: string; barangay: string; topic: string; happened_on: string; severity: 'Low' | 'Medium' | 'High';
  area_ha: number | null; stage: string; amount: number | null; water_depth_cm?: number | null; notes: string; has_photo: boolean; status: ReportStatus; assigned_to: string; source: 'Office' | 'Farmer'; created_name: string; created_at: string;
}
export interface ReportStep { id: number; status: ReportStatus; note: string; by_name: string; at: string }

export const STAGES = ['Not planted', 'Newly planted', 'Growing leaves', 'Flowering', 'Ripening', 'Harvested'];
/** What the form asks for each kind. An empty label hides the question. */
export const KINDS: Record<ReportKind, { plural: string; topics: string[]; area: string; amount: string; stage: boolean; note: string }> = {
  'Farm inspection': { plural: 'Inspections', topics: ['Registration check', 'Boundary check', 'Crop condition', 'Fertilizer applied', 'Other'], area: 'Area checked (ha)', amount: 'Fertilizer applied (kg)', stage: true, note: 'What did you see in the field?' },
  'Pest or disease': { plural: 'Pests and diseases', topics: ['Rice blast', 'Bacterial leaf blight', 'Brown planthopper', 'Stem borer', 'Golden apple snail (kuhol)', 'Rats', 'Other or not sure'], area: 'Area affected (ha)', amount: '', stage: true, note: 'Signs seen on the leaves, stems or grains' },
  Flood: { plural: 'Floods', topics: ['River or canal overflow', 'Heavy rain, water does not drain', 'Sea water', 'Other'], area: 'Area flooded (ha)', amount: 'Estimated damage (pesos)', stage: true, note: 'How long has the water stayed, and what was damaged?' },
  'Post-harvest': { plural: 'After harvest', topics: ['Drying', 'Storage', 'Threshing or milling', 'Hauling', 'Other'], area: '', amount: 'Palay lost (kg)', stage: false, note: 'How was the palay dried or stored, and why was some lost?' },
  Complaint: { plural: 'Complaints', topics: ['Wrong registration details', 'Wrong farm boundary or area', 'Did not receive assistance', 'Wrong quantity received', 'Not on the eligible list', 'Other'], area: '', amount: '', stage: false, note: 'What happened, and what should be corrected?' },
  Request: { plural: 'Requests', topics: ['Rice seed', 'Fertilizer', 'Pesticide', 'Farm visit', 'Farm advice', 'Other'], area: '', amount: '', stage: false, note: 'What does the farmer need, and why?' },
  Feedback: { plural: 'Feedback', topics: ['Assistance', 'Office service', 'This website', 'Other'], area: '', amount: '', stage: false, note: 'What did the farmer say?' }
};
/** Pest or disease by topic. "Other or not sure" may be either, so it stays in both. */
const DISEASES = ['Rice blast', 'Bacterial leaf blight'], PESTS = ['Brown planthopper', 'Stem borer', 'Golden apple snail (kuhol)', 'Rats'];
export const isPest = (report: FieldReport) => report.kind === 'Pest or disease' && !DISEASES.includes(report.topic);
export const isDisease = (report: FieldReport) => report.kind === 'Pest or disease' && !PESTS.includes(report.topic);
/** Reports that the farmer reads on the farmer page, with every answer. */
export const farmerSees = (report: { kind: string; source: string }) => report.source === 'Farmer' || ['Complaint', 'Request', 'Feedback'].includes(report.kind);
const RESULTS: Partial<Record<ReportKind, Partial<Record<ReportStatus, string>>>> = {
  Request: { Settled: 'Done', 'Not confirmed': 'Not approved' }, Feedback: { Settled: 'Read by the office', 'Not confirmed': 'Closed' }
};
/** The result in words that fit the kind. */
export const statusName = (kind: string, status: string) => RESULTS[kind as ReportKind]?.[status as ReportStatus] || status;
export const KIND_NAMES = Object.keys(KINDS) as ReportKind[];
export const isOpen = (report: { status: ReportStatus }) => report.status === 'New' || report.status === 'Being checked';

export interface ReportFilter { kind: ReportKind | ''; status: 'open' | 'done' | ''; barangay: string; from: string; to: string; query: string; farmers?: boolean }
export function filterReports(rows: FieldReport[], filter: ReportFilter) {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => (!filter.farmers || row.source === 'Farmer') && (!filter.kind || row.kind === filter.kind) && (!filter.status || isOpen(row) === (filter.status === 'open')) && (!filter.barangay || row.barangay === filter.barangay) &&
    (!filter.from || row.happened_on >= filter.from) && (!filter.to || row.happened_on <= filter.to) &&
    words.every((word) => `${row.farmer_name} ${row.barangay} ${row.topic} ${row.notes} ${row.assigned_to}`.toLowerCase().includes(word)));
}
export const REPORT_HEADS = ['Date', 'Kind', 'Farmer', 'Barangay', 'What', 'How serious', 'Area (ha)', 'Water depth (cm)', 'Amount', 'Crop stage', 'Notes', 'Result', 'Assigned to', 'Reported by'];
export const reportCells = (row: FieldReport) => [row.happened_on, row.kind, row.farmer_name || 'Whole barangay', row.barangay, row.topic, row.severity, row.area_ha ?? '', row.water_depth_cm ?? '', row.amount === null ? '' : `${row.amount} ${KINDS[row.kind].amount.match(/\((.+)\)/)?.[1] || ''}`.trim(), row.stage, row.notes, row.status, row.assigned_to, row.source === 'Farmer' ? `${row.created_name} (farmer)` : row.created_name];
/** Totals for the printed report. Rejected reports never count as damage. */
export function reportTotals(rows: FieldReport[]) {
  const places = new Map<string, { reports: number; confirmed: number; area: number }>();
  for (const row of rows) {
    const place = places.get(row.barangay) || { reports: 0, confirmed: 0, area: 0 };
    place.reports++; if (row.status === 'Confirmed' || row.status === 'Settled') { place.confirmed++; place.area += Number(row.area_ha) || 0; }
    places.set(row.barangay, place);
  }
  return [...places].sort(([a], [b]) => a.localeCompare(b)).map(([name, place]) => [name, place.reports, place.confirmed, Math.round(place.area * 100) / 100]);
}
