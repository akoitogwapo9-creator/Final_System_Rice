export type IncidentKind = 'Flood' | 'Pest' | 'Disease';
export type IncidentStatus = 'Reported' | 'Inspected' | 'Confirmed' | 'Ruled out' | 'Resolved';
export interface Incident {
  id: string; created_at: string; created_name: string; kind: IncidentKind; problem: string; parcel_id: string; farmer_name: string; barangay: string;
  incident_date: string; affected_ha: number; water_level_cm: number | null; crop_stage: string; damage_percent: number | null;
  details: string; recommendation: string; photo_path: string | null; status: IncidentStatus; reviewed_by: string | null; reviewed_at: string | null;
}
export type IncidentDraft = Pick<Incident, 'id' | 'kind' | 'problem' | 'parcel_id' | 'incident_date' | 'affected_ha' | 'water_level_cm' | 'crop_stage' | 'damage_percent' | 'details' | 'recommendation' | 'photo_path'>;

export type AppealStatus = 'Open' | 'Under review' | 'Accepted' | 'Not accepted';
export const APPEAL_TOPICS = ['Not on the list', 'Wrong amount', 'Did not receive', 'Wrong farm record', 'Other'] as const;
export interface Appeal {
  id: string; created_at: string; created_name: string; kind: 'Complaint' | 'Appeal'; topic: typeof APPEAL_TOPICS[number]; parcel_id: string; farmer_name: string; barangay: string;
  program_title: string; details: string; status: AppealStatus; decision: string; decided_by: string | null; decided_at: string | null;
}
export type AppealDraft = Pick<Appeal, 'id' | 'kind' | 'topic' | 'parcel_id' | 'program_title' | 'details'>;

export const INCIDENT_COLORS: Record<IncidentKind, string> = { Flood: '#1d4ed8', Pest: '#b45309', Disease: '#b91c1c' };
const DISEASES = ['tungro', 'blast', 'sheath-blight', 'bacterial-blight'];
/** Which list a problem from the crop guide belongs to. Lack of nutrients is neither a pest nor a disease. */
export const problemKind = (id: string): IncidentKind | null => id === 'nutrient' ? null : DISEASES.includes(id) ? 'Disease' : 'Pest';

/** The next steps a person may choose. The database applies the same rules. */
export function nextStatuses(status: IncidentStatus, isAdmin: boolean): IncidentStatus[] {
  const steps: Record<IncidentStatus, IncidentStatus[]> = { Reported: ['Inspected', 'Confirmed', 'Ruled out'], Inspected: ['Confirmed', 'Ruled out'], Confirmed: ['Resolved'], 'Ruled out': [], Resolved: [] };
  return steps[status].filter((next) => isAdmin || next === 'Inspected');
}

/** Still needs attention. */
export const isActive = (incident: Pick<Incident, 'status'>) => !['Ruled out', 'Resolved'].includes(incident.status);

/** What is wrong with a draft, or an empty text when it can be saved. */
export function draftProblem(draft: IncidentDraft, farmArea: number, today: string) {
  if (!draft.parcel_id) return 'Choose the affected farm.';
  if (!draft.problem.trim()) return 'Say what the problem is.';
  if (!draft.incident_date || draft.incident_date > today) return 'The date cannot be in the future.';
  if (!(draft.affected_ha > 0)) return 'Enter the affected area.';
  if (farmArea > 0 && draft.affected_ha > farmArea) return `The affected area is larger than the farm, which is ${farmArea} ha.`;
  if (draft.damage_percent !== null && !(draft.damage_percent >= 0 && draft.damage_percent <= 100)) return 'Damage must be from 0 to 100 percent.';
  if (draft.water_level_cm !== null && !(draft.water_level_cm >= 0 && draft.water_level_cm <= 2000)) return 'Check the water level.';
  return '';
}

/** Counts per barangay. Only confirmed or resolved reports count as confirmed, so a report alone is never shown as fact. */
export function incidentSummary(incidents: Incident[]) {
  const rows = new Map<string, { barangay: string; Flood: number; Pest: number; Disease: number; waiting: number; confirmedHa: number }>();
  for (const incident of incidents) {
    if (incident.status === 'Ruled out') continue;
    const row = rows.get(incident.barangay) || { barangay: incident.barangay, Flood: 0, Pest: 0, Disease: 0, waiting: 0, confirmedHa: 0 };
    if (incident.status === 'Confirmed' || incident.status === 'Resolved') { row[incident.kind]++; row.confirmedHa += Number(incident.affected_ha) || 0; } else row.waiting++;
    rows.set(incident.barangay, row);
  }
  return [...rows.values()].map((row) => ({ ...row, confirmedHa: Math.round(row.confirmedHa * 100) / 100 })).sort((a, b) => a.barangay.localeCompare(b.barangay));
}
