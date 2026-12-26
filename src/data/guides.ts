export const GUIDE_TOPICS = ['Growing rice', 'Fertilizer', 'Pests and diseases', 'Harvest', 'After harvest', 'Storm', 'Flood', 'Announcement'];
export const NOTICE_KINDS = ['Announcement', 'Weather', 'Harvest', 'Flood', 'Pest', 'Assistance'];
export interface Guide { id: string; topic: string; title: string; body: string; source: string; published?: boolean; updated_at: string; updated_by?: string }
