import type { FarmParcel } from '../types';
import { calculateCropGrowthStage } from './riceVarieties.ts';
import { farmerKey } from './officeRegistry.ts';
import { isDisease, isPest } from './fieldReports.ts';
import type { FieldReport } from './fieldReports.ts';
import { harvestAdvice } from './harvestAdvice.ts';
import type { Day } from './outlook.ts';

export const MAP_LAYERS = { '': 'Farm locations', verified: 'Checked by the MAO', planting: 'Crop stage', harvest: 'Harvest schedule', seed: 'Received seed', fertilizer: 'Received fertilizer', weather: 'Rain near harvest', pest: 'Pest reports', disease: 'Crop disease reports', flood: 'Flood reports' } as const;
export type MapLayer = keyof typeof MAP_LAYERS;
export interface LayerData { releases: { entry_type: string; parcel_id: string | null; category: string }[]; reports: FieldReport[]; days: Day[] }
export const LAYER_NOTE: Partial<Record<MapLayer, string>> = {
  flood: 'Farms with a real flood report. This is not a hazard map or a flood forecast.', pest: 'Real reports only. Reports marked "Other or not sure" are on both the pest and the disease map.', disease: 'Real reports only. Reports marked "Other or not sure" are on both the pest and the disease map.',
  weather: 'Open-Meteo forecast for the next 7 days, together with the estimated harvest.', seed: 'Signed releases in this system.', fertilizer: 'Signed releases in this system.'
};
const GREEN = '#15803d', BLUE = '#2563eb', GOLD = '#d97706', RED = '#dc2626', GREY = '#64748b', PURPLE = '#7c3aed';

/** The answer of one layer for every farm. Missing information is always its own group, never a good result. */
export function layerValues(layer: MapLayer, parcels: FarmParcel[], data: LayerData, now = new Date()) {
  const keys = new Map(parcels.map((parcel) => [parcel.tagNumber, farmerKey(parcel)]));
  const given = new Set(data.releases.filter((entry) => entry.entry_type === 'Release' && entry.category === (layer === 'seed' ? 'Seed' : 'Fertilizer')).map((entry) => keys.get(entry.parcel_id || '')));
  const wanted = (report: FieldReport) => layer === 'flood' ? report.kind === 'Flood' : layer === 'disease' ? isDisease(report) : isPest(report), reports = new Map<string, FieldReport[]>();
  for (const report of data.reports) if (wanted(report) && report.parcel_id) reports.set(report.parcel_id, [...(reports.get(report.parcel_id) || []), report]);
  const today = new Date(now.getTime() + 28800000).toISOString().slice(0, 10);
  return new Map(parcels.map((parcel): [string, { label: string; color: string }] => {
    const value = (): [string, string] => {
      if (layer === 'verified') return parcel.parcelVerificationStatus === 'Verified by MAO' ? ['Farm verified', GREEN] : ['Waiting for the MAO', GOLD];
      if (layer === 'seed' || layer === 'fertilizer') return given.has(farmerKey(parcel)) ? ['Received', GREEN] : ['Not yet received', GOLD];
      if (layer === 'pest' || layer === 'disease' || layer === 'flood') {
        const own = reports.get(parcel.tagNumber) || [];
        if (own.some((report) => report.status === 'Confirmed')) return ['Confirmed', RED];
        if (own.some((report) => report.status === 'New' || report.status === 'Being checked')) return ['Reported, not yet checked', GOLD];
        return own.some((report) => report.status === 'Settled') ? ['Settled', BLUE] : ['No report', GREY];
      }
      const growth = calculateCropGrowthStage(parcel.plantingDate, parcel.variety || parcel.breed, now);
      if (growth.stage === 'N/A') return ['No planting date', GREY];
      const done = (parcel.seasonalRecords || []).some((record) => record.plantingDate === parcel.plantingDate && (record.actualHarvestDate || !['Standing Crop', 'Not recorded'].includes(String(record.productionStatus))));
      if (done) return ['Harvested or finished', BLUE];
      if (layer === 'planting') return growth.stage === 'Scheduled' ? ['Planting is scheduled', PURPLE] : growth.stage === 'Ripening / Maturity Stage' ? ['Ripening', GOLD] : growth.stage === 'Reproductive Stage' ? ['Flowering', RED] : ['Growing', GREEN];
      const left = Math.round((Date.parse(growth.estimatedHarvestDate) - Date.parse(today)) / 86400000);
      if (layer === 'harvest') return left < 0 ? ['Past the estimated day', RED] : left <= 14 ? ['Within 14 days', GOLD] : left <= 45 ? ['Within 45 days', GREEN] : ['Later', BLUE];
      if (!data.days.length) return ['No forecast', GREY];
      if (left > 21) return ['More than 3 weeks to harvest', BLUE];
      const level = harvestAdvice(left, data.days).level;
      return level === 'High' ? ['High, ripe with rain coming', RED] : level === 'Watch' ? ['Watch, not ripe yet', GOLD] : ['No heavy rain forecast', GREEN];
    };
    const [label, color] = value(); return [parcel.tagNumber, { label, color }];
  }));
}

/** Farm shapes for QGIS or ArcGIS. Contact numbers, birthdays and addresses are left out. */
export function farmsGeoJson(parcels: FarmParcel[]) {
  return { type: 'FeatureCollection', features: parcels.flatMap((parcel) => {
    const ring = (parcel.boundaryCoords || []).map(([lat, lng]) => [lng, lat]);
    if (ring.length >= 3) { const [first, last] = [ring[0], ring[ring.length - 1]]; if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first]); }
    const point = Number.isFinite(parcel.lat) && Number.isFinite(parcel.lng) && parcel.lat && parcel.lng;
    const geometry = ring.length >= 4 ? { type: 'Polygon', coordinates: [ring] } : point ? { type: 'Point', coordinates: [parcel.lng, parcel.lat] } : null;
    return geometry ? [{ type: 'Feature', geometry, properties: { farm: parcel.tagNumber, farmer: parcel.raiserName, barangay: parcel.barangay, area_ha: Number(parcel.areaHa || parcel.weightKg || 0), variety: parcel.variety || parcel.breed || '', planted: parcel.plantingDate || '', status: parcel.parcelVerificationStatus || '' } }] : [];
  }) };
}
