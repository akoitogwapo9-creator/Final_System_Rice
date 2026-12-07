import { parcelAreaHa, parcelAreaMatches, resizeParcelBoundary } from '../utils/parcelGeometry';
import { FarmerCombobox } from './FarmerCombobox';
import { OfficeRegistryVerification } from './OfficeRegistryVerification';
import { farmerReference, farmerKey, farmLabel, nextAvailableFarmLabels, isRsbsaReference, rsbsaReference } from '../data/officeRegistry';
import React, { useState, useEffect, useId, useMemo, useRef } from 'react';
import { FarmParcel } from '../types';
import {
  BARANGAYS,
  BARANGAY_PARCEL_CODES,
  BARANGAY_RSBSA_CODES,
  OfficialBarangay,
  OFFICIAL_15_BARANGAYS,
  getBarangayZone, getBarangayClassifications,
  getBarangayLabel,
  getDisplayBarangay,
  getUserAssignedBarangays,
  isUserAuthorizedForBarangay,
  matchBarangay
} from '../data/barangays';
import { RegistrationLocationMap } from './RegistrationLocationMap';
import { SafeImage } from './SafeImage';
import { useApp } from '../context/AppContext';
import { uploadFarmPhoto, supabaseClient, parseFarmerName, checkDuplicateRsbsa, checkDuplicateFarmerName, getOfflinePendingFarms } from '../utils/supabaseClient';
import {
  getParcelCustomFields,
  saveParcelCustomFields,
  useRegistryFormSchema
} from '../data/formSchema';
import {
  OfficeCustomFieldsGrid,
  OfficeModalHeader,
  OfficePhotoField,
  OfficeSectionCard,
  OFFICE_INPUT_CLASS,
  OFFICE_LABEL_CLASS,
  OFFICE_SELECT_CLASS,
  mergeCustomFieldValues,
  validateRequiredCustomFields
} from './OfficeFormPrimitives';
import {
  X,
  Save,
  MapPin,
  Navigation,
  Trash2,
  AlertTriangle,
  User,
  CheckCircle2,
  Image as ImageIcon,
  PenTool,
  Loader2,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';

type RegistrationStep = 1 | 2 | 3;

const REGISTRATION_STEPS: Array<{
  step: RegistrationStep;
  shortLabel: string;
  label: string;
  icon: React.ElementType;
}> = [
  { step: 1, shortLabel: 'Farmer & RSBSA', label: '1. Farmer & RSBSA Profile', icon: User },
  { step: 2, shortLabel: 'Location & GPS', label: '2. Farm Location & GPS', icon: MapPin },
  { step: 3, shortLabel: 'Confirmation', label: '3. Confirmation', icon: CheckCircle2 }
];

interface AddParcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (parcel: FarmParcel, additionalParcels?: FarmParcel[]) => Promise<void> | void;
  initialFarmer?: FarmParcel | null;
  editingParcel?: FarmParcel | null;
  initialCoords?: {
    lat: number;
    lng: number;
    boundaryCoords?: [number, number][];
    areaHa?: number;
    barangay?: string;
  } | null;
  defaultBarangay?: string;
  onDelete?: (tagNumber: string) => Promise<void> | void;
}

function farmerProfile(farmer?: FarmParcel | null) {
  const parsed = parseFarmerName(farmer?.raiserName || '');
  return {
    farmerFamilyName: farmer?.farmerFamilyName || parsed.family || '',
    farmerGivenName: farmer?.farmerGivenName || parsed.given || '',
    farmerMiddleName: farmer?.farmerMiddleName || parsed.middle || '',
    farmerSuffix: farmer?.farmerSuffix || parsed.suffix || '',
    raiserName: farmer?.raiserName || '',
    swineNameOrId: farmer ? farmerReference(farmer) || 'NO RSBSA' : '',
    birthday: farmer?.birthday || '',
    contactNumber: farmer?.contactNumber || '',
    photoUrl: farmer?.photoUrl || farmer?.photo_url,
    address: farmer?.address || '',
    residential_address: farmer?.residential_address || farmer?.address || ''
  };
}

export const AddParcelModal: React.FC<AddParcelModalProps> = ({
  isOpen,
  onClose,
  onSave,
  editingParcel,
  initialFarmer,
  initialCoords,
  defaultBarangay,
  onDelete
}) => {
  const {
    currentUser,
    barangayProfiles,
    permissions,
    registryPreferences,
    fetchParcels,
    parcels
  } = useApp();

  const [registerExistingFarm, setRegisterExistingFarm] = useState(false);
  const [linkedKey, setLinkedKey] = useState('');
  const [extraParcels, setExtraParcels] = useState<Array<{
    id: string; barangay: string; purok: string; area: string; ecosystem: string;
    lat?: number; lng?: number; boundary?: [number, number][];
  }>>([]);
  const existingFarms = useMemo(() => parcels.filter(parcel => !parcel.isArchived && !parcel.is_archived &&
    isUserAuthorizedForBarangay(currentUser, parcel.barangay)), [parcels, currentUser]);
  const linkedFarmer = existingFarms.find(parcel => farmerKey(parcel) === linkedKey);
  useEffect(() => {
    if (isOpen) {
      setRegisterExistingFarm(Boolean(initialFarmer));
      setLinkedKey(initialFarmer ? farmerKey(initialFarmer) : '');
      setExtraParcels([]);
    }
  }, [isOpen, editingParcel, initialFarmer]);
  const nextFarmLabels = nextAvailableFarmLabels(
    linkedKey ? parcels.filter(parcel => farmerKey(parcel) === linkedKey) : [],
    extraParcels.length + 1
  );

  const parcelPrefix = registryPreferences.parcelPrefix;

  // Determine LFT jurisdiction
  const assignedBarangays = useMemo(() => {
    return getUserAssignedBarangays(currentUser);
  }, [currentUser]);

  // Check if current user is restricted from editing this parcel
  const isRestrictedForEditing = useMemo(() => {
    if (!editingParcel) return false;
    if (!currentUser || currentUser.role === 'Central Admin') return false;
    return !isUserAuthorizedForBarangay(currentUser, editingParcel.barangay);
  }, [editingParcel, currentUser]);

  // Filter available barangays to user's assigned jurisdiction if they are an LFT
  const availableBarangays = useMemo(() => {
    if (!assignedBarangays) return BARANGAYS;
    return BARANGAYS.filter((b) =>
      assignedBarangays.some((ab) => matchBarangay(b.name, ab))
    );
  }, [assignedBarangays]);

  // Determine the effective default barangay for new registrations
  const effectiveDefaultBarangay = useMemo(() => {
    return availableBarangays.find((barangay) => matchBarangay(barangay.name, defaultBarangay || ''))?.name
      || availableBarangays[0]?.name
      || OFFICIAL_15_BARANGAYS[0];
  }, [defaultBarangay, availableBarangays]);

  // Confirm delete dialog in edit mode
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Photo upload states
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingFieldPhoto, setIsUploadingFieldPhoto] = useState(false);

  // Geolocation state
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoSuccess, setGeoSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Strict Duplicate Validation and Error Handling States
  const [duplicateRsbsaMatch, setDuplicateRsbsaMatch] = useState<{ farmerName: string; rsbsa: string } | null>(null);
  const [isCheckingRsbsa, setIsCheckingRsbsa] = useState(false);
  const [duplicateNameMatch, setDuplicateNameMatch] = useState<{
    existingName: string;
    barangay: string;
    isExactSameRecord?: boolean;
  } | null>(null);
  const [isCheckingName, setIsCheckingName] = useState(false);
  const [nameDuplicateResolution, setNameDuplicateResolution] = useState<'unresolved' | 'same_person' | 'distinct_person'>('unresolved');
  const [showNameDuplicateToast, setShowNameDuplicateToast] = useState(false);
  const [uniqueViolationAlert, setUniqueViolationAlert] = useState<string | null>(null);
  const formSchema = useRegistryFormSchema();
  const sec1Label =
    formSchema.sections.find((s) => s.id === 'sec-farmer')?.label || '1. Farmer & RSBSA Profile';
  const sec2Label =
    formSchema.sections.find((s) => s.id === 'sec-location')?.label || '2. Farm Location & GPS';
  const customRegSections = formSchema.getCustomSections('registration');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [parcelIdOverridden, setParcelIdOverridden] = useState(false);
  const [parcelIdSeed, setParcelIdSeed] = useState('');
  const [rsbsaOverridden, setRsbsaOverridden] = useState(false);
  const [remoteReference, setRemoteReference] = useState('');
  const [referenceLookupVersion, setReferenceLookupVersion] = useState(0);
  const reviewScrollRef = useRef<HTMLDivElement>(null);
  const suffixId = useId();
  const [activeStep, setActiveStep] = useState<RegistrationStep>(1);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  // Form State
  const [draft, setFormData] = useState<Partial<FarmParcel>>({
    tagNumber: '',
    swineNameOrId: '',
    farmerFamilyName: '',
    farmerGivenName: '',
    farmerMiddleName: '',
    raiserName: '',
    birthday: '',
    contactNumber: '09175551234',
    barangay: effectiveDefaultBarangay,
    purok: 'Purok Riverside',
    address: 'Silago, Southern Leyte',
    ageMonths: 0,
    scale: 'Smallholder (<2 ha)',
    vaccinationStatus: 'RSBSA Enrolled & PCIC Insured',
    healthStatus: 'Registered (Pending Crop Form)',
    biosecurityScore: 'Georeferenced (GPS Polygon Mapped)',
    registrationDate: new Date().toISOString().split('T')[0],
    lat: 10.5335,
    lng: 125.162,
    syncStatus: 'Live Synced',
    commodity: 'Rice',
    pestAdvisoryNotice: 'Routine water and nutrient monitoring advised.'
  });

  // Populate data when modal opens or editingParcel changes
  useEffect(() => {
    if (editingParcel) {
      // Parse family, given, middle safely using "LAST, FIRST MIDDLE" and space-separated parser
      const parsedName = parseFarmerName(editingParcel.raiserName || '');
      const fam = editingParcel.farmerFamilyName || parsedName.family || '';
      const giv = editingParcel.farmerGivenName || parsedName.given || '';
      const mid = editingParcel.farmerMiddleName || parsedName.middle || '';

      setFormData({
        ...editingParcel,
        farmerFamilyName: fam.toUpperCase(),
        farmerGivenName: giv.toUpperCase(),
        farmerMiddleName: mid.toUpperCase(),
        farmerSuffix: (editingParcel.farmerSuffix ?? parsedName.suffix)?.toUpperCase(),
        weightKg:
          Number(parcelAreaHa(editingParcel.boundaryCoords).toFixed(6)) ||
          Number(editingParcel.weightKg || editingParcel.areaHa || editingParcel.farm_area_ha) ||
          1.25,
        commodity: 'Rice'
      });
      setCustomValues(
        editingParcel.customFields || getParcelCustomFields(editingParcel.tagNumber)
      );
    } else {
      setCustomValues({});
      const farmBarangay = availableBarangays.find((barangay) =>
        matchBarangay(barangay.name, initialCoords?.barangay || ''))?.name || effectiveDefaultBarangay;
      const residentialAddress = `${farmBarangay}, Silago, Southern Leyte`;
      const lat = initialCoords ? Number(initialCoords.lat.toFixed(6)) : 10.5335;
      const lng = initialCoords ? Number(initialCoords.lng.toFixed(6)) : 125.162;
      const boundaryCoords = initialCoords?.boundaryCoords
        || (initialCoords?.areaHa ? resizeParcelBoundary(initialCoords.areaHa, [lat, lng]) : undefined);
      const area = Number(parcelAreaHa(boundaryCoords).toFixed(6)) || initialCoords?.areaHa;

      setFormData({
        tagNumber: '',
        swineNameOrId: '',
        farmerFamilyName: '',
        farmerGivenName: '',
        farmerMiddleName: '',
        raiserName: '',
        birthday: '',
        contactNumber: '',
        barangay: farmBarangay,
        purok: 'Purok Riverside',
        address: residentialAddress,
        residential_address: residentialAddress,
        ageMonths: 0,
        weightKg: area,
        scale: (area || 0) < 2
          ? 'Smallholder (<2 ha)'
          : (area || 0) <= 5
          ? 'Medium Farm (2-5 ha)'
          : 'Commercial (>5 ha)',
        vaccinationStatus: 'RSBSA Enrolled & PCIC Insured',
        healthStatus: 'Registered (Pending Crop Form)',
        biosecurityScore: 'Georeferenced (GPS Polygon Mapped)',
        registrationDate: new Date().toISOString().split('T')[0],
        lat,
        lng,
        boundaryCoords,
        syncStatus: 'Live Synced',
        commodity: 'Rice',
        pestAdvisoryNotice: 'Routine water and nutrient monitoring advised.',
        ...(initialFarmer ? farmerProfile(initialFarmer) : {})
      });
    }
    setParcelIdSeed(crypto.randomUUID().toUpperCase());
    setParcelIdOverridden(false);
    setRsbsaOverridden(false);
    setRemoteReference('');
    setConfirmDelete(false);
    setError(null);
    setDuplicateRsbsaMatch(null);
    setDuplicateNameMatch(null);
    setNameDuplicateResolution('unresolved');
    setShowNameDuplicateToast(false);
    setUniqueViolationAlert(null);
    setIsSubmitting(false);
    setActiveStep(1);
  }, [editingParcel, defaultBarangay, effectiveDefaultBarangay, initialCoords, isOpen, initialFarmer]);

  useEffect(() => {
    if (reviewScrollRef.current) reviewScrollRef.current.scrollTop = 0;
  }, [activeStep]);

  const residentialBarangay = getDisplayBarangay(
    ((linkedFarmer ? farmerProfile(linkedFarmer).residential_address : draft.residential_address || draft.address) || '')
      .replace(/,\s*Silago,\s*Southern Leyte$/i, '').trim()
  );
  const residentialOptions: readonly string[] = OFFICIAL_15_BARANGAYS;
  const selectedResidentialBarangay = residentialBarangay || linkedFarmer?.barangay || draft.barangay || effectiveDefaultBarangay;
  const rsbsaCode = BARANGAY_RSBSA_CODES[selectedResidentialBarangay as OfficialBarangay];
  const rsbsaPrefix = rsbsaCode ? `08-64-16-${rsbsaCode}-` : '';
  const generateReference = isOpen && !editingParcel && !registerExistingFarm && !rsbsaOverridden && Boolean(rsbsaPrefix);

  useEffect(() => {
    if (!generateReference || !navigator.onLine) return;
    const controller = new AbortController();
    void (async () => {
      const { data, error } = await supabaseClient
        .rpc('registry_silago_rsbsa_highest_sequence', { barangay_code: rsbsaCode })
        .abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]));
      if (!controller.signal.aborted && !error && typeof data === 'number') {
        setRemoteReference(`${rsbsaPrefix}${String(data).padStart(6, '0')}`);
      }
    })();
    return () => controller.abort();
  }, [generateReference, rsbsaCode, rsbsaPrefix, referenceLookupVersion]);

  const generatedReference = useMemo(() => {
    if (!generateReference) return '';
    const references = [...parcels, ...getOfflinePendingFarms()].map(farmerReference);
    references.push(remoteReference);
    const highest = references.reduce((max, reference) =>
      reference.startsWith(rsbsaPrefix) && isRsbsaReference(reference)
        ? Math.max(max, Number(reference.slice(rsbsaPrefix.length)))
        : max, 0);
    return highest < 999999 ? `${rsbsaPrefix}${String(highest + 1).padStart(6, '0')}` : '';
  }, [generateReference, parcels, remoteReference, rsbsaPrefix]);

  const farmBarangay = draft.barangay || effectiveDefaultBarangay;
  const parcelCode = BARANGAY_PARCEL_CODES[farmBarangay as OfficialBarangay];
  const generatedParcelId = parcelIdSeed ? `${parcelPrefix}-${parcelCode}-${parcelIdSeed}` : '';
  const registrationParcelId = editingParcel?.tagNumber || (parcelIdOverridden ? draft.tagNumber?.trim() || '' : generatedParcelId);
  const formData = {
    ...draft,
    ...(linkedFarmer ? farmerProfile(linkedFarmer) : {}),
    contactNumber: draft.contactNumber,
    swineNameOrId: linkedFarmer
      ? farmerReference(linkedFarmer) || 'NO RSBSA'
      : generateReference ? generatedReference : draft.swineNameOrId,
    tagNumber: registrationParcelId
  };

  const selectFarmer = (key: string, existing: boolean) => {
    setRegisterExistingFarm(existing);
    setLinkedKey(key);
    setParcelIdSeed(crypto.randomUUID().toUpperCase());
    setParcelIdOverridden(false);
    setRsbsaOverridden(false);
    setDuplicateNameMatch(null);
    setNameDuplicateResolution('unresolved');
    setShowNameDuplicateToast(false);
    setError(null);
    setDuplicateRsbsaMatch(null);
    setUniqueViolationAlert(null);
    const address = `${farmBarangay}, Silago, Southern Leyte`;
    const profile = farmerProfile(existingFarms.find(parcel => farmerKey(parcel) === key));
    setFormData(previous => ({
      ...previous,
      ...profile,
      address: profile.address || address,
      residential_address: profile.residential_address || address
    }));
  };

  // 1. Real-time Duplicate Check for RSBSA Number (both local state and Supabase query)
  useEffect(() => {
    if (!isOpen) return;
    const inputRsbsa = (formData.swineNameOrId || '').trim();
    if (registerExistingFarm || editingParcel) { setDuplicateRsbsaMatch(null); setIsCheckingRsbsa(false); return; }
    if (!inputRsbsa || inputRsbsa.toUpperCase() === 'NO RSBSA') {
      setDuplicateRsbsaMatch(null);
      setIsCheckingRsbsa(false);
      return;
    }

    // Step A: Immediate check against local list state
    const localMatch = parcels.find((p) => {
      if (editingParcel && (p.tagNumber === editingParcel.tagNumber || p.swineNameOrId === editingParcel.swineNameOrId)) {
        return false;
      }
      return farmerReference(p) === rsbsaReference(inputRsbsa);
    });

    if (localMatch) {
      const name =
        (localMatch.farmerGivenName && localMatch.farmerFamilyName
          ? `${localMatch.farmerGivenName} ${localMatch.farmerFamilyName}`
          : localMatch.raiserName) || 'Existing Farmer';
      setDuplicateRsbsaMatch({ farmerName: name, rsbsa: inputRsbsa });
      return;
    }

    // Check duplicate RSBSA across online DB and offline pending queue
    let isCancelled = false;
    setIsCheckingRsbsa(true);

    const timer = setTimeout(async () => {
      try {
        const dup = await checkDuplicateRsbsa(inputRsbsa, editingParcel?.tagNumber);
        if (isCancelled) return;

        if (dup.isDuplicate) {
          setDuplicateRsbsaMatch({
            farmerName: dup.farmerName || 'Registered Farmer',
            rsbsa: inputRsbsa
          });
        } else {
          setDuplicateRsbsaMatch(null);
        }
      } catch (e) {
        console.warn('Real-time RSBSA duplicate check notice:', e);
      } finally {
        if (!isCancelled) setIsCheckingRsbsa(false);
      }
    }, 200);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, registerExistingFarm, formData.swineNameOrId, parcels, editingParcel]);

  // 2. Strict Real-Time Duplicate Farmer Name Checking & Normalization
  useEffect(() => {
    if (registerExistingFarm || editingParcel) { setDuplicateNameMatch(null); setIsCheckingName(false); return; }
    const fam = (formData.farmerFamilyName || '').trim();
    const giv = (formData.farmerGivenName || '').trim();
    const mid = (formData.farmerMiddleName || '').trim();
    const brgy = (formData.barangay || effectiveDefaultBarangay || '').trim();

    if ((!fam || !giv) && !formData.raiserName) {
      setDuplicateNameMatch(null);
      setNameDuplicateResolution('unresolved');
      setIsCheckingName(false);
      return;
    }

    const normalize = (str: string) =>
      (str || '').toLowerCase().trim().replace(/[,.-]/g, ' ').replace(/\s+/g, ' ');

    // Combine Given Name + Middle Name + Family Name and normalize (trim whitespace, lowercase)
    const combinedInput = [giv, mid, fam].filter(Boolean).join(' ');
    const normalizedInput = normalize(combinedInput) || normalize(formData.raiserName || '');
    const normalizedGivFam = normalize(`${giv} ${fam}`);

    if (normalizedInput.length < 3) {
      setDuplicateNameMatch(null);
      setNameDuplicateResolution('unresolved');
      setIsCheckingName(false);
      return;
    }

    // Step A: Immediate Local state check (parcels list in AppContext)
    const localMatch = parcels.find((p) => {
      if (editingParcel && p.tagNumber === editingParcel.tagNumber) return false;

      // Barangay jurisdiction check
      const pBrgy = (p.barangay || '').trim();
      const isSameBrgy = matchBarangay(pBrgy, brgy) || pBrgy.toLowerCase() === brgy.toLowerCase();
      if (!isSameBrgy) return false;

      // Extract existing farmer's name components
      let pGiv = (p.farmerGivenName || '').trim();
      let pMid = (p.farmerMiddleName || '').trim();
      let pFam = (p.farmerFamilyName || '').trim();
      if (!pGiv && !pFam && p.raiserName) {
        const parsed = parseFarmerName(p.raiserName);
        pGiv = parsed.given;
        pMid = parsed.middle;
        pFam = parsed.family;
      }

      const pCombined = [pGiv, pMid, pFam].filter(Boolean).join(' ');
      const pNormalized = normalize(pCombined) || normalize(p.raiserName || '');
      const pNormalizedGivFam = normalize(`${pGiv} ${pFam}`);

      return (
        pNormalized === normalizedInput ||
        (giv.length >= 2 && fam.length >= 2 && pNormalizedGivFam === normalizedGivFam)
      );
    });

    if (localMatch) {
      const matchName =
        localMatch.farmerGivenName && localMatch.farmerFamilyName
          ? [localMatch.farmerGivenName, localMatch.farmerMiddleName, localMatch.farmerFamilyName].filter(Boolean).join(' ')
          : localMatch.raiserName || 'Existing Farmer';

      setDuplicateNameMatch({
        existingName: matchName,
        barangay: localMatch.barangay || brgy,
        isExactSameRecord: Boolean(
          localMatch.swineNameOrId &&
          formData.swineNameOrId &&
          localMatch.swineNameOrId.trim().toUpperCase() !== 'NO RSBSA' &&
          localMatch.swineNameOrId.trim().toLowerCase() === formData.swineNameOrId.trim().toLowerCase()
        )
      });
      setShowNameDuplicateToast(true);
      return;
    }

    // Step B: Remote Supabase query against 'farms' / 'farmers' table
    let isCancelled = false;
    setIsCheckingName(true);

    const timer = setTimeout(async () => {
      try {
        const { data: dbFarms, error: qErr } = await supabaseClient
          .from('farmers')
          .select('id, farmer_name, barangay, rsbsa_number')
          .ilike('barangay', brgy);

        if (isCancelled) return;

        if (!qErr && Array.isArray(dbFarms) && dbFarms.length > 0) {
          const found = dbFarms.find((row: any) => {
            if (editingParcel) {
              const tag = row.tag_number || row.tagNumber || row.id;
              if (editingParcel.tagNumber === tag) return false;
            }
            let rGiv = (row.given_name || '').trim();
            let rMid = (row.middle_name || '').trim();
            let rFam = (row.family_name || '').trim();
            if (!rGiv && !rFam && row.farmer_name) {
              const parsed = parseFarmerName(row.farmer_name);
              rGiv = parsed.given;
              rMid = parsed.middle;
              rFam = parsed.family;
            }
            const rCombined = [rGiv, rMid, rFam].filter(Boolean).join(' ');
            const rNormalized = normalize(rCombined) || normalize(row.farmer_name || '');
            const rNormalizedGivFam = normalize(`${rGiv} ${rFam}`);

            return (
              rNormalized === normalizedInput ||
              (giv.length >= 2 && fam.length >= 2 && rNormalizedGivFam === normalizedGivFam)
            );
          });

          if (found) {
            const foundAny = found as any;
            const matchName =
              found.farmer_name ||
              [foundAny.given_name, foundAny.middle_name, foundAny.family_name].filter(Boolean).join(' ') ||
              'Existing Farmer';

            setDuplicateNameMatch({
              existingName: matchName,
              barangay: found.barangay || brgy,
              isExactSameRecord: Boolean(
                found.rsbsa_number &&
                formData.swineNameOrId &&
                found.rsbsa_number.trim().toLowerCase() === formData.swineNameOrId.trim().toLowerCase()
              )
            });
            setShowNameDuplicateToast(true);
            return;
          }
        }
        setDuplicateNameMatch(null);
        setNameDuplicateResolution('unresolved');
        setShowNameDuplicateToast(false);
      } catch (err) {
        console.warn('Real-time farmer name query check notice:', err);
      } finally {
        if (!isCancelled) setIsCheckingName(false);
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [
    formData.farmerGivenName,
    formData.farmerMiddleName,
    formData.farmerFamilyName,
    formData.raiserName,
    formData.barangay,
    formData.swineNameOrId,
    parcels,
    editingParcel,
    effectiveDefaultBarangay, registerExistingFarm
  ]);

  // Keep Full Name synchronized cleanly without leaving trailing commas
  const handleNameChange = (field: 'family' | 'given' | 'middle' | 'suffix', val: string) => {
    val = val.toUpperCase();
    setFormData((prev) => {
      const fam = field === 'family' ? val : prev.farmerFamilyName || '';
      const giv = field === 'given' ? val : prev.farmerGivenName || '';
      const mid = field === 'middle' ? val : prev.farmerMiddleName || '';

      const suffix = field === 'suffix' ? val : prev.farmerSuffix || '';

      const famClean = fam.trim().toUpperCase();
      const givenPart = [giv.trim().toUpperCase(), mid.trim().toUpperCase(), suffix.trim()].filter(Boolean).join(' ');
      const combined =
        famClean && givenPart ? `${famClean}, ${givenPart}` : famClean || givenPart;

      return {
        ...prev,
        farmerFamilyName: field === 'family' ? val : prev.farmerFamilyName,
        farmerGivenName: field === 'given' ? val : prev.farmerGivenName,
        farmerMiddleName: field === 'middle' ? val : prev.farmerMiddleName,
        farmerSuffix: suffix,
        raiserName: combined
      };
    });
  };

  // GPS Geolocation Handler
  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setGeoLoading(true);
    setGeoSuccess(false);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setFormData((prev) => ({
          ...prev,
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6))
        }));
        setGeoLoading(false);
        setGeoSuccess(true);
        setTimeout(() => setGeoSuccess(false), 4000);
      },
      (err) => {
        setGeoLoading(false);
        setError(`GPS error: ${err.message}. Defaulting to Silago municipal coordinates.`);
        setFormData((prev) => ({
          ...prev,
          lat: 10.5335,
          lng: 125.162
        }));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Photo upload handler: uploads directly to Supabase Storage 'farm-photos' bucket
  const handlePhotoUpload = async (field: 'photoUrl' | 'fieldPhotoUrl', file: File) => {
    if (!currentUser) return;
    const isField = field === 'fieldPhotoUrl';
    if (isField) setIsUploadingFieldPhoto(true);
    else setIsUploadingPhoto(true);

    try {
      // Instant local object URL preview without heavy Base64 data string
      const previewUrl = URL.createObjectURL(file);
      setFormData((prev) => ({
        ...prev,
        [field]: previewUrl
      }));

      const recordTag = formData.tagNumber || formData.swineNameOrId || 'farm_parcel';
      const cleanTag = recordTag.replace(/[^a-zA-Z0-9_-]/g, '_');
      const publicUrl = await uploadFarmPhoto(file, `${cleanTag}-${isField ? 'field' : 'farmer'}`);

      if (publicUrl) {
        setFormData((prev) => ({
          ...prev,
          [field]: publicUrl
        }));
      }
    } catch (err) {
      console.warn('Direct Supabase photo upload notice:', err);
    } finally {
      if (isField) setIsUploadingFieldPhoto(false);
      else setIsUploadingPhoto(false);
    }
  };

  const validateStep = (step: RegistrationStep): string | null => {
    const rawContact = (formData.contactNumber || '').trim();
    const cleanContact = rawContact.replace(/\D/g, '');
    const targetBrgy = formData.barangay || effectiveDefaultBarangay;

    if (step === 1) {
      if (registerExistingFarm && !linkedFarmer) return 'Select an existing farmer to register a new farm.';
      const reference = rsbsaReference(formData.swineNameOrId);
      if (!editingParcel && !linkedFarmer && reference && reference !== 'NO RSBSA' && !isRsbsaReference(reference)) {
        return 'Enter the RSBSA reference in 00-00-00-000-000000 format.';
      }
      if (
        !linkedFarmer && formSchema.isVisible('reg-family-name') &&
        formSchema.isRequired('reg-family-name') &&
        !formData.farmerFamilyName?.trim()
      ) {
        return `${formSchema.getLabel('reg-family-name', 'Family Name')} is required.`;
      }
      if (
        !linkedFarmer && formSchema.isVisible('reg-given-name') &&
        formSchema.isRequired('reg-given-name') &&
        !formData.farmerGivenName?.trim()
      ) {
        return `${formSchema.getLabel('reg-given-name', 'Given Name')} is required.`;
      }
      if (
        !linkedFarmer && formSchema.isVisible('reg-middle-name') &&
        formSchema.isRequired('reg-middle-name') &&
        !formData.farmerMiddleName?.trim()
      ) {
        return `${formSchema.getLabel('reg-middle-name', 'Middle Name')} is required.`;
      }
      if (!linkedFarmer && formSchema.isVisible('reg-suffix') && formSchema.isRequired('reg-suffix') && !formData.farmerSuffix?.trim()) {
        return `${formSchema.getLabel('reg-suffix', 'Suffix')} is required.`;
      }
      if (!formData.farmerFamilyName?.trim() && !formData.farmerGivenName?.trim() && !formData.raiserName?.trim()) {
        return 'Farmer Name is required (Family Name and Given Name).';
      }
      if (
        formSchema.isVisible('reg-rsbsa') &&
        formSchema.isRequired('reg-rsbsa') &&
        !formData.swineNameOrId?.trim()
      ) {
        return `${formSchema.getLabel('reg-rsbsa', 'RSBSA No. / Reference')} is required.`;
      }
      if (
        formSchema.isVisible('reg-parcel-id') &&
        formSchema.isRequired('reg-parcel-id') &&
        !formData.tagNumber?.trim()
      ) {
        return `${formSchema.getLabel('reg-parcel-id', 'Registration Parcel ID')} is required.`;
      }
      if (
        formSchema.isVisible('reg-contact') &&
        formSchema.isRequired('reg-contact') &&
        !cleanContact
      ) {
        return `${formSchema.getLabel('reg-contact', 'Mobile / Contact No.')} is required.`;
      }
      if (cleanContact && (cleanContact.length !== 11 || !cleanContact.startsWith('09'))) {
        return 'Contact Number must be a valid 11-digit mobile number starting with 09 (e.g. 09XXXXXXXXX).';
      }
      if (
        !linkedFarmer && formSchema.isVisible('reg-birthday') &&
        formSchema.isRequired('reg-birthday') &&
        !formData.birthday
      ) {
        return `${formSchema.getLabel('reg-birthday', 'Date of Birth')} is required.`;
      }
      if (
        formSchema.isVisible('reg-farmer-photo') &&
        formSchema.isRequired('reg-farmer-photo') &&
        !linkedFarmer && !formData.photoUrl
      ) {
        return `${formSchema.getLabel('reg-farmer-photo', 'Farmer ID Photo')} is required.`;
      }
      if (duplicateRsbsaMatch) {
        return `Duplicate Notice: RSBSA No. is already registered under ${duplicateRsbsaMatch.farmerName}.`;
      }
      if (duplicateNameMatch && nameDuplicateResolution !== 'distinct_person') {
        return 'Please confirm the duplicate farmer name notice before proceeding.';
      }
      const step1CustomErr = validateRequiredCustomFields(
        formSchema.getCustomFieldsForSection(sec1Label),
        customValues
      );
      if (step1CustomErr) return step1CustomErr;
    }

    if (step === 2) {
      if (!editingParcel && (!formData.purok?.trim() || !formData.purpose)) {
        return `${nextFarmLabels[0]} requires a sitio and ecosystem.`;
      }
      if (!isUserAuthorizedForBarangay(currentUser, targetBrgy)) {
        return `Validation Error: As an assigned LFT (${currentUser?.name}), you are restricted to registering or managing farm parcels in your assigned barangays: ${assignedBarangays?.join(', ')}. Barangay "${targetBrgy}" is outside your jurisdiction.`;
      }
      if (
        formSchema.isVisible('reg-purok') &&
        formSchema.isRequired('reg-purok') &&
        !formData.purok?.trim()
      ) {
        return `${formSchema.getLabel('reg-purok', 'Purok / Sitio')} is required.`;
      }
      const area = Number(formData.weightKg);
      if (!Number.isFinite(area) || area < 0.05 || area > 100) {
        return 'Farm Area (Hectares) must be between 0.05 and 100 ha.';
      }
      if (!editingParcel || formData.boundaryCoords?.length) {
        if (!parcelAreaHa(formData.boundaryCoords)) {
          return 'Enter the farm area or draw a boundary with at least three distinct, non-collinear vertices.';
        }
        if (!parcelAreaMatches(area, formData.boundaryCoords)) {
          return 'The farm boundary could not match the entered area. Check the GPS coordinates and enter the area again.';
        }
      }
      for (const [index, entry] of extraParcels.entries()) {
        if (!entry.purok.trim() || !entry.ecosystem || !parcelAreaMatches(Number(entry.area), entry.boundary)) {
          return `${nextFarmLabels[index + 1]} requires a sitio, ecosystem, and a boundary that matches its area.`;
        }
      }
      const lat = Number(formData.lat);
      const lng = Number(formData.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0 || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return 'Valid Latitude and Longitude GPS coordinates are required.';
      }
      if (
        formSchema.isVisible('reg-field-photo') &&
        formSchema.isRequired('reg-field-photo') &&
        !formData.fieldPhotoUrl
      ) {
        return `${formSchema.getLabel('reg-field-photo', 'Georeferenced Farm Field Photo')} is required.`;
      }
      const step2CustomErr = validateRequiredCustomFields(
        [
          ...formSchema.getCustomFieldsForSection(sec2Label),
          ...customRegSections.flatMap((sec) => formSchema.getCustomFieldsForSection(sec.label))
        ],
        customValues
      );
      if (step2CustomErr) return step2CustomErr;
    }

    return null;
  };

  const handleNextStep = () => {
    if (geoLoading || isUploadingPhoto || isUploadingFieldPhoto) return;
    setError(null);
    setUniqueViolationAlert(null);
    const stepErr = validateStep(activeStep);
    if (stepErr) {
      setError(stepErr);
      return;
    }
    if (activeStep < 3) {
      setActiveStep((prev) => (prev + 1) as RegistrationStep);
    }
  };

  const handlePrevStep = () => {
    setError(null);
    if (activeStep > 1) {
      setActiveStep((prev) => (prev - 1) as RegistrationStep);
    }
  };

  // 3. Submission handler with Supabase unique constraint (23505) error handling
  const submitRegistration = async () => {
    if (!currentUser || activeStep !== 3 || isSubmitting || isUploadingPhoto || isUploadingFieldPhoto || geoLoading) return;
    setError(null);
    setUniqueViolationAlert(null);

    for (const s of [1, 2] as RegistrationStep[]) {
      const stepErr = validateStep(s);
      if (stepErr) {
        setActiveStep(s);
        setError(stepErr);
        return;
      }
    }

    const rawContact = (formData.contactNumber || '').trim();
    const cleanContact = rawContact.replace(/\D/g, '');
    const targetBrgy = formData.barangay || effectiveDefaultBarangay;

    if (editingParcel && currentUser && currentUser.role !== 'Central Admin' && !isUserAuthorizedForBarangay(currentUser, editingParcel.barangay)) {
      setActiveStep(2);
      setError(
        `Access Denied: This parcel is located in Brgy. ${editingParcel.barangay}. You (${currentUser?.name}) are only authorized to manage parcels in: ${assignedBarangays?.join(', ')}.`
      );
      return;
    }

    const finalRaiserName =
      formData.raiserName ||
      `${formData.farmerFamilyName ? formData.farmerFamilyName.toUpperCase() + ', ' : ''}${
        formData.farmerGivenName || ''
      } ${[formData.farmerMiddleName, formData.farmerSuffix].filter(Boolean).join(' ')}`.trim();

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    const formattedTag = registrationParcelId;

    const mergedCustomValues = mergeCustomFieldValues(
      formSchema.getCustomFieldsForTarget('registration'),
      customValues,
      editingParcel?.customFields || getParcelCustomFields(formattedTag)
    );

    const finalParcel: FarmParcel = {
      ...editingParcel,
      farmLabel: editingParcel ? farmLabel(editingParcel) : nextFarmLabels[0],
      tagNumber: formattedTag,
      swineNameOrId: formData.swineNameOrId || 'NO RSBSA',
      rsbsa_no: formData.swineNameOrId || 'NO RSBSA',
      farmerFamilyName: formData.farmerFamilyName || '',
      farmerGivenName: formData.farmerGivenName || '',
      farmerMiddleName: formData.farmerMiddleName || '',
      farmerSuffix: formData.farmerSuffix?.trim().toUpperCase() || '',
      birthday: formData.birthday || '',
      farmLocation: formData.farmLocation || targetBrgy.toUpperCase(),
      raiserName: finalRaiserName.toUpperCase(),
      barangay: targetBrgy,
      purok: formData.purok || '',
      address: formData.residential_address || formData.address || `${targetBrgy}, Silago, Southern Leyte`,
      residential_address: formData.residential_address || formData.address || `${targetBrgy}, Silago, Southern Leyte`,
      contactNumber: cleanContact,
      breed: formData.breed || '',
      sex: formData.sex || '',
      ageMonths: Number(formData.ageMonths) || 0,
      weightKg: Number(formData.weightKg) || 1.0,
      areaHa: Number(formData.weightKg) || 1.0,
      farm_area_ha: Number(formData.weightKg) || 1.0,
      scale:
        Number(formData.weightKg) < 2
          ? 'Smallholder (<2 ha)'
          : Number(formData.weightKg) <= 5
          ? 'Medium Farm (2-5 ha)'
          : 'Commercial (>5 ha)',
      purpose: formData.purpose || '',
      ecosystem: formData.purpose || '',
      vaccinationStatus: formData.vaccinationStatus || 'RSBSA Enrolled & PCIC Insured',
      healthStatus: formData.healthStatus || 'Registered (Pending Crop Form)',
      biosecurityScore: 'Georeferenced (GPS Polygon Mapped)',
      registrationDate: formData.registrationDate || new Date().toISOString().split('T')[0],
      focalPerson: formData.focalPerson || '',
      lat: Number(formData.lat) || 10.5335,
      lng: Number(formData.lng) || 125.162,
      gps_coordinates: `${Number(formData.lat) || 10.5335}, ${Number(formData.lng) || 125.162}`,
      boundaryCoords: formData.boundaryCoords,
      syncStatus: isOffline ? 'Offline / Pending Sync' : 'Live Synced',
      is_pending_sync: isOffline,
      isPendingSync: isOffline,
      commodity: 'Rice',
      commodity_planted: 'Rice',
      pestAdvisoryNotice: formData.pestAdvisoryNotice || 'Routine monitoring advised.',
      photoUrl: formData.photoUrl,
      photo_url: formData.photoUrl,
      fieldPhotoUrl: formData.fieldPhotoUrl,
      field_photo_url: formData.fieldPhotoUrl,
      customFields: mergedCustomValues
    };

    setIsSubmitting(true);
    try {
      const source = editingParcel || linkedFarmer;
      if (source) {
        if (linkedFarmer) finalParcel.raiserName = source.raiserName || finalParcel.raiserName;
        finalParcel.farmerGroupId = source.farmerGroupId || farmerKey(source);
        finalParcel.registeredFarmerName = source.registeredFarmerName;
      } else {
        const reference = rsbsaReference(finalParcel.swineNameOrId);
        finalParcel.swineNameOrId = finalParcel.rsbsa_no = reference || 'NO RSBSA';
        finalParcel.farmerGroupId = farmerKey(finalParcel);
        const dup = await checkDuplicateRsbsa(reference, finalParcel.tagNumber);
        if (dup.isDuplicate) {
          if (generateReference) setReferenceLookupVersion(version => version + 1);
          setActiveStep(1);
          throw new Error(generateReference
            ? 'This generated reference was taken. Review the reference or enter one manually before retrying.'
            : 'This RSBSA reference already exists. Choose the existing farmer in step 1.');
        }
        if (nameDuplicateResolution !== 'distinct_person') {
          const match = await checkDuplicateFarmerName(
            [finalParcel.farmerGivenName, finalParcel.farmerMiddleName, finalParcel.farmerFamilyName].filter(Boolean).join(' '),
            targetBrgy, finalParcel.tagNumber
          );
          if (match.isDuplicate) throw new Error('A farmer with this name already exists. Choose the existing farmer in step 1.');
        }
      }
      const additional = extraParcels.map((entry, index): FarmParcel => {
        const area = Number(entry.area);
        if (!entry.purok.trim() || !Number.isFinite(area) || area <= 0 ||
            !entry.ecosystem || !entry.boundary || !parcelAreaMatches(area, entry.boundary)) {
          throw new Error(`${nextFarmLabels[index + 1]} requires a sitio, positive area, ecosystem, and at least three distinct boundary vertices.`);
        }
        const lat = entry.lat ?? entry.boundary.reduce((sum, point) => sum + point[0], 0) / entry.boundary.length;
        const lng = entry.lng ?? entry.boundary.reduce((sum, point) => sum + point[1], 0) / entry.boundary.length;
        return {
          ...finalParcel, tagNumber: entry.id, farmLabel: nextFarmLabels[index + 1],
          barangay: entry.barangay, farmLocation: entry.barangay.toUpperCase(), purok: entry.purok.trim(),
          areaHa: area, weightKg: area, farm_area_ha: area, purpose: entry.ecosystem, ecosystem: entry.ecosystem,
          scale: area < 2 ? 'Smallholder (<2 ha)' : area <= 5 ? 'Medium Farm (2-5 ha)' : 'Commercial (>5 ha)',
          boundaryCoords: entry.boundary, lat, lng, gps_coordinates: `${lat}, ${lng}`,
          fieldPhotoUrl: undefined, field_photo_url: undefined
        };
      });
      await onSave(finalParcel, additional);
      saveParcelCustomFields(finalParcel.tagNumber, mergedCustomValues);
      onClose();
    } catch (err: any) {
      console.warn('Submission notice:', err);
      const isUniqueViolation =
        err?.code === '23505' ||
        err?.message?.includes('23505') ||
        err?.message?.toLowerCase().includes('unique') ||
        err?.message?.toLowerCase().includes('duplicate key') ||
        err?.details?.includes('23505');

      if (isUniqueViolation) {
        if (linkedFarmer) void fetchParcels();
        if (generateReference) {
          setReferenceLookupVersion(version => version + 1);
          setActiveStep(1);
        }
        setUniqueViolationAlert(
          err?.message || 'Duplicate farmer or farm parcel.'
        );
      } else {
        setError(err?.message || 'Error saving farm registration. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeStep < 3) handleNextStep();
  };

  const handleDelete = async () => {
    if (editingParcel && onDelete) {
      if (!permissions.canDeleteParcels) {
        setError('Permission Denied: Deleting official farm records is restricted to Central Admin.');
        return;
      }
      setIsSubmitting(true);
      try {
        await onDelete(editingParcel.tagNumber);
        onClose();
      } catch (error) {
        setError(error?.message || 'Unable to delete this parcel.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <div className="bg-white border border-slate-300 rounded-lg w-full max-w-3xl shadow-xl overflow-hidden flex flex-col my-auto max-h-[95vh]">
          <OfficeModalHeader
            title={editingParcel ? 'Edit Rice Farm Registration' : 'Rice Farm Registration Form'}
            subtitle="Municipal Agriculture Office • Southern Leyte"
            onClose={onClose}
          />

          {/* LFT Jurisdiction Warning if editing parcel outside jurisdiction */}
          {isRestrictedForEditing && editingParcel && (
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-2.5 flex items-center gap-2 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Restricted Jurisdiction:</strong> This parcel is located in{' '}
                <strong>Brgy. {editingParcel.barangay}</strong>. Your account ({currentUser?.name})
                is assigned to <strong>{assignedBarangays?.join(', ')}</strong>, so you cannot
                modify or delete this record.
              </span>
            </div>
          )}

          {/* Clean Office Section Tabs */}
          <div className="bg-slate-50 border-b border-slate-200 px-5 flex items-center justify-between gap-4 flex-wrap shrink-0">
            <div className="flex items-center gap-6">
              {REGISTRATION_STEPS.map((item) => {
                const Icon = item.icon;
                const isActive = activeStep === item.step;
                return (
                  <button
                    key={item.step}
                    type="button"
                    disabled={item.step >= activeStep || isSubmitting}
                    aria-current={isActive ? "step" : undefined}
                    onClick={() => {
                      setError(null);
                      setActiveStep(item.step);
                    }}
                    className={`py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
                      isActive
                        ? 'border-blue-700 text-blue-900 font-bold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.step === 1 ? sec1Label : item.step === 2 ? sec2Label : item.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
              Step {activeStep} of {REGISTRATION_STEPS.length}
            </span>
          </div>


          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            {(error || (activeStep === 1 && duplicateRsbsaMatch) || (showNameDuplicateToast && duplicateNameMatch)) && (
              <div className="sticky top-0 z-30 shrink-0 bg-white px-4 py-2 shadow-md" role="alert">
                {error && (
                  <div className="p-3 bg-red-50 border border-red-300 rounded-md flex items-center gap-2 text-xs text-red-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{error}</span>
                  </div>
                )}

                {!error && activeStep === 1 && duplicateRsbsaMatch && (
                  <div className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                    <span>This RSBSA number is registered under <strong>{duplicateRsbsaMatch.farmerName}</strong>. Select that farmer to add a parcel.</span>
                  </div>
                )}

                {/* Full Name & Barangay Duplicate Warning */}
                {showNameDuplicateToast && duplicateNameMatch && (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-md flex items-start justify-between gap-3 text-xs text-amber-950">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div className="leading-snug">
                        <p className="font-semibold text-amber-950 text-xs">
                          Duplicate Name Notice: A farmer named &lsquo;{duplicateNameMatch.existingName}&rsquo; is already registered in Barangay {duplicateNameMatch.barangay}.
                        </p>
                        <p className="text-amber-900 mt-0.5 text-[11px]">
                          Please confirm below whether this is the same person or a distinct farmer.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNameDuplicateToast(false)}
                      className="text-amber-700 hover:text-amber-950 p-1 rounded-md hover:bg-amber-100 transition shrink-0 cursor-pointer"
                      title="Close notice"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
            <div ref={reviewScrollRef} className="isolate min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-100/70 p-4 sm:p-5">
              {activeStep === 1 && editingParcel && <OfficeRegistryVerification key={editingParcel.tagNumber} parcel={editingParcel} />}
              {activeStep === 1 && !editingParcel && (
                <div className="space-y-2">
                  <label className={OFFICE_LABEL_CLASS} htmlFor={`${suffixId}-farmer-mode`}>Farmer record</label>
                  <select id={`${suffixId}-farmer-mode`} className={OFFICE_SELECT_CLASS}
                    value={registerExistingFarm ? 'existing' : 'new'} disabled={isUploadingPhoto}
                    onChange={event => selectFarmer('', event.target.value === 'existing')}>
                    <option value="new">Register New Farmer</option>
                    <option value="existing">Register New Farm (Existing Farmer)</option>
                  </select>
                  {registerExistingFarm && (
                    <FarmerCombobox parcels={existingFarms} value={linkedKey} label="Existing Farmer"
                      registrationLabels
                      onChange={key => { if (key !== linkedKey) selectFarmer(key, true); }} />
                  )}
                  {linkedFarmer && <span className="block text-xs font-semibold text-emerald-800">Adding {nextFarmLabels[0]}</span>}
                </div>
              )}
              {/* ========================================================
                  SECTION 1: FARMER & RSBSA IDENTIFICATION
                  ======================================================== */}
              {activeStep === 1 && (!registerExistingFarm || linkedFarmer) && (
                <OfficeSectionCard title={sec1Label}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {/* RSBSA Reference Number */}
                    {formSchema.isVisible('reg-rsbsa') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-rsbsa') }} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-rsbsa', 'RSBSA No. / Reference')}{' '}
                            {formSchema.isRequired('reg-rsbsa') && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          {isCheckingRsbsa && (
                            <span className="text-[10px] text-emerald-700 inline-flex items-center gap-1 font-medium">
                              <Loader2 className="w-3 h-3 animate-spin" /> Checking...
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          required={formSchema.isRequired('reg-rsbsa')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.swineNameOrId || ''}
                          onChange={(e) => {
                            setRsbsaOverridden(true);
                            setFormData(previous => ({ ...previous, swineNameOrId: e.target.value }));
                          }}
                          placeholder={formSchema.getPlaceholder(
                            'reg-rsbsa',
                            'e.g. 08-64-16-002-000061 or NO RSBSA'
                          )}
                          className={`${OFFICE_INPUT_CLASS} font-mono font-semibold ${
                            duplicateRsbsaMatch
                              ? 'border-red-500 text-red-900 bg-red-50/50 focus:border-red-600 focus:ring-red-600'
                              : ''
                          }`}
                        />

                      </div>
                    )}

                    {/* Parcel ID (Unique Tag) */}
                    {formSchema.isVisible('reg-parcel-id') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-parcel-id') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-parcel-id', 'Registration Parcel ID')}{' '}
                          {formSchema.isRequired('reg-parcel-id') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={formSchema.isRequired('reg-parcel-id')}
                          value={formData.tagNumber || ''}
                          readOnly={Boolean(editingParcel || linkedFarmer)}
                          onChange={(e) => {
                            setParcelIdOverridden(true);
                            setFormData({ ...draft, tagNumber: e.target.value });
                          }}
                          placeholder={formSchema.getPlaceholder('reg-parcel-id', `e.g. ${parcelPrefix}-POB1-101`)}
                          className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                        />
                      </div>
                    )}

                    {/* Contact Number */}
                    {formSchema.isVisible('reg-contact') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-contact') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-contact', 'Mobile / Contact No.')}{' '}
                          {formSchema.isRequired('reg-contact') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required={formSchema.isRequired('reg-contact')}
                          value={formData.contactNumber || ''}
                          onKeyDown={(e) => {
                            if (
                              !/[0-9]/.test(e.key) &&
                              ![
                                'Backspace',
                                'Delete',
                                'ArrowLeft',
                                'ArrowRight',
                                'Tab',
                                'Enter'
                              ].includes(e.key) &&
                              !(e.ctrlKey || e.metaKey)
                            ) {
                              e.preventDefault();
                            }
                          }}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                            setFormData({ ...draft, contactNumber: digits });
                          }}
                          maxLength={11}
                          placeholder={formSchema.getPlaceholder('reg-contact', '09XXXXXXXXX')}
                          className={`${OFFICE_INPUT_CLASS} font-mono`}
                        />
                      </div>
                    )}
                  </div>

                  {/* Farmer Names (Family Name, Given Name, Middle Name) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {formSchema.isVisible('reg-family-name') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-family-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-family-name', 'Family Name')}{' '}
                          {formSchema.isRequired('reg-family-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={!linkedFarmer && formSchema.isRequired('reg-family-name')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.farmerFamilyName || ''}
                          onChange={(e) => handleNameChange('family', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-family-name', 'e.g. ALAS')}
                          className={`${OFFICE_INPUT_CLASS} font-semibold uppercase`}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-given-name') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-given-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-given-name', 'Given Name')}{' '}
                          {formSchema.isRequired('reg-given-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={!linkedFarmer && formSchema.isRequired('reg-given-name')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.farmerGivenName || ''}
                          onChange={(e) => handleNameChange('given', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-given-name', 'e.g. MARIO')}
                          className={`${OFFICE_INPUT_CLASS} font-semibold uppercase`}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-middle-name') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-middle-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-middle-name', 'Middle Name')}{' '}
                          {formSchema.isRequired('reg-middle-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={!linkedFarmer && formSchema.isRequired('reg-middle-name')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.farmerMiddleName || ''}
                          onChange={(e) => handleNameChange('middle', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-middle-name', 'e.g. CABUG-OS')}
                          className={`${OFFICE_INPUT_CLASS} uppercase`}
                        />
                      </div>
                    )}
                    {formSchema.isVisible('reg-suffix') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-suffix') }} className="space-y-1">
                        <label htmlFor={suffixId} className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-suffix', 'Suffix')}{' '}
                          {formSchema.isRequired('reg-suffix') && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          id={suffixId}
                          type="text"
                          list={`${suffixId}-options`}
                          maxLength={24}
                          required={!linkedFarmer && formSchema.isRequired('reg-suffix')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.farmerSuffix || ''}
                          onChange={(e) => handleNameChange('suffix', e.target.value.replace(/,/g, ''))}
                          placeholder={formSchema.getPlaceholder('reg-suffix', 'None')}
                          className={`${OFFICE_INPUT_CLASS} uppercase`}
                        />
                        <datalist id={`${suffixId}-options`}>
                          {['JR.', 'SR.', 'II', 'III', 'IV'].map((suffix) => <option key={suffix} value={suffix} />)}
                        </datalist>
                      </div>
                    )}
                  </div>

                  {/* Real-Time Name Duplicate Resolution */}
                  {duplicateNameMatch && (
                    <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-md space-y-2.5 text-xs">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 flex-1">
                          <h4 className="font-bold text-amber-950 uppercase tracking-wide">
                            Duplicate Name Verification
                          </h4>
                          <p className="text-amber-900">
                            A farmer named <strong className="underline">&ldquo;{duplicateNameMatch.existingName}&rdquo;</strong> is already registered in Barangay{' '}
                            <strong className="underline">{duplicateNameMatch.barangay}</strong>.
                          </p>
                        </div>
                      </div>

                      <div className="bg-white p-3 rounded-md border border-amber-200 space-y-2">
                        <p className="font-semibold text-slate-800">
                          Is this the same person or a distinct farmer with the same name?
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setNameDuplicateResolution('same_person')}
                            className={`p-2 rounded-md border text-left transition cursor-pointer ${
                              nameDuplicateResolution === 'same_person'
                                ? 'bg-red-50 border-red-500 text-red-900 font-semibold'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="font-bold block">Same Person</span>
                            <span className="text-[11px] text-slate-500 block">
                              Duplicate record (block saving)
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setNameDuplicateResolution('distinct_person')}
                            className={`p-2 rounded-md border text-left transition cursor-pointer ${
                              nameDuplicateResolution === 'distinct_person'
                                ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-semibold'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="font-bold block">Distinct Farmer</span>
                            <span className="text-[11px] text-slate-500 block">
                              Different individual with matching name
                            </span>
                          </button>
                        </div>

                        {nameDuplicateResolution === 'same_person' && (
                          <p className="text-[11px] font-semibold text-red-700 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Saving is blocked to prevent duplicate registration.
                          </p>
                        )}
                        {nameDuplicateResolution === 'distinct_person' && (
                          <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Confirmed as distinct farmer. You may proceed.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Birthday & Residential Address */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {formSchema.isVisible('reg-birthday') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-birthday') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-birthday', 'Date of Birth')}{' '}
                          {formSchema.isRequired('reg-birthday') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="date"
                          required={!linkedFarmer && formSchema.isRequired('reg-birthday')}
                          readOnly={Boolean(linkedFarmer)}
                          value={formData.birthday || ''}
                          onChange={(e) => setFormData({ ...draft, birthday: e.target.value })}
                          className={OFFICE_INPUT_CLASS}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-res-barangay') && (
                      <div style={{ order: formSchema.getFieldOrder('reg-res-barangay') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-res-barangay', 'Residential Barangay')}{' '}
                          {formSchema.isRequired('reg-res-barangay') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <select
                          value={selectedResidentialBarangay}
                          disabled={Boolean(linkedFarmer)}
                          onChange={(e) => {
                            const chosenRes = e.target.value;
                            setFormData((prev) => ({
                              ...prev,
                              address: `${chosenRes}, Silago, Southern Leyte`,
                              residential_address: `${chosenRes}, Silago, Southern Leyte`
                            }));
                          }}
                          className={OFFICE_SELECT_CLASS}
                        >
                          {!residentialOptions.includes(selectedResidentialBarangay) && (
                            <option value={selectedResidentialBarangay}>{selectedResidentialBarangay}</option>
                          )}
                          {getBarangayClassifications(barangayProfiles).filter((zone) =>
                            OFFICIAL_15_BARANGAYS.some((name) => getBarangayZone(name, barangayProfiles) === zone)
                          ).map((zone) => (
                            <optgroup key={zone} label={zone}>
                              {OFFICIAL_15_BARANGAYS.filter((b) => getBarangayZone(b, barangayProfiles) === zone).map((b) => (
                                <option key={b} value={b}>{getBarangayLabel(b, barangayProfiles)}</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className={OFFICE_LABEL_CLASS}>Municipality &amp; Province</label>
                      <input
                        type="text"
                        disabled
                        value="Silago, Southern Leyte"
                        className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-md text-xs text-slate-600 cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {formSchema.isVisible('reg-farmer-photo') && (
                    <fieldset disabled={Boolean(linkedFarmer)}>
                      <OfficePhotoField
                        label={`${formSchema.getLabel('reg-farmer-photo', 'Farmer ID Photo (1x1 / 2x2 Optional)')}${formSchema.isRequired('reg-farmer-photo') ? ' *' : ''}`}
                        uploadButtonLabel="Upload ID Photo"
                        urlPlaceholder="Or paste direct image URL (https://...)"
                        altText="Farmer Profile"
                        fallbackType="farmer"
                        value={formData.photoUrl}
                        isUploading={isUploadingPhoto}
                        previewRounded="circle"
                        fallbackIcon={<User className="w-5 h-5 text-slate-400" />}
                        onUploadFile={(file) => handlePhotoUpload('photoUrl', file)}
                        onChangeUrl={(url) => setFormData({ ...draft, photoUrl: url })}
                        onRemove={() => setFormData({ ...draft, photoUrl: undefined })}
                      />
                    </fieldset>
                  )}

                  <OfficeCustomFieldsGrid
                    fields={formSchema.getCustomFieldsForSection(sec1Label)}
                    values={customValues}
                    onChange={(fieldId, value) =>
                      setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                    }
                  />
                </OfficeSectionCard>
              )}

              {/* ========================================================
                  SECTION 2: FARM LOCATION & GPS
                  ======================================================== */}
              {activeStep === 2 && (
                <>
                  <OfficeSectionCard
                    title={sec2Label}
                    rightContent={
                      <button
                        type="button"
                        onClick={handleGetLocation}
                        disabled={geoLoading}
                        className={`px-3 py-1 rounded-md text-[11px] font-semibold transition inline-flex items-center gap-1.5 cursor-pointer border ${
                          geoSuccess
                            ? 'bg-emerald-800 border-emerald-800 text-white'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        <Navigation className={`w-3 h-3 ${geoLoading ? 'animate-spin' : ''}`} />
                        <span>
                          {geoLoading
                            ? 'Acquiring GPS...'
                            : geoSuccess
                            ? 'GPS Locked ✓'
                            : 'Auto-Detect GPS'}
                        </span>
                      </button>
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <p className="sm:col-span-4 text-sm font-semibold">Farm Parcel Number · {editingParcel ? farmLabel(editingParcel) : nextFarmLabels[0]}</p>
                      <label className="space-y-1 sm:col-span-2">
                        <span className={OFFICE_LABEL_CLASS}>Ecosystem</span>
                        <select aria-label="Ecosystem" className={OFFICE_SELECT_CLASS} value={formData.purpose || ''}
                          onChange={event => setFormData(data => ({ ...data, purpose: event.target.value, ecosystem: event.target.value }))}>
                          <option value="">Select ecosystem</option>
                          {formData.purpose && !['Irrigated', 'Rainfed'].includes(formData.purpose) &&
                            <option>{formData.purpose}</option>}
                          <option>Irrigated</option><option>Rainfed</option>
                        </select>
                      </label>
                      {/* Farm Barangay - RESTRICTED TO LFT ASSIGNED JURISDICTION */}
                      {(!editingParcel || formSchema.isVisible('reg-farm-barangay')) && (
                        <div style={{ order: formSchema.getFieldOrder('reg-farm-barangay') }} className="space-y-1 sm:col-span-2">
                          <div className="flex items-center justify-between gap-2">
                            <label className={OFFICE_LABEL_CLASS}>
                              {formSchema.getLabel('reg-farm-barangay', 'Farm Location Barangay')}{' '}
                              {formSchema.isRequired('reg-farm-barangay') && (
                                <span className="text-red-600">*</span>
                              )}
                            </label>
                            {assignedBarangays && (
                              <span className="text-[10px] font-semibold text-emerald-800">
                                LFT Assigned ({assignedBarangays.length})
                              </span>
                            )}
                          </div>
                          <select
                            value={getDisplayBarangay(formData.barangay || effectiveDefaultBarangay)}
                            disabled={isRestrictedForEditing}
                            onChange={(e) => {
                              const newBrgy = e.target.value;
                              setFormData({
                                ...draft,
                                barangay: newBrgy,
                                farmLocation: newBrgy.toUpperCase()
                              });
                            }}
                            className={OFFICE_SELECT_CLASS}
                          >
                            {getBarangayClassifications(barangayProfiles).filter((zone) =>
                              availableBarangays.some(({ name }) => getBarangayZone(name, barangayProfiles) === zone)
                            ).map((zone) => (
                            <optgroup key={zone} label={zone}>
                              {availableBarangays.filter((b) => getBarangayZone(b.name, barangayProfiles) === zone).map((b) => (
                                <option key={b.name} value={b.name}>{getBarangayLabel(b.name, barangayProfiles)}</option>
                              ))}
                            </optgroup>
                          ))}
                          </select>
                        </div>
                      )}

                      {/* Purok / Sitio */}
                      {(!editingParcel || formSchema.isVisible('reg-purok')) && (
                        <div style={{ order: formSchema.getFieldOrder('reg-purok') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-purok', 'Purok / Sitio')}{' '}
                            {formSchema.isRequired('reg-purok') && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="text"
                            required={formSchema.isRequired('reg-purok')}
                            value={formData.purok || ''}
                            onChange={(e) => setFormData({ ...draft, purok: e.target.value })}
                            placeholder={formSchema.getPlaceholder('reg-purok', 'e.g. Purok Riverside')}
                            className={OFFICE_INPUT_CLASS}
                          />
                        </div>
                      )}

                      {/* Farm Area in Hectares */}
                      {formSchema.isVisible('reg-area') && (
                        <div style={{ order: formSchema.getFieldOrder('reg-area') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-area', 'Farm Area (Hectares)')}{' '}
                            {formSchema.isRequired('reg-area') && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0.05}
                            max={100}
                            required={formSchema.isRequired('reg-area')}
                            value={formData.weightKg ?? ''}
                            onChange={(event) => {
                              const area = event.target.valueAsNumber;
                              setError(null);
                              setFormData(previous => ({
                                ...previous,
                                weightKg: Number.isFinite(area) ? area : undefined,
                                boundaryCoords: resizeParcelBoundary(
                                  area, [Number(previous.lat), Number(previous.lng)], previous.boundaryCoords
                                ) ?? previous.boundaryCoords
                              }));
                            }}
                            placeholder={formSchema.getPlaceholder('reg-area', 'e.g. 1.25')}
                            className={`${OFFICE_INPUT_CLASS} font-semibold`}
                          />
                        </div>
                      )}
                    </div>

                    {/* GPS Boundary Polygon Indicator if captured from MapView */}
                    {formData.boundaryCoords && parcelAreaHa(formData.boundaryCoords) > 0 && (
                      <div className="p-3 bg-slate-50 border border-slate-300 rounded-md flex items-center justify-between gap-3 text-xs" aria-live="polite">
                        <div className="flex items-center gap-2.5 text-slate-800">
                          <PenTool className="w-4 h-4 text-emerald-700 shrink-0" />
                          <div>
                            <span className="font-bold block text-slate-900 text-xs">
                              GIS Polygon Boundary Captured
                            </span>
                            <span className="text-[11px] text-slate-600">
                              {formData.boundaryCoords.length} vertices digitized &bull; Area:{' '}
                              <strong className="text-emerald-800">{Number(parcelAreaHa(formData.boundaryCoords).toFixed(6))} ha</strong>
                            </span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-800 text-white font-semibold text-[10px] uppercase tracking-wider shrink-0">
                          GPS Mapped
                        </span>
                      </div>
                    )}

                    {/* GPS Coordinates */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {formSchema.isVisible('reg-lat') && (
                        <div style={{ order: formSchema.getFieldOrder('reg-lat') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-lat', 'Latitude')}{' '}
                            {formSchema.isRequired('reg-lat') && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            required={formSchema.isRequired('reg-lat')}
                            value={formData.lat || ''}
                            onChange={(e) => setFormData({ ...draft, lat: Number(e.target.value) })}
                            placeholder={formSchema.getPlaceholder('reg-lat', '10.5335')}
                            className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                          />
                        </div>
                      )}

                      {formSchema.isVisible('reg-lng') && (
                        <div style={{ order: formSchema.getFieldOrder('reg-lng') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-lng', 'Longitude')}{' '}
                            {formSchema.isRequired('reg-lng') && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            required={formSchema.isRequired('reg-lng')}
                            value={formData.lng || ''}
                            onChange={(e) => setFormData({ ...draft, lng: Number(e.target.value) })}
                            placeholder={formSchema.getPlaceholder('reg-lng', '125.1620')}
                            className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                          />
                        </div>
                      )}
                    </div>

                    <RegistrationLocationMap
                      latitude={formData.lat}
                      longitude={formData.lng}
                      onPick={(lat, lng) => {
                        setGeoSuccess(false);
                        setFormData((prev) => ({ ...prev, lat, lng }));
                      }}
                      disabled={geoLoading}
                      boundary={formData.boundaryCoords}
                      onBoundaryChange={(boundaryCoords) => {
                        setError(null);
                        setFormData(previous => ({
                          ...previous,
                          boundaryCoords,
                          weightKg: Number(parcelAreaHa(boundaryCoords).toFixed(6)) || undefined
                        }));
                      }}
                    />

                    {formSchema.isVisible('reg-field-photo') && (
                      <OfficePhotoField
                        label={`${formSchema.getLabel('reg-field-photo', 'Georeferenced Farm Field Photo (Optional)')}${formSchema.isRequired('reg-field-photo') ? ' *' : ''}`}
                        uploadButtonLabel="Upload Field Photo"
                        urlPlaceholder="Or paste direct field image URL (https://...)"
                        altText="Farm Field"
                        fallbackType="field"
                        value={formData.fieldPhotoUrl}
                        isUploading={isUploadingFieldPhoto}
                        previewRounded="square"
                        fallbackIcon={<ImageIcon className="w-5 h-5 text-slate-400" />}
                        onUploadFile={(file) => handlePhotoUpload('fieldPhotoUrl', file)}
                        onChangeUrl={(url) => setFormData({ ...draft, fieldPhotoUrl: url })}
                        onRemove={() => setFormData({ ...draft, fieldPhotoUrl: undefined })}
                      />
                    )}

                    <OfficeCustomFieldsGrid
                      fields={formSchema.getCustomFieldsForSection(sec2Label)}
                      values={customValues}
                      onChange={(fieldId, value) =>
                        setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                      }
                    />
                  </OfficeSectionCard>

                  {!editingParcel && (
                    <div className="space-y-3">
                      {extraParcels.map((entry, index) => {
                        const update = (fields: Partial<typeof entry>) => setExtraParcels(before => before.map(item =>
                          item.id === entry.id ? { ...item, ...fields } : item
                        ));
                        return <OfficeSectionCard key={entry.id} title={nextFarmLabels[index + 1]}>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label>Barangay<select aria-label="Barangay" className={OFFICE_SELECT_CLASS} value={entry.barangay} onChange={e => update({ barangay: e.target.value })}>
                              {availableBarangays.map(b => <option key={b.name}>{b.name}</option>)}
                            </select></label>
                            <label>Sitio<input aria-label="Sitio" className={OFFICE_INPUT_CLASS} value={entry.purok} onChange={e => update({ purok: e.target.value })} /></label>
                            <label>Area (ha)<input aria-label="Area (ha)" className={OFFICE_INPUT_CLASS} type="number" min="0.0001" step="any" value={entry.area} onChange={event => {
                              const area = event.target.value;
                              update({
                                area,
                                boundary: resizeParcelBoundary(
                                  Number(area), [Number(entry.lat), Number(entry.lng)], entry.boundary
                                ) ?? entry.boundary
                              });
                            }} /></label>
                            <label>Ecosystem<select aria-label="Ecosystem" className={OFFICE_SELECT_CLASS} value={entry.ecosystem} onChange={e => update({ ecosystem: e.target.value })}>
                              <option>Irrigated</option><option>Rainfed</option>
                            </select></label>
                          </div>
                          <RegistrationLocationMap latitude={entry.lat} longitude={entry.lng} boundary={entry.boundary} disabled={false}
                            onPick={(lat, lng) => update({
                              lat, lng,
                              boundary: entry.boundary?.length ? entry.boundary : resizeParcelBoundary(Number(entry.area), [lat, lng])
                            })}
                            onBoundaryChange={boundary => {
                              const area = Number(parcelAreaHa(boundary).toFixed(6));
                              update({ boundary, area: area ? String(area) : '' });
                            }} />
                          <button type="button" className="text-sm font-semibold text-red-700" onClick={() =>
                            setExtraParcels(before => before.filter(item => item.id !== entry.id))}>Remove {nextFarmLabels[index + 1]}</button>
                        </OfficeSectionCard>;
                      })}
                      <button type="button" className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-800"
                        onClick={() => setExtraParcels(before => [...before, {
                          id: `${parcelPrefix}-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
                          barangay: formData.barangay || effectiveDefaultBarangay, purok: '', area: '', ecosystem: 'Irrigated'
                        }])}>+ Add Another Farm Parcel</button>
                    </div>
                  )}

                  {customRegSections.map((sec) => {
                    const secFields = formSchema.getCustomFieldsForSection(sec.label);
                    if (secFields.length === 0) return null;
                    return (
                      <OfficeSectionCard key={sec.id} title={sec.label}>
                        <OfficeCustomFieldsGrid
                          fields={secFields}
                          values={customValues}
                          onChange={(fieldId, value) =>
                            setCustomValues((prev) => ({ ...prev, [fieldId]: value }))
                          }
                        />
                      </OfficeSectionCard>
                    );
                  })}
                </>
              )}
              {activeStep === 3 && (
                <>
                  <p className="text-sm text-slate-700">Review {editingParcel ? farmLabel(editingParcel) : nextFarmLabels.join(", ")} before saving.</p>
                  {extraParcels.length > 0 && <ul className="space-y-1 text-sm text-slate-700" aria-label="Additional parcels">
                    {extraParcels.map((entry, index) => <li key={entry.id}>
                      <strong>{nextFarmLabels[index + 1]}</strong> · {entry.purok}, {entry.barangay} · {entry.area} ha · {entry.ecosystem} · {entry.boundary?.length || 0} vertices
                    </li>)}
                  </ul>}
                  {[
                    {
                      title: sec1Label,
                      fields: [
                        ['reg-rsbsa', 'RSBSA No. / Reference', formData.swineNameOrId || 'NO RSBSA'],
                        ['reg-parcel-id', 'Registration Parcel ID', registrationParcelId],
                        ['reg-family-name', 'Family Name', formData.farmerFamilyName],
                        ['reg-given-name', 'Given Name', formData.farmerGivenName],
                        ['reg-middle-name', 'Middle Name', formData.farmerMiddleName],
                        ['reg-suffix', 'Suffix', formData.farmerSuffix || 'NONE'],
                        ['reg-contact', 'Mobile / Contact No.', formData.contactNumber],
                        ['reg-birthday', 'Date of Birth', formData.birthday],
                        ['reg-res-barangay', 'Residential Barangay', getBarangayLabel(selectedResidentialBarangay, barangayProfiles)],
                        ['', 'Municipality & Province', 'Silago, Southern Leyte']
                      ],
                      photo: formData.photoUrl,
                      photoLabel: formSchema.isVisible('reg-farmer-photo') ? 'Farmer ID Photo' : ''
                    },
                    {
                      title: sec2Label,
                      fields: [
                        ['reg-farm-barangay', 'Farm Location Barangay', `${getBarangayLabel(formData.barangay || effectiveDefaultBarangay, barangayProfiles)} (${getBarangayZone(formData.barangay || effectiveDefaultBarangay, barangayProfiles)})`],
                        ['reg-purok', 'Purok / Sitio', formData.purok],
                        ['reg-area', 'Farm Area (Hectares)', formData.weightKg],
                        ['reg-lat', 'Latitude', formData.lat],
                        ['reg-lng', 'Longitude', formData.lng],
                        ['', 'GIS boundary vertices', formData.boundaryCoords?.length]
                      ],
                      photo: formData.fieldPhotoUrl,
                      photoLabel: formSchema.isVisible('reg-field-photo') ? 'Farm Field Photo' : ''
                    },
                    ...customRegSections.map((section) => ({ title: section.label, fields: [], photo: undefined, photoLabel: '' }))
                  ].map(({ title, fields, photo, photoLabel }) => (
                    <OfficeSectionCard key={title} title={title}>
                      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {fields.filter(([id]) => !id || formSchema.isVisible(String(id))).map(([id, label, value]) => (
                          <div key={label}>
                            <dt className={OFFICE_LABEL_CLASS}>{id ? formSchema.getLabel(String(id), String(label)) : label}</dt>
                            <dd className="break-words text-sm text-slate-900">{value === '' || value == null ? '—' : value}</dd>
                          </div>
                        ))}
                        {formSchema.getCustomFieldsForSection(title).map((field) => (
                          <div key={field.id}>
                            <dt className={OFFICE_LABEL_CLASS}>{field.name}</dt>
                            <dd className="break-words text-sm text-slate-900">{customValues[field.id] || '—'}</dd>
                          </div>
                        ))}
                      </dl>
                      {photoLabel && (
                        <figure className="mt-3">
                          <figcaption className={OFFICE_LABEL_CLASS}>{photoLabel}</figcaption>
                          {photo
                            ? <SafeImage src={photo} alt={photoLabel} className="mt-1 h-28 rounded object-cover" />
                            : <p className="text-sm text-slate-600">No photo provided</p>}
                        </figure>
                      )}
                    </OfficeSectionCard>
                  ))}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <div className="flex items-center gap-2">
                {permissions.canDeleteParcels && editingParcel && onDelete && (
                  <>
                    {confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDelete}
                          className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-md text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        disabled={isRestrictedForEditing}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 border border-transparent ${
                          isRestrictedForEditing
                            ? 'text-slate-400 cursor-not-allowed'
                            : 'text-red-700 hover:bg-red-50 hover:border-red-200 cursor-pointer'
                        }`}
                        title={
                          isRestrictedForEditing
                            ? 'Restricted: Cannot delete parcels outside your assigned barangays'
                            : undefined
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Parcel</span>
                      </button>
                    )}
                  </>
                )}
                <span className="text-[11px] font-medium text-slate-600 hidden sm:inline">
                  Step {activeStep} of {REGISTRATION_STEPS.length}
                </span>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 rounded-md text-xs font-semibold border border-slate-300 transition cursor-pointer"
                >
                  Cancel
                </button>

                {activeStep > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 rounded-md text-xs font-semibold border border-slate-300 transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{activeStep === 3 ? 'Back / Edit' : 'Previous'}</span>
                  </button>
                )}

                {activeStep < 3 ? (
                  <button
                    type="submit"
                    disabled={
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person')
                    }
                    className={`px-4 py-2 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person')
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : 'bg-blue-700 hover:bg-blue-800 text-white cursor-pointer'
                    }`}
                  >
                    <span>Next: {REGISTRATION_STEPS[activeStep].shortLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submitRegistration}
                    disabled={
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person') ||
                      isSubmitting || isUploadingPhoto || isUploadingFieldPhoto || geoLoading
                    }
                    className={`px-4 py-2 rounded-md text-xs font-semibold transition flex items-center gap-2 ${
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person') ||
                      isSubmitting || isUploadingPhoto || isUploadingFieldPhoto || geoLoading
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : 'bg-blue-700 hover:bg-blue-800 text-white cursor-pointer'
                    }`}
                    title={
                      duplicateRsbsaMatch
                        ? `Duplicate Notice: RSBSA No. is already registered under ${duplicateRsbsaMatch.farmerName}.`
                        : duplicateNameMatch && nameDuplicateResolution === 'same_person'
                        ? `Blocked: Duplicate record under ${duplicateNameMatch.existingName}`
                        : duplicateNameMatch && nameDuplicateResolution === 'unresolved'
                        ? 'Please confirm the duplicate farmer name verification notice first'
                        : isRestrictedForEditing
                        ? 'Restricted: You are only authorized to manage parcels in your assigned barangays'
                        : undefined
                    }
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {editingParcel ? 'Confirm & Save Changes' : 'Confirm & Register Farmer & Farm'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Supabase 23505 Unique Violation Notice Dialog */}
      {uniqueViolationAlert && (
        <div role="alertdialog" aria-modal="true" aria-label="Duplicate record blocked" className="fixed inset-0 z-[9999] bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white border border-red-400 rounded-lg w-full max-w-md shadow-2xl p-5 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Duplicate Record Blocked
              </h3>
              <div className="text-xs text-red-900 leading-relaxed bg-red-50 p-3.5 rounded-md border border-red-200">
                {uniqueViolationAlert}
              </div>
            </div>
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                onClick={() => setUniqueViolationAlert(null)}
                className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white rounded-md text-xs font-semibold transition cursor-pointer"
              >
                Acknowledge &amp; Review Masterlist
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
