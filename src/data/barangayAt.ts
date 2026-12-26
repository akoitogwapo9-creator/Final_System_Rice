import { normalizeBarangayName, SILAGO_OFFICIAL_GEOJSON } from './silagoGeoJson';
import { insideGeometry } from './farmShape';
import { OFFICIAL_15_BARANGAYS } from './officialBarangayNames';

/** The official name of the barangay at a map point, or null outside Silago. The map file writes "Pob. District I". */
export const barangayAt = (lat: number, lng: number): string | null => {
  const name = SILAGO_OFFICIAL_GEOJSON.features.find((feature) => feature.geometry && insideGeometry(feature.geometry, [lat, lng]))?.properties.name;
  return name ? OFFICIAL_15_BARANGAYS.find((official) => normalizeBarangayName(official) === normalizeBarangayName(name)) || name : null;
};
