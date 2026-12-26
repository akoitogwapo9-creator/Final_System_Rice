import type { FarmParcel, SeasonalProductionRecord, SubsidyCategory, SubsidyHistoryEntry } from '../types';
import { OFFICIAL_15_BARANGAYS } from './officialBarangayNames.ts';
import { farmerKey, formatRsbsaInput, isRsbsaReference, rsbsaReference } from './officeRegistry.ts';

export type ImportKind = 'farms' | 'aid';
type Field = { key: string; label: string; match: RegExp; required?: boolean };

const person: Field[] = [
  { key: 'rsbsa', label: 'RSBSA number', match: /rsbsa|swinenameorid|referenceno|farmerid$/ },
  { key: 'familyName', label: 'Family name', match: /^(family|last|sur)name|^farmerfamilyname|apelyido/ },
  { key: 'givenName', label: 'Given name', match: /^(given|first)name|^farmergivenname|^pangalan$|^ngalan$/ },
  { key: 'middleName', label: 'Middle name', match: /middle(name|initial)|^mi$/ },
  { key: 'suffix', label: 'Suffix', match: /suffix|extensionname|^ext$/ },
  { key: 'fullName', label: 'Full name (FAMILY, GIVEN)', match: /^(full|farmer|owner|beneficiary|raiser)?name$|^farmer$|nameoffarmer|magsasaka|maguuma/ }
];

export const IMPORT_FIELDS: Record<ImportKind, Field[]> = {
  farms: [
    ...person,
    { key: 'birthday', label: 'Birthday', match: /birth|kapanganakan|natawhan|^dob$/ },
    { key: 'farmerSex', label: 'Sex', match: /^(sex|gender|kasarian)$/ },
    { key: 'email', label: 'Email', match: /^e?mail(address)?$/ },
    { key: 'contact', label: 'Mobile number', match: /contact|mobile|phone|cellphone|^cp/ },
    { key: 'barangay', label: 'Barangay', match: /^bar+ang+ay|^brgy/, required: true },
    { key: 'purok', label: 'Purok or sitio', match: /purok|sitio/ },
    { key: 'address', label: 'Home address', match: /address|tirahan|puluyanan/ },
    { key: 'areaHa', label: 'Farm area (ha)', match: /^(farm|total|lot)?area|hectare|ektarya|gidakon|lawak/, required: true },
    { key: 'ecosystem', label: 'Ecosystem', match: /ecosystem|purpose|irrigationtype/ },
    { key: 'tenure', label: 'Tenure', match: /tenur|ownership/ },
    { key: 'association', label: 'Irrigators association', match: /association/ },
    { key: 'lat', label: 'Latitude', match: /^lat/ },
    { key: 'lng', label: 'Longitude', match: /^(lng|long|lon)/ },
    { key: 'season', label: 'Cropping season', match: /season/ },
    { key: 'variety', label: 'Rice variety', match: /variety|breed|binhi|barayti/ },
    { key: 'seedType', label: 'Seed type', match: /seedtype|seedclass/ },
    { key: 'plantingDate', label: 'Planting date', match: /plant(ing|ed)|sowing|pagtanom|pagtatanim/ },
    { key: 'harvestDate', label: 'Harvest date', match: /harvestdate|dateharvest|dateofharvest/ },
    { key: 'harvestedArea', label: 'Harvested area (ha)', match: /harvestedarea|areaharvested/ },
    { key: 'productionMt', label: 'Production (MT)', match: /production(volume)?mt|metricton|volumemt/ },
    { key: 'productionBags', label: 'Production (50-kg bags)', match: /bags|cavan|sako/ },
    { key: 'seedlings', label: 'Seedlings (count)', match: /seedling/ },
    { key: 'seedKg', label: 'Seed used (kg)', match: /seedused|seedkg|kgseed/ },
    { key: 'fertilizerKg', label: 'Fertilizer (kg)', match: /fertilizer|abono/ }
  ],
  aid: [
    ...person,
    { key: 'barangay', label: 'Barangay', match: /^bar+ang+ay|^brgy/ },
    { key: 'inputType', label: 'Type of assistance', match: /type|category|klase/, required: true },
    { key: 'item', label: 'Item given', match: /item|variety|input|product/, required: true },
    { key: 'quantity', label: 'Quantity', match: /quantity|qty|amount|pila/ },
    { key: 'date', label: 'Date given', match: /date|petsa/, required: true },
    { key: 'program', label: 'Program', match: /program|batch|project/ },
    { key: 'source', label: 'Funding source', match: /source|fund|agency/ },
    { key: 'receipt', label: 'Receipt or voucher number', match: /receipt|voucher|slip|acknowledg/ },
    { key: 'recipient', label: 'Received by', match: /recipient|receivedby/ }
  ]
};

export type Mapping = Record<string, number>;
type Cell = unknown;

const plain = (value: Cell) => String(value ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const text = (value: Cell) => String(value ?? '').trim().replace(/\s+/g, ' ');

/** Matches each field to the first unused column. Farm area is checked before harvested area is taken. */
export function guessMapping(headers: Cell[], kind: ImportKind): Mapping {
  const mapping: Mapping = {};
  const used = new Set<number>();
  const fields = [...IMPORT_FIELDS[kind]].sort((a, b) => Number(/harvested|seedType|seedlings/.test(b.key)) - Number(/harvested|seedType|seedlings/.test(a.key)));
  for (const field of fields) {
    const index = headers.findIndex((header, i) => !used.has(i) && field.match.test(plain(header)));
    if (index >= 0) { mapping[field.key] = index; used.add(index); }
  }
  return mapping;
}

/** The header row may sit below a title, so the best match in the first rows is used. */
export function findHeader(rows: Cell[][], kind: ImportKind) {
  let best = 0;
  let score = 0;
  rows.slice(0, 12).forEach((row, index) => {
    const found = Object.keys(guessMapping(row, kind)).length;
    if (found > score) { best = index; score = found; }
  });
  return best;
}

const isoDay = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && year <= 2100 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
};

/** Reads an Excel day number, YYYY-MM-DD or MM/DD/YYYY. Returns null when it is not a real date. */
export function readDay(value: Cell): string | null {
  const raw = text(value);
  if (/^\d{5}(\.\d+)?$/.test(raw)) return new Date(Math.floor(Number(raw)) * 86400000 + Date.UTC(1899, 11, 30)).toISOString().slice(0, 10);
  const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/);
  if (iso) return isoDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!local) return null;
  const [first, second, year] = local.slice(1).map(Number);
  return first > 12 ? isoDay(year, second, first) : isoDay(year, first, second);
}

function readBarangay(value: Cell) {
  const clean = plain(text(value).replace(/^(brgy\.?|barangay)\s*/i, ''));
  const district = clean.match(/^pob(?:lacion)?(?:district|dist)?(1|2|i|ii)$/);
  if (district) return `Poblacion District ${district[1] === '1' || district[1] === 'i' ? 1 : 2}`;
  return OFFICIAL_15_BARANGAYS.find((name) => plain(name) === clean) || '';
}

const nameKey = (value = '') => value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

function readName(get: (key: string) => string) {
  let [family, given, middle, suffix] = ['familyName', 'givenName', 'middleName', 'suffix'].map((key) => get(key).toUpperCase());
  if (!family && !given && get('fullName')) {
    const [last, ...rest] = get('fullName').toUpperCase().split(',');
    if (!rest.length) return { error: 'Write the name as FAMILY, GIVEN or use separate name columns' };
    family = last.trim();
    [given, suffix] = [rest[0].trim(), suffix || rest.slice(1).join(' ').trim()];
  }
  if (!family || !given) return { error: 'Family name and given name are needed' };
  return { family, given, middle, suffix, full: `${family}, ${[given, middle, suffix].filter(Boolean).join(' ')}` };
}

function readReference(value: string) {
  if (!value || /^(no\s*rsbsa|n\/?a|none|-)$/i.test(value)) return { reference: '' };
  const reference = rsbsaReference(formatRsbsaInput(rsbsaReference(value)));
  return isRsbsaReference(reference) ? { reference } : { error: `RSBSA number ${value} must have 15 digits` };
}

const readNumber = (value: string) => value ? Number(value.replace(/,/g, '').replace(/\s*(ha|mt|kg|bags?)\.?$/i, '')) : NaN;

export interface FarmRow { row: number; name: string; status: 'New farmer' | 'New farm' | 'Duplicate' | 'Error'; notes: string[]; parcel?: FarmParcel }

export function checkFarms(rows: Cell[][], mapping: Mapping, options: {
  parcels: FarmParcel[]; headers: Cell[]; extra: number[]; newId: () => string; now?: Date; firstRow?: number;
}): FarmRow[] {
  const today = new Date((options.now || new Date()).getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const known = [...options.parcels];
  const areaInMeters = /sq|m2/.test(plain(options.headers[mapping.areaHa]));

  return rows.map((cells, index): FarmRow => {
    const get = (key: string) => mapping[key] === undefined ? '' : text(cells[mapping[key]]);
    const errors: string[] = [];
    const notes: string[] = [];
    const row = index + (options.firstRow ?? 2);

    const name = readName(get);
    if ('error' in name && name.error) errors.push(name.error);
    const { reference = '', error: referenceError } = readReference(get('rsbsa')) as { reference?: string; error?: string };
    if (referenceError) errors.push(referenceError);
    const barangay = readBarangay(get('barangay'));
    if (!barangay) errors.push(get('barangay') ? `${get('barangay')} is not a barangay of Silago` : 'Barangay is missing');
    let area = readNumber(get('areaHa'));
    if (areaInMeters) area /= 10000;
    if (!(area > 0)) errors.push('Farm area is missing or not a number');
    else if (area > 100) errors.push('Farm area is over 100 ha. If it is in square meters, name the column Area (sq m)');

    const day = (key: string, label: string) => {
      if (!get(key)) return '';
      const value = readDay(get(key));
      if (!value) errors.push(`${label} ${get(key)} is not a valid date`);
      return value || '';
    };
    const birthday = day('birthday', 'Birthday');
    if (birthday && birthday > today) errors.push('Birthday is in the future');
    const plantingDate = day('plantingDate', 'Planting date');
    const harvestDate = day('harvestDate', 'Harvest date');
    if (plantingDate && harvestDate && harvestDate < plantingDate) errors.push('Harvest date is before the planting date');

    const digits = get('contact').replace(/\D/g, '').replace(/^63(?=9\d{9}$)/, '0').replace(/^9(?=\d{9}$)/, '09');
    const contactNumber = /^09\d{9}$/.test(digits) ? digits : '';
    if (get('contact') && !contactNumber) notes.push('Mobile number is not valid and will be left blank');

    const sexText = get('farmerSex').toLowerCase(), farmerSex = /^(f|female|babae|babaye)$/.test(sexText) ? 'Female' : /^(m|male|lalaki|lalake)$/.test(sexText) ? 'Male' : '';
    if (sexText && !farmerSex) notes.push('Sex is not female or male and will be left blank');
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(get('email')) ? get('email') : '';
    if (get('email') && !email) notes.push('Email is not valid and will be left blank');

    const [lat, lng] = [Number(get('lat')), Number(get('lng'))];
    const mapped = lat > 10.3 && lat < 10.8 && lng > 124.9 && lng < 125.4;
    if (!mapped) notes.push(get('lat') || get('lng') ? 'GPS is outside Silago and will be left out' : 'No GPS. Map this farm later');

    const failed = (): FarmRow => ({ row, name: name.full || get('fullName') || 'No name', status: 'Error', notes: errors });
    if (errors.length || !name.full) return failed();

    // Match the farmer by RSBSA, then by name and birthday. A name alone is never enough.
    const sameName = (parcel: FarmParcel) => nameKey(parcel.raiserName) === nameKey(name.full);
    let farmer = reference ? known.find((parcel) => rsbsaReference(parcel.swineNameOrId) === reference) : undefined;
    if (farmer && !sameName(farmer)) errors.push(`RSBSA ${reference} is registered to ${farmer.raiserName}`);
    if (!farmer) {
      const alike = known.filter(sameName);
      farmer = birthday ? alike.find((parcel) => parcel.birthday === birthday) : undefined;
      if (farmer && reference) errors.push('This farmer is registered without this RSBSA number. Update that record first');
      if (!farmer && alike.some((parcel) => !(reference && isRsbsaReference(rsbsaReference(parcel.swineNameOrId))) && !(birthday && parcel.birthday)))
        errors.push('A farmer with this name is already listed. Add an RSBSA number or birthday to tell them apart');
    }
    if (farmer && birthday && farmer.birthday && farmer.birthday !== birthday) errors.push(`Birthday does not match the registered ${farmer.birthday}`);
    if (errors.length) return failed();

    const own = farmer ? known.filter((parcel) => farmerKey(parcel) === farmerKey(farmer!)) : [];
    if (own.some((parcel) => parcel.barangay === barangay && Math.abs(Number(parcel.areaHa || parcel.weightKg) - area) < 0.005 &&
      (!get('purok') || !parcel.purok || nameKey(parcel.purok) === nameKey(get('purok')))))
      return { row, name: name.full, status: 'Duplicate', notes: ['The same farm is already listed for this farmer'] };

    const tagNumber = options.newId();
    const labels = new Set(own.map((parcel) => parcel.farmLabel || 'Farm 1'));
    let number = 1;
    while (labels.has(`Farm ${number}`)) number++;

    const season = readSeason(get('season'), plantingDate);
    if (get('season') && !season) notes.push(`Season ${get('season')} was not recognized`);
    const seedType = /hybrid/i.test(get('seedType')) ? 'HYBRID' : /inbred|rcef|certified/i.test(get('seedType')) ? 'INBRED' : '';
    const bags = readNumber(get('productionBags'));
    const volume = readNumber(get('productionMt')) >= 0 ? readNumber(get('productionMt')) : bags >= 0 ? bags / 20 : NaN;
    const harvestedArea = readNumber(get('harvestedArea'));
    const fieldNotes = Object.fromEntries([['Seedlings (count)', 'seedlings'], ['Seed used (kg)', 'seedKg'], ['Fertilizer (kg)', 'fertilizerKg']]
      .filter(([, key]) => readNumber(get(key)) > 0).map(([label, key]) => [label, String(readNumber(get(key)))]));
    const hasCrop = Boolean(get('variety') || plantingDate || volume >= 0 || Object.keys(fieldNotes).length);
    if (hasCrop && !season) notes.push('Crop details need a season or planting date and will be left out');
    if (volume > 0 && !(harvestedArea > 0)) notes.push('No harvested area, so this harvest is not used in yield estimates');
    const crop = hasCrop && season ? {
      id: `PROD-${tagNumber}-${nameKey(season)}`, parcelTag: tagNumber, season, seedVariety: get('variety'), seedType, plantingDate, estimatedHarvestDate: '',
      actualHarvestDate: harvestDate || undefined, harvestedAreaHa: harvestedArea > 0 ? harvestedArea : undefined, actualProductionVolumeMt: volume >= 0 ? volume : 0,
      yieldMtPerHa: volume > 0 && harvestedArea > 0 ? Number((volume / harvestedArea).toFixed(2)) : 0,
      productionStatus: volume > 0 ? 'Harvest Completed' : plantingDate ? 'Standing Crop' : 'Not recorded',
      lftOfficerName: '', recordedAt: new Date().toISOString(), fieldNotes, remarks: 'Imported from file'
    } as SeasonalProductionRecord : undefined;

    const address = get('address') || `${barangay}, Silago, Southern Leyte`;
    const parcel: FarmParcel = {
      tagNumber, farmLabel: `Farm ${number}`,
      farmerGroupId: farmer ? farmerKey(farmer) : reference || tagNumber,
      swineNameOrId: farmer?.swineNameOrId || reference || 'NO RSBSA', rsbsa_no: farmer?.swineNameOrId || reference || 'NO RSBSA',
      raiserName: farmer?.raiserName || name.full,
      farmerFamilyName: farmer?.farmerFamilyName || name.family, farmerGivenName: farmer?.farmerGivenName || name.given,
      farmerMiddleName: farmer ? farmer.farmerMiddleName : name.middle, farmerSuffix: farmer ? farmer.farmerSuffix : name.suffix,
      birthday: farmer ? farmer.birthday || '' : birthday,
      ...((farmerSex || farmer?.farmerSex) && { farmerSex: farmerSex || farmer?.farmerSex }), ...((email || farmer?.farmerEmail) && { farmerEmail: email || farmer?.farmerEmail }),
      contactNumber: contactNumber || farmer?.contactNumber || '', barangay, purok: get('purok'), address, residential_address: address, farmLocation: barangay.toUpperCase(),
      breed: crop?.seedVariety || '', variety: crop?.seedVariety || '', seedType: crop?.seedType || '', sex: get('tenure'), tenure: get('tenure'), purpose: get('ecosystem'), ecosystem: get('ecosystem'),
      irrigationAssociation: get('association'), ageMonths: 0, weightKg: area, areaHa: area, farm_area_ha: area,
      scale: area < 2 ? 'Smallholder (<2 ha)' : area <= 5 ? 'Medium Farm (2-5 ha)' : 'Commercial (>5 ha)',
      vaccinationStatus: 'Unverified', healthStatus: crop ? '' : 'Registered (Pending Crop Form)', biosecurityScore: '', registrationDate: today, focalPerson: '',
      lat: mapped ? lat : 0, lng: mapped ? lng : 0, syncStatus: 'Live Synced', plantingDate, croppingSeason: crop?.season || '', season: crop?.season || '',
      customFields: { ...(mapped ? {} : { 'GPS status': 'Not recorded' }),
        ...Object.fromEntries(options.extra.map((column) => [text(options.headers[column]), text(cells[column])]).filter(([label, value]) => label && value)) },
      seasonalRecords: crop ? [crop] : []
    };
    known.push(parcel);
    return { row, name: parcel.raiserName, status: farmer ? 'New farm' : 'New farmer', notes, parcel };
  });
}

function readSeason(value: string, plantingDate: string) {
  const kind = /wet|\bws\b|\dws/i.test(value) ? 'Wet' : /dry|\bds\b|\dds/i.test(value) ? 'Dry' : '';
  const year = Number(value.match(/(?:19|20)\d{2}(?!.*(?:19|20)\d{2})/)?.[0]);
  if (kind && year) return `${kind} Season (${kind === 'Wet' ? 'WS' : 'DS'}) ${year}`;
  if (!plantingDate) return '';
  const [plantYear, month] = plantingDate.split('-').map(Number);
  return month >= 6 && month <= 11 ? `Wet Season (WS) ${plantYear}` : `Dry Season (DS) ${month === 12 ? plantYear + 1 : plantYear}`;
}

export interface AidRow { row: number; name: string; status: 'Ready' | 'Duplicate' | 'Error'; notes: string[]; entry?: SubsidyHistoryEntry }

export function checkAid(rows: Cell[][], mapping: Mapping, options: { parcels: FarmParcel[]; history: SubsidyHistoryEntry[]; newId: () => string; now?: Date; firstRow?: number }): AidRow[] {
  const now = options.now || new Date();
  const today = new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const farmers = new Map<string, FarmParcel[]>();
  for (const parcel of options.parcels) farmers.set(farmerKey(parcel), [...(farmers.get(farmerKey(parcel)) || []), parcel]);
  const keyOfTag = new Map(options.parcels.map((parcel) => [parcel.tagNumber, farmerKey(parcel)]));
  const signature = (farmer: string, entry: { inputType: string; itemGiven: string; dateGiven: string }) => [farmer, entry.inputType, nameKey(entry.itemGiven), entry.dateGiven].join('|');
  const seen = new Set(options.history.map((entry) => signature(keyOfTag.get(entry.parcelTag) || entry.parcelTag, entry)));

  return rows.map((cells, index): AidRow => {
    const get = (key: string) => mapping[key] === undefined ? '' : text(cells[mapping[key]]);
    const errors: string[] = [];
    const { reference = '', error } = readReference(get('rsbsa')) as { reference?: string; error?: string };
    if (error) errors.push(error);
    const barangay = readBarangay(get('barangay'));
    const name = readName(get);
    let matches = [...farmers.values()].filter((own) => reference ? own.some((parcel) => rsbsaReference(parcel.swineNameOrId) === reference) :
      Boolean(name.full) && own.some((parcel) => nameKey(parcel.raiserName) === nameKey(name.full)) && (!barangay || own.some((parcel) => parcel.barangay === barangay)));
    if (reference && matches.length && name.full && !matches[0].some((parcel) => nameKey(parcel.raiserName) === nameKey(name.full))) {
      errors.push(`RSBSA ${reference} is registered to ${matches[0][0].raiserName}`);
      matches = matches.slice(0, 1);
    }
    if (!matches.length && !error) errors.push('Farmer is not in the registry');
    if (matches.length > 1) errors.push('More than one farmer has this name. Add the RSBSA number or barangay');

    const type = get('inputType');
    const inputType: SubsidyCategory | '' = /pack/i.test(type) ? 'Farm Input Pack' : /seed|binhi|semil|similya/i.test(type) ? 'Seedlings / Seeds' :
      /fertil|abono|urea|complete/i.test(type) ? 'Fertilizer' : /cash|voucher|kwarta|pera/i.test(type) ? 'Cash / Voucher' : '';
    if (!inputType) errors.push('Type must be seed, fertilizer, input pack or cash');
    if (!get('item')) errors.push('Item given is missing');
    const date = readDay(get('date'));
    if (!date) errors.push('Date given is missing or not valid');
    else if (date > today) errors.push('Date given is in the future');
    const row = index + (options.firstRow ?? 2);
    const label = matches[0]?.[0].raiserName || name.full || get('fullName') || get('rsbsa') || 'No name';
    if (errors.length || !inputType || !date) return { row, name: label, status: 'Error', notes: errors };

    const parcel = matches[0].find((item) => item.barangay === barangay) || matches[0][0];
    const entry: SubsidyHistoryEntry = {
      id: `hist-${options.newId()}`, programTitle: get('program') || 'Earlier assistance', fundingSource: get('source') || 'Not recorded', parcelTag: parcel.tagNumber,
      rsbsaNo: parcel.swineNameOrId, ownerName: parcel.raiserName, barangay: parcel.barangay, inputType, itemGiven: get('item'), quantityGiven: get('quantity') || 'Not recorded',
      dateGiven: date, slipOrVoucherNo: get('receipt'), recipientName: get('recipient'), releasedBy: 'Not recorded', remarks: 'Imported from file', recordedAt: now.toISOString()
    };
    const key = signature(farmerKey(parcel), entry);
    if (seen.has(key)) return { row, name: label, status: 'Duplicate', notes: ['This release is already recorded'] };
    seen.add(key);
    return { row, name: label, status: 'Ready', notes: get('receipt') ? [] : ['No receipt number'], entry };
  });
}
