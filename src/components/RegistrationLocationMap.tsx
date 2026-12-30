import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getBarangayLabel, getDisplayBarangay, TOTAL_SILAGO_STATS } from '../data/barangays';
import { addCorner, boxAt, insideGeometry, linesCross, moveTo, shapeCenter, shapeHectares, sizeTo, validHectares } from '../data/farmShape';
import { applyBarangayMapProfile, findSilagoBarangayFeature } from '../data/silagoGeoJson';
import { useApp } from '../context/AppContext';
import { OFFICE_LABEL_CLASS } from './OfficeFormPrimitives';

/** Another farm of the same farmer, shown for reference only. */
export interface OtherFarm { id: string; label: string; place: string; hectares: number; lat?: number; lng?: number; boundary?: [number, number][] }

interface RegistrationLocationMapProps {
  required?: boolean;
  /** The map opens on this barangay and shows its border. */
  barangay: string;
  /** Hectares typed in the form. */
  hectares?: number | string;
  /** Keep the shape at the typed hectares. Off for saved farms, whose boundary may have been measured. */
  keepArea?: boolean;
  latitude?: number;
  longitude?: number;
  onPick: (latitude: number, longitude: number) => void;
  disabled: boolean;
  boundary?: [number, number][];
  onBoundaryChange?: (boundary: [number, number][]) => void;
  others?: OtherFarm[];
}
const NO_FARMS: OtherFarm[] = [];

export function RegistrationLocationMap({ required, barangay, hectares, keepArea = false, latitude, longitude, onPick, disabled, boundary, onBoundaryChange, others = NO_FARMS }: RegistrationLocationMapProps) {
  const pointCount = new Set((boundary || []).map(([x,y])=>x.toFixed(6)+','+y.toFixed(6))).size;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const [mode, setMode] = useState<'pin' | 'box' | 'corners' | 'add'>('pin');
  const drawing = mode === 'corners', adding = mode === 'add' && (boundary?.length || 0) >= 3;
  const [problem, setProblem] = useState('');
  const { barangayProfiles } = useApp();
  const profile = barangayProfiles[getDisplayBarangay(barangay)];
  const feature = useMemo(() => {
    const official = findSilagoBarangayFeature(barangay);
    return official && applyBarangayMapProfile(official, profile);
  }, [barangay, profile]);
  const area = Number(hectares);
  const typed = validHectares(area);
  const drawn = shapeHectares(boundary);
  const place = getBarangayLabel(getDisplayBarangay(barangay), barangayProfiles);
  const outside = Boolean(feature && latitude && longitude && !insideGeometry(feature.geometry, [Number(latitude), Number(longitude)]));
  const layersRef = useRef<{ border?: L.GeoJSON; corners?: L.LayerGroup; others?: L.LayerGroup }>({});
  const openedRef = useRef('');
  /** Save a shape with its pin in the middle, at the typed hectares unless corners are still being added. */
  const save = (shape: [number, number][], fit = keepArea) => {
    const next = fit && typed ? sizeTo(shape, area) : shape;
    onBoundaryChange?.(next);
    if (next.length >= 3) onPick(...shapeCenter(next));
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  const showBarangay = () => {
    const bounds = feature && L.geoJSON(feature as any).getBounds();
    if (bounds?.isValid()) mapRef.current?.fitBounds(bounds, { padding: [20, 20], animate: false });
  };
  const [expanded, setExpanded] = useState(false);
  const pickRef = useRef<(lat: number, lng: number, dragged?: boolean) => void>(onPick);
  const polygonRef = useRef<L.Polygon | null>(null);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    pickRef.current = (lat, lng, dragged) => {
      setProblem('');
      if (adding && !dragged) {
        const next = addCorner(boundary!, [lat, lng]);
        if (next === boundary) setProblem('A pin there would make the lines cross. Tap closer to a line.'); else save(next);
        return;
      }
      if (mode === 'corners' && onBoundaryChange) save([...(boundary || []), [lat, lng]], false);
      else if (mode === 'box' && typed) {
        const box = boxAt([lat, lng], area);
        save(box);
        setMode('pin');
        mapRef.current?.fitBounds(L.latLngBounds(box), { padding: [40, 40], maxZoom: 18, animate: false });
      }
      else if (keepArea && boundary && boundary.length >= 3) save(moveTo(boundary, [lat, lng]));
      else onPick(lat, lng);
    };
    disabledRef.current = disabled;
    if (disabled) markerRef.current?.dragging?.disable();
    else markerRef.current?.dragging?.enable();
  });

  useEffect(() => {
    if (!containerRef.current) return;
    const { lat, lng } = TOTAL_SILAGO_STATS.centerCoordinates;
    const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView([lat, lng], 14);
    mapRef.current = map;
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    });
    const imagery = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Esri World Imagery · Capture date varies', maxNativeZoom: 18, maxZoom: 20
    }).addTo(map);
    const labels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 18, maxZoom: 20
    }).addTo(map);
    L.control.layers({Satellite: imagery, Street: streets}, {'Place names': labels}, {collapsed:false}).addTo(map);
    // Switch to streets only when satellite is unavailable, not when a single tile is missing.
    let loaded = false;
    let failed = 0;
    imagery.on('tileload', () => { loaded = true; });
    imagery.on('tileerror', () => {
      if (!loaded && ++failed >= 4 && map.hasLayer(imagery)) { map.removeLayer(imagery); streets.addTo(map); }
    });

    const pick = ({ lat, lng }: L.LatLng) => {
      if (!disabledRef.current) {
        pickRef.current(Number(lat.toFixed(6)), Number(L.Util.wrapNum(lng, [-180, 180], true).toFixed(6)));
      }
    };
    map.on('click', (event: L.LeafletMouseEvent) => pick(event.latlng));

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      polygonRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (latitude == null || longitude == null ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude === 0 || longitude === 0 || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const point = L.latLng(latitude, longitude);
    if (markerRef.current) {
      markerRef.current.setLatLng(point);
    } else {
      const marker = L.marker(point, {
        draggable: true,
        zIndexOffset: 1000,
        title: 'Farm location',
        alt: 'Farm location',
        icon: L.divIcon({
          className: 'rounded-full border-2 border-white bg-blue-700 shadow-md',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        })
      }).addTo(map);
      if (disabledRef.current) marker.dragging?.disable();
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng();
        pickRef.current(Number(lat.toFixed(6)), Number(L.Util.wrapNum(lng, [-180, 180], true).toFixed(6)), true);
      });
      markerRef.current = marker;
    }
    if (!map.getBounds().contains(point)) map.panTo(point, { animate: false });
  }, [latitude, longitude]);

  // The border of the chosen barangay. Choosing another barangay moves the map there.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    layersRef.current.border?.remove();
    if (feature) layersRef.current.border = L.geoJSON(feature as any, { interactive: false, style: { color: '#facc15', weight: 3, fillOpacity: 0.04 } }).addTo(map);
    if (openedRef.current === barangay) return;
    const first = !openedRef.current;
    openedRef.current = barangay;
    if (first && boundary && boundary.length >= 3) map.fitBounds(L.latLngBounds(boundary), { padding: [40, 40], maxZoom: 17, animate: false });
    else if (first && latitude && longitude) map.setView([Number(latitude), Number(longitude)], 16, { animate: false });
    else showBarangay();
  }, [barangay, feature]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    polygonRef.current?.remove();
    layersRef.current.corners?.remove();
    if (!boundary?.length) return;
    polygonRef.current = L.polygon(boundary, { color: '#ffffff', weight: 3, fillColor: '#10b981', fillOpacity: 0.35, interactive: false }).addTo(map);
    if (!onBoundaryChange) return;
    const corners = L.layerGroup().addTo(map);
    layersRef.current.corners = corners;
    boundary.forEach((point, index) => {
      const corner = L.marker(point, { draggable: !disabled, keyboard: false, title: 'Corner ' + (index + 1),
        icon: L.divIcon({ className: 'farm-corner rounded-full border-2 border-emerald-700 bg-white shadow', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(corners);
      const moved = () => { const { lat, lng } = corner.getLatLng(); return boundary.map((item, at) => at === index ? [Number(lat.toFixed(6)), Number(lng.toFixed(6))] as [number, number] : item); };
      if (adding && !disabled) corner.on('click', () => {
        const left = boundary.filter((_, at) => at !== index);
        if (left.length < 3) setProblem('A farm needs at least 3 pins.');
        else if (linesCross(left)) setProblem('The lines would cross without that pin, so it was kept.');
        else { setProblem(''); saveRef.current(left); }
      });
      corner.on('drag', () => polygonRef.current?.setLatLngs(moved()));
      corner.on('dragend', () => {
        const next = moved();
        if (next.length > 3 && linesCross(next)) { setProblem('The lines would cross there, so the corner was put back.'); saveRef.current([...boundary], false); return; }
        setProblem('');
        saveRef.current(next, drawing ? false : undefined);
      });
    });
  }, [boundary, disabled, drawing, adding]);

  // The farmer's other farms, small and only to look at. Taps go through them.
  const othersKey = JSON.stringify(others);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    layersRef.current.others?.remove();
    const group = layersRef.current.others = L.layerGroup().addTo(map);
    for (const farm of others) {
      const style = { color: '#38bdf8', weight: 2, dashArray: '5 4', fillOpacity: 0.12, interactive: false };
      const shape = (farm.boundary?.length || 0) >= 3 ? L.polygon(farm.boundary!, style) : farm.lat && farm.lng ? L.circleMarker([farm.lat, farm.lng], { ...style, dashArray: undefined, radius: 5 }) : null;
      if (shape) { const name = document.createElement('span'); name.textContent = farm.label; shape.bindTooltip(name, { permanent: true, direction: 'top', offset: [0, -5], className: 'other-farm' }).addTo(group); }
    }
  }, [othersKey]);
  const showFarm = (farm: OtherFarm) => {
    if ((farm.boundary?.length || 0) >= 3) mapRef.current?.fitBounds(L.latLngBounds(farm.boundary!), { padding: [40, 40], maxZoom: 17, animate: false });
    else mapRef.current?.setView([farm.lat!, farm.lng!], 17, { animate: false });
  };
  const showThis = () => {
    if (boundary && boundary.length >= 3) mapRef.current?.fitBounds(L.latLngBounds(boundary), { padding: [40, 40], maxZoom: 18, animate: false });
    else showBarangay();
  };

  // A new number of hectares resizes the shape that is already drawn.
  useEffect(() => {
    if (!keepArea || drawing || !typed || !boundary || boundary.length < 3) return;
    const next = sizeTo(boundary, area);
    if (next !== boundary) save(next);
  }, [area, drawing]);

  useEffect(() => { mapRef.current?.invalidateSize(); }, [expanded]);

  const finish = () => {
    if (boundary && boundary.length >= 3) {
      if (linesCross(boundary)) { setProblem('The lines cross each other. Use Undo corner, then tap the corners in order around the farm.'); return; }
      const next = keepArea && typed ? sizeTo(boundary, area) : boundary;
      save(next);
      mapRef.current?.fitBounds(L.latLngBounds(next), { padding: [40, 40], maxZoom: 18, animate: false });
    }
    setProblem('');
    setMode('pin');
  };
  const hint = mode === 'box' ? `Tap the middle of the farm. A box of ${area} ha will appear.`
    : adding ? 'Tap beside a line to add a pin. Tap a pin to remove it.'
    : drawing ? 'Tap each corner of the farm in order, then press Finish boundary.'
    : pointCount >= 3 ? 'Drag the white corners to match the farm.' + (keepArea ? ' Drag the blue pin to move the whole farm.' : '')
    : !typed && keepArea ? 'Type the farm area above first, so the drawing follows the hectares.'
    : 'Zoom in to the farm inside the yellow border, then place a box or draw the corners.';
  const tool = 'gov-btn min-h-11 ';

  return (
    <div data-farm-field="boundary" tabIndex={-1} className="space-y-1">
      <p className={OFFICE_LABEL_CLASS}>Farm location map {required ? '· Boundary required *' : '(optional)'}</p>
      <p className="text-sm">Brgy. {place}, yellow border. {hint}</p>
      <div className="flex flex-wrap gap-2 py-1">
        {onBoundaryChange && adding && <button type="button" className={tool + 'gov-btn-primary'} onClick={() => { setProblem(''); setMode('pin'); }}>Finish pins</button>}
        {onBoundaryChange && !adding && <>
          <button type="button" aria-pressed={mode === 'box'} disabled={disabled || !typed || drawing} className={tool + (mode === 'box' ? 'gov-btn-primary' : 'gov-btn-secondary')} onClick={() => setMode(mode === 'box' ? 'pin' : 'box')}>{typed ? `Place a ${area} ha box` : 'Place a box'}</button>
          <button type="button" disabled={disabled} className={tool + (drawing ? 'gov-btn-primary' : 'gov-btn-secondary')} onClick={() => { if (drawing) finish(); else { setProblem(''); onBoundaryChange([]); setMode('corners'); } }}>{drawing ? 'Finish boundary' : boundary?.length ? 'Draw again' : 'Draw boundary'}</button>
          {drawing && <button type="button" disabled={!boundary?.length} className={tool + 'gov-btn-secondary'} onClick={() => { setProblem(''); save(boundary?.slice(0, -1) || [], false); }}>Undo corner</button>}
          {!drawing && pointCount >= 3 && <button type="button" disabled={disabled} className={tool + 'gov-btn-secondary'} onClick={() => { setProblem(''); setMode('add'); }}>Add or remove pins</button>}
          {!drawing && Boolean(boundary?.length) && <button type="button" disabled={disabled} className={tool + 'gov-btn-secondary'} onClick={() => onBoundaryChange([])}>Clear boundary</button>}
        </>}
        <button type="button" className={tool + 'gov-btn-secondary'} onClick={showBarangay}>Show barangay</button>
        <button type="button" aria-pressed={expanded} onClick={() => setExpanded(!expanded)} className={tool + 'gov-btn-secondary'}>{expanded ? 'Smaller map' : 'Larger map'}</button>
      </div>
      <div
        ref={containerRef}
        role="region"
        aria-label="Farm location map"
        className={`relative isolate z-0 ${expanded ? 'h-[70vh]' : 'h-80'} overflow-hidden rounded-md border border-slate-300 bg-slate-100`}
      />
      {others.length > 0 && <details className="rounded-md border border-slate-300 px-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">Existing farms of this farmer ({others.length}), blue on the map</summary>
        <ul className="divide-y divide-slate-200 pb-2">{others.map((farm) => <li key={farm.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
          <span>{farm.label}, Brgy. {farm.place}, {farm.hectares} ha</span>
          {(farm.boundary?.length || 0) >= 3 || farm.lat && farm.lng ? <button type="button" aria-label={'Show ' + farm.label + ' on the map'} className={tool + 'gov-btn-secondary'} onClick={() => showFarm(farm)}>Show</button> : <span>Not on the map yet</span>}
        </li>)}</ul>
        <button type="button" className={tool + 'gov-btn-secondary mb-3'} onClick={showThis}>Back to this farm</button>
      </details>}
      {onBoundaryChange && <div aria-live="polite" className="space-y-1 pt-1 text-sm">
        {drawing && <p>{pointCount} {pointCount === 1 ? 'corner' : 'corners'}{pointCount < 3 && `, add ${3 - pointCount} more`}{drawn > 0 && `, ${drawn.toFixed(2)} ha so far`}.{keepArea && typed && ` It will be sized to ${area} ha when you finish.`}</p>}
        {!drawing && pointCount >= 3 && <p className="font-semibold text-emerald-900">Boundary: {drawn.toFixed(2)} ha{typed && ` of ${area} ha typed`}.</p>}
        {!drawing && !keepArea && typed && pointCount >= 3 && Math.abs(drawn - area) > area * 0.05 &&
          <p className="flex flex-wrap items-center gap-2 text-amber-900">The drawing and the typed area are different. <button type="button" className={tool + 'gov-btn-secondary'} onClick={() => save(boundary!, true)}>Make it {area} ha</button></p>}
        {problem && <p role="alert" className="text-red-800">{problem}</p>}
        {outside && <p role="alert" className="text-amber-900">This farm is outside Brgy. {place} on the map. Check the chosen barangay, or move the farm.</p>}
      </div>}
    </div>
  );
}
