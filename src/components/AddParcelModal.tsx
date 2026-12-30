import { OfficeRegistryVerification } from './OfficeRegistryVerification';
import { newLocalReference, displayFarmerReference, formatRsbsaInput, boundaryKey, farmerKey, farmLabel, groupFarmerParcels, isRsbsaReference, rsbsaReference } from '../data/officeRegistry';
import React, { useState, useEffect, useId, useMemo, useRef } from 'react';
import { gpsAccuracyText, gpsProblems } from '../data/gpsCheck';
import { barangayAt } from '../data/barangayAt';
import { FarmParcel } from '../types';
import {
  BARANGAYS,
  BARANGAY_PARCEL_CODES,
  OfficialBarangay,
  OFFICIAL_15_BARANGAYS,
  getBarangayZone, getBarangayClassifications,
  getBarangayLabel,
  getDisplayBarangay,
  getUserAssignedBarangays,
  isUserAuthorizedForBarangay,
  matchBarangay
} from '../data/barangays';
import { RegistrationLocationMap, type OtherFarm } from './RegistrationLocationMap';
import { linesCross, sizeTo } from '../data/farmShape';
import { SafeImage } from './SafeImage';
import { useApp } from '../context/AppContext';
import { sharesLand } from '../data/landOverlap';
import { samePerson } from '../data/samePerson';
import { uploadFarmPhoto, supabaseClient, parseFarmerName, checkDuplicateRsbsa, checkDuplicateFarmerName } from '../utils/supabaseClient';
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
  editingParcel?: FarmParcel | null;
  initialCoords?: {
    lat: number;
    lng: number;
    boundaryCoords?: [number, number][];
    areaHa?: number;
    barangay?: string;
  } | null;
  defaultBarangay?: string;
  existingTag?: string;
  onDelete?: (tagNumber: string) => Promise<void> | void;
}

export const AddParcelModal: React.FC<AddParcelModalProps> = ({
  isOpen,
  onClose,
  onSave,
  editingParcel,
  initialCoords,
  defaultBarangay,
  existingTag,
  onDelete
}) => {
  const {
    currentUser,
    barangayProfiles,
    permissions,
    registryPreferences,
    parcels
  } = useApp();

  const [linkedTag, setLinkedTag] = useState('');
  const [extraParcels, setExtraParcels] = useState<Array<{
    id: string; barangay: string; purok: string; area: string; ecosystem: string;
    lat?: number; lng?: number; boundary?: [number, number][];
  }>>([]);
  const [farmerMode, setFarmerMode] = useState<'new' | 'existing'>('new');
  const [farmerSearch, setFarmerSearch] = useState('');
  const accessible = useMemo(() => parcels.filter(p => isUserAuthorizedForBarangay(currentUser,p.barangay)), [parcels,currentUser]);
  const farmers = useMemo(() => groupFarmerParcels(accessible).sort((a,b) =>
    (a.raiserName || '').localeCompare(b.raiserName || '')), [accessible]);
  const linkedFarmer = accessible.find(p => p.tagNumber === linkedTag);
  const linkedFarms = linkedFarmer ? accessible.filter(p => farmerKey(p) === farmerKey(linkedFarmer)) : [];
  const query = farmerSearch.trim().toLowerCase();
  const matches = useMemo(() => {
    const keys = new Set(accessible.filter(p => [p.raiserName, displayFarmerReference(p), p.swineNameOrId, p.rsbsa_no, p.tagNumber, p.barangay]
      .some(value => value?.toLowerCase().includes(query))).map(farmerKey));
    return farmers.filter(p => keys.has(farmerKey(p)));
  },[accessible,farmers,query]);
  useEffect(() => {
    if (isOpen) {
      setFarmerMode(existingTag && !editingParcel ? 'existing' : 'new');
      setFarmerSearch('');
      setLinkedTag('');
      setExtraParcels([]);
    }
  }, [isOpen, editingParcel, existingTag]);
  const usedLabels = new Set(linkedFarmer ? parcels.filter(p => farmerKey(p) === farmerKey(linkedFarmer)).map(farmLabel) : []);
  const nextFarmLabels = Array.from({ length: extraParcels.length + 1 }, () => {
    let number = 1;
    while (usedLabels.has(`Farm ${number}`)) number++;
    const label = `Farm ${number}`;
    usedLabels.add(label);
    return label;
  });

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
    tagNumber?: string;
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
  const [localReference,setLocalReference]=useState(newLocalReference);
  const [enterOfficial,setEnterOfficial]=useState(false);
  const [fallbackParcelId, setFallbackParcelId] = useState('');
  const reviewScrollRef = useRef<HTMLDivElement>(null);
  const suffixId = useId();
  const [activeStep, setActiveStep] = useState<RegistrationStep>(1);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  // Form State
  const [formData, setFormData] = useState<Partial<FarmParcel>>({
    tagNumber: '',
    swineNameOrId: '',
    farmerFamilyName: '',
    farmerGivenName: '',
    farmerMiddleName: '',
    raiserName: '',
    birthday: '',
    contactNumber: '',
    barangay: effectiveDefaultBarangay,
    purok: '',
    address: 'Silago, Southern Leyte',
    ageMonths: 0,
    weightKg: 1.45,
    scale: 'Smallholder (<2 ha)',
    vaccinationStatus: 'Unverified',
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
      const parcelCode = BARANGAY_PARCEL_CODES[farmBarangay as OfficialBarangay];
      const randomTag = `${parcelPrefix}-${parcelCode}-${Math.floor(1000 + Math.random() * 9000)}`;
      setFallbackParcelId(randomTag);
      const residentialAddress = `${farmBarangay}, Silago, Southern Leyte`;

      setFormData({
        tagNumber: randomTag,
        swineNameOrId: '',
        farmerFamilyName: '',
        farmerGivenName: '',
        farmerMiddleName: '',
        raiserName: '',
        birthday: '',
        contactNumber: '',
        barangay: farmBarangay,
        purok: '',
        address: residentialAddress,
        residential_address: residentialAddress,
        ageMonths: 0,
        weightKg: initialCoords?.areaHa ? Number(initialCoords.areaHa.toFixed(2)) : undefined,
        scale: (initialCoords?.areaHa || 0) < 2
          ? 'Smallholder (<2 ha)'
          : (initialCoords?.areaHa || 0) <= 5
          ? 'Medium Farm (2-5 ha)'
          : 'Commercial (>5 ha)',
        vaccinationStatus: 'Unverified',
        healthStatus: 'Registered (Pending Crop Form)',
        biosecurityScore: 'Georeferenced (GPS Polygon Mapped)',
        registrationDate: new Date().toISOString().split('T')[0],
        lat: initialCoords ? Number(initialCoords.lat.toFixed(6)) : undefined,
        lng: initialCoords ? Number(initialCoords.lng.toFixed(6)) : undefined,
        boundaryCoords: initialCoords?.boundaryCoords,
        syncStatus: 'Live Synced',
        commodity: 'Rice',
        pestAdvisoryNotice: 'Routine water and nutrient monitoring advised.'
      });
    }
    setParcelIdOverridden(false);
    setConfirmDelete(false);
    setError(null);
    setDuplicateRsbsaMatch(null);
    setDuplicateNameMatch(null);
    setNameDuplicateResolution('unresolved');
    setShowNameDuplicateToast(false);
    setUniqueViolationAlert(null);
    setIsSubmitting(false);
    setLocalReference(newLocalReference());
    setEnterOfficial(!!editingParcel && rsbsaReference(editingParcel.swineNameOrId || editingParcel.rsbsa_no) !== 'NO RSBSA' && !!(editingParcel.swineNameOrId || editingParcel.rsbsa_no));
    setActiveStep(1);
  }, [editingParcel, defaultBarangay, effectiveDefaultBarangay, initialCoords, isOpen]);

  useEffect(() => {
    if (reviewScrollRef.current) reviewScrollRef.current.scrollTop = 0;
  }, [activeStep]);

  function selectFarmer(tag:string) {
    setNameDuplicateResolution('unresolved');
    setShowNameDuplicateToast(false);
    setEnterOfficial(false);
    setLinkedTag(tag); setError(null);
    setDuplicateNameMatch(null);
    setDuplicateRsbsaMatch(null);
    setUniqueViolationAlert(null);
    const farmer = accessible.find(p => p.tagNumber === tag);
    setFormData(previous => ({
      ...previous,
      farmerFamilyName: farmer?.farmerFamilyName || '', farmerGivenName: farmer?.farmerGivenName || '',
      farmerMiddleName: farmer?.farmerMiddleName || '', farmerSuffix: farmer?.farmerSuffix || '',
      raiserName: farmer?.raiserName || '', swineNameOrId: farmer?.swineNameOrId || farmer?.rsbsa_no || '',
      birthday: farmer?.birthday || '', farmerSex: farmer?.farmerSex, farmerEmail: farmer?.farmerEmail, contactNumber: farmer?.contactNumber || '', photoUrl: farmer?.photoUrl,
      address: farmer?.address || effectiveDefaultBarangay + ', Silago, Southern Leyte',
      residential_address: farmer?.residential_address || farmer?.address || effectiveDefaultBarangay + ', Silago, Southern Leyte'
    }));
  }
  useEffect(() => {
    if (isOpen && !editingParcel && existingTag) selectFarmer(existingTag);
  }, [isOpen, editingParcel, existingTag, defaultBarangay, effectiveDefaultBarangay, initialCoords]);

  const residentialBarangay = getDisplayBarangay(
    (formData.residential_address || formData.address || '').replace(/,\s*Silago,\s*Southern Leyte$/i, '').trim()
  );
  const residentialOptions: readonly string[] = OFFICIAL_15_BARANGAYS;
  const selectedResidentialBarangay = residentialBarangay || formData.barangay || effectiveDefaultBarangay;

  const rawParcelId = formData.tagNumber?.trim() || fallbackParcelId;
  const registrationParcelId = editingParcel?.tagNumber || rawParcelId;
  const updateParcelBarangayCode = (id: string, code: string) =>
    id.startsWith(`${parcelPrefix}-`)
      ? `${parcelPrefix}-${id.slice(parcelPrefix.length + 1).replace(/^[^-]+-/, `${code}-`)}`
      : id;

  // 1. Real-time Duplicate Check for RSBSA Number (both local state and Supabase query)
  useEffect(() => {
    const inputRsbsa = (formData.swineNameOrId || '').trim();
    if (farmerMode === 'existing' || linkedTag || editingParcel) { setDuplicateRsbsaMatch(null); return; }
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
      const existingRsbsa = (p.swineNameOrId || '').trim();
      return (
        existingRsbsa &&
        existingRsbsa.toUpperCase() !== 'NO RSBSA' &&
        existingRsbsa.toLowerCase() === inputRsbsa.toLowerCase()
      );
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
  }, [farmerMode, linkedTag, formData.swineNameOrId, parcels, editingParcel]);

  // 2. Strict Real-Time Duplicate Farmer Name Checking & Normalization
  useEffect(() => {
    if (farmerMode === 'existing' || linkedTag || editingParcel) { setDuplicateNameMatch(null); return; }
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
      // In another barangay only a likely match of the whole person counts, not just the name.
      if (!isSameBrgy) return giv.length >= 2 && fam.length >= 2 && samePerson({ ...formData, raiserName: `${fam}, ${giv} ${mid}` } as FarmParcel, p);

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
        tagNumber: localMatch.tagNumber,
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
    formData.birthday,
    parcels,
    editingParcel,
    effectiveDefaultBarangay, farmerMode, linkedTag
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
          gpsAccuracyMeters: Math.round(position.coords.accuracy * 10) / 10,
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6))
        }));
        setGeoLoading(false);
        setGeoSuccess(true);
        setTimeout(() => setGeoSuccess(false), 4000);
      },
      (err) => {
        setGeoLoading(false);
        setError(`GPS error: ${err.message}. Pick the farm location on the map or enter its GPS coordinates.`);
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
      if (!editingParcel && farmerMode==='existing') {
        return linkedFarmer ? null : 'Choose an existing farmer before continuing.';
      }
      const reference = rsbsaReference(linkedFarmer?.swineNameOrId ?? formData.swineNameOrId);
      if (!editingParcel && !linkedFarmer && reference && reference !== 'NO RSBSA' && !isRsbsaReference(reference)) {
        return 'Enter the RSBSA reference in 00-00-00-000-000000 format.';
      }
      if (
        formSchema.isVisible('reg-family-name') &&
        formSchema.isRequired('reg-family-name') &&
        !formData.farmerFamilyName?.trim()
      ) {
        return `${formSchema.getLabel('reg-family-name', 'Family Name')} is required.`;
      }
      if (
        formSchema.isVisible('reg-given-name') &&
        formSchema.isRequired('reg-given-name') &&
        !formData.farmerGivenName?.trim()
      ) {
        return `${formSchema.getLabel('reg-given-name', 'Given Name')} is required.`;
      }
      if (
        formSchema.isVisible('reg-middle-name') &&
        formSchema.isRequired('reg-middle-name') &&
        !formData.farmerMiddleName?.trim()
      ) {
        return `${formSchema.getLabel('reg-middle-name', 'Middle Name')} is required.`;
      }
      if (formSchema.isVisible('reg-suffix') && formSchema.isRequired('reg-suffix') && !formData.farmerSuffix?.trim()) {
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
        formSchema.isVisible('reg-birthday') &&
        formSchema.isRequired('reg-birthday') &&
        !formData.birthday
      ) {
        return `${formSchema.getLabel('reg-birthday', 'Date of Birth')} is required.`;
      }
      if (formSchema.isVisible('reg-sex') && formSchema.isRequired('reg-sex') && !formData.farmerSex) return `${formSchema.getLabel('reg-sex', 'Sex')} is required.`;
      if (formSchema.isVisible('reg-email') && formSchema.isRequired('reg-email') && !formData.farmerEmail?.trim()) return `${formSchema.getLabel('reg-email', 'Email')} is required.`;
      if (formData.farmerEmail?.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(formData.farmerEmail.trim())) return 'The email is not complete. Write it like name@example.com, or leave it empty.';
      if (
        formSchema.isVisible('reg-farmer-photo') &&
        formSchema.isRequired('reg-farmer-photo') &&
        !formData.photoUrl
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
      const boundaries = new Set<string>();
      const entries = [
        {purok:formData.purok,ecosystem:formData.purpose || formData.ecosystem,boundary:formData.boundaryCoords,area:formData.weightKg,barangay:targetBrgy},
        ...extraParcels
      ];
      for (const [index, farm] of entries.entries()) {
        if (editingParcel && index===0) continue;
        const label = nextFarmLabels[index];
        if (!isUserAuthorizedForBarangay(currentUser,farm.barangay)) return label + ': Choose an assigned barangay.';
        if (!farm.purok?.trim()) return label + ': Enter the Purok / Sitio or select N/A.';
        if (!farm.ecosystem?.trim()) return label + ': Select an ecosystem.';
        if (!(Number(farm.area) >= 0.05 && Number(farm.area) <= 100)) return label + ': Enter an area from 0.05 to 100 ha.';
        const key = boundaryKey(farm.boundary || []);
        const count = key ? key.split('|').length : 0;
        if (count < 3) return label + ': Draw at least three different boundary points (' + count + ' selected).';
        if (linesCross(farm.boundary)) return label + ': The boundary lines cross each other. Draw the corners in order around the farm.';
        if (boundaries.has(key)) return label + ': This boundary is already used by another farm.';
        boundaries.add(key);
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
    if (activeStep === 2 && !editingParcel) {
      // Covers a drawing that was left without pressing Finish boundary.
      setFormData((before) => ({ ...before, boundaryCoords: before.boundaryCoords && sizeTo(before.boundaryCoords, Number(before.weightKg)) }));
      setExtraParcels((before) => before.map((farm) => ({ ...farm, boundary: farm.boundary && sizeTo(farm.boundary, Number(farm.area)) })));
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
      farmerSex: formData.farmerSex,
      farmerEmail: formData.farmerEmail?.trim(),
      gpsAccuracyMeters: formData.gpsAccuracyMeters,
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
      weightKg: Number(formData.weightKg),
      areaHa: Number(formData.weightKg),
      farm_area_ha: Number(formData.weightKg),
      scale:
        Number(formData.weightKg) < 2
          ? 'Smallholder (<2 ha)'
          : Number(formData.weightKg) <= 5
          ? 'Medium Farm (2-5 ha)'
          : 'Commercial (>5 ha)',
      purpose: formData.purpose || formData.ecosystem || '',
      ecosystem: formData.purpose || formData.ecosystem || '',
      vaccinationStatus: formData.vaccinationStatus || 'Unverified',
      healthStatus: formData.healthStatus || 'Registered (Pending Crop Form)',
      biosecurityScore: 'Georeferenced (GPS Polygon Mapped)',
      registrationDate: formData.registrationDate || new Date().toISOString().split('T')[0],
      focalPerson: formData.focalPerson || '',
      lat: Number(formData.lat),
      lng: Number(formData.lng),
      gps_coordinates: `${Number(formData.lat)}, ${Number(formData.lng)}`,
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
        for (const field of ['raiserName', 'swineNameOrId', 'rsbsa_no', 'farmerFamilyName',
          'farmerGivenName', 'farmerMiddleName', 'farmerSuffix', 'birthday'] as const) {
          if (linkedFarmer) finalParcel[field] = source[field] || '';
        }
        finalParcel.farmerGroupId = farmerKey(source);
      } else {
        const reference = rsbsaReference(finalParcel.swineNameOrId);
        finalParcel.swineNameOrId = finalParcel.rsbsa_no = reference || 'NO RSBSA';
        finalParcel.farmerGroupId = reference && reference !== 'NO RSBSA' ? reference : localReference;
        const dup = await checkDuplicateRsbsa(reference, finalParcel.tagNumber);
        if (dup.isDuplicate) throw new Error('This RSBSA reference already exists. Choose the existing farmer in step 1.');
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
            !entry.ecosystem || !entry.boundary || boundaryKey(entry.boundary).split('|').length < 3) {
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

  useEffect(() => {
    const panel = reviewScrollRef.current;
    if (!error || !panel) return;
    const idx = Math.max(0,nextFarmLabels.findIndex(l=>error.startsWith(l+':')));
    const key = /sitio/i.test(error)?'sitio':/ecosystem/i.test(error)?'eco':/boundary/i.test(error)?'boundary':/area/i.test(error)?'area':'';
    const farmerField=Array.from(panel.querySelectorAll<HTMLElement>('[data-registration]')).find(el=>{
      const id=el.dataset.registration!;
      return error.startsWith(formSchema.getLabel(id,id)+' is required') ||
        (id==='reg-contact' && error.startsWith('Contact Number')) ||
        (id==='reg-rsbsa' && error.startsWith('Enter the RSBSA'));
    });
    const field = activeStep===1 ? farmerField?.querySelector<HTMLElement>('input:not([disabled]),select,button') : activeStep===2 && key ? panel.querySelectorAll<HTMLElement>('[data-farm-field="'+key+'"]')[idx] : null;
    if (field) {
      field.scrollIntoView({block:'center'});
      field.focus({preventScroll:true});
      field.setAttribute('aria-invalid','true');
      return ()=>field.removeAttribute('aria-invalid');
    }
    panel.scrollTop=0;
  },[error,activeStep]);

  useEffect(()=>{if(isOpen && !error) reviewScrollRef.current?.scrollTo(0,0)},[activeStep,isOpen]);
  // The farmer's other farms, shown small on the map: the saved ones, then the ones drawn in this form.
  const savedFarms: OtherFarm[] = (editingParcel ? accessible.filter(p => p.tagNumber !== editingParcel.tagNumber && farmerKey(p) === farmerKey(editingParcel)) : linkedFarms)
    .map(p => ({ id: p.tagNumber, label: farmLabel(p), place: p.barangay, hectares: Number(p.areaHa ?? p.weightKg) || 0, lat: Number(p.lat) || undefined, lng: Number(p.lng) || undefined, boundary: p.boundaryCoords }));
  const drawnFarms: OtherFarm[] = [
    { id: 'first', label: nextFarmLabels[0], place: formData.barangay || effectiveDefaultBarangay, hectares: Number(formData.weightKg) || 0, boundary: formData.boundaryCoords },
    ...extraParcels.map((entry, index) => ({ id: entry.id, label: nextFarmLabels[index + 1], place: entry.barangay, hectares: Number(entry.area) || 0, boundary: entry.boundary }))
  ].filter(farm => (farm.boundary?.length || 0) >= 3);

  if (!isOpen) return null;
  const showOfficial=enterOfficial || formSchema.isRequired('reg-rsbsa');
  const autoReference=linkedFarmer ? displayFarmerReference(linkedFarmer) : editingParcel ? displayFarmerReference(editingParcel) : localReference;
  const purokList=(id:string,brgy:string)=><datalist id={id}>
    {(barangayProfiles[getDisplayBarangay(brgy)]?.details?.purokNames||[]).map(n=><option key={n} value={n}/>)}
  </datalist>;
  const noSitioControl=(value:string|undefined,change:(value:string)=>void)=>(
    <label className="inline-flex min-h-9 items-center gap-2 text-xs text-slate-700">
      <input type="checkbox" className="size-4 accent-emerald-700" checked={value==='N/A'}
        disabled={!!value?.trim() && value!=='N/A'}
        onChange={e=>{setError(null);change(e.target.checked?'N/A':'')}}/>
      N/A · No Purok or Sitio
    </label>
  );
  return (
    <>
      <div className="fixed inset-0 z-[1100] bg-slate-900/55 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <div className="easy-form bg-white border border-slate-300 rounded-lg w-full max-w-4xl shadow-xl overflow-hidden flex flex-col my-auto max-h-[96dvh]">
          <OfficeModalHeader
            title={editingParcel ? 'Edit farmer and farm' : 'Register farmer and farm'}
            subtitle={activeStep === 1 ? "Select the farmer, then enter the farm location and area." : activeStep === 2 ? "Choose the barangay, type the hectares, then place the farm on the map." : "Check the farmer and farm details before saving."}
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
            <div className="grid grid-cols-3 gap-2 w-full sm:flex sm:w-auto sm:gap-6">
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
                        ? 'border-gov-green text-gov-green font-bold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.step}. {item.step === 1 ? "Farmer" : item.step === 2 ? "Farm location" : "Check and save"}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
              Step {activeStep} of {REGISTRATION_STEPS.length}
            </span>
          </div>


          <form onSubmit={handleSubmit} onChange={()=>{if(error && activeStep!==3)setError(null)}} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              {error && (
                <div role="alert" className="shrink-0 mx-3 mt-2 p-2 bg-red-50 border border-red-300 rounded-md flex items-center gap-2 text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

            <div ref={reviewScrollRef} className="min-h-0 p-3 sm:p-5 overflow-y-auto overscroll-contain space-y-4 flex-1 bg-slate-100/70">
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-950">
                {activeStep===1?'Type the farmer’s name. Only fields marked * are required. Leave the others blank if you do not know them.':
                 activeStep===2?'Choose where the farm is, type its area, then place or draw it on the map. The map opens on the barangay you choose, and the drawing follows the hectares.':
                 'Check the farmer and each farm before saving. Go back to correct any details.'}
              </div>
              {uniqueViolationAlert && (
                <div className="p-3.5 bg-red-50 border border-red-300 rounded-md flex flex-col sm:flex-row items-start justify-between gap-3 text-xs text-red-900">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-red-900 text-xs uppercase tracking-wide">
                        Duplicate Record Notice
                      </h4>
                      <p className="text-red-800 mt-0.5 text-xs leading-relaxed">
                        {uniqueViolationAlert}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUniqueViolationAlert(null);
                      setDuplicateRsbsaMatch(null);
                    }}
                    className="px-3 py-1 bg-white border border-red-300 hover:bg-red-100 text-red-800 font-semibold rounded-md transition cursor-pointer text-[11px] shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {activeStep === 1 && editingParcel && <OfficeRegistryVerification key={editingParcel.tagNumber} parcel={editingParcel} />}
              {activeStep === 1 && !editingParcel && (
                <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold text-slate-900">Who is this farm for?</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['new','existing'] as const).map(mode => (
                        <label key={mode} className={'flex items-start gap-3 rounded-lg border p-3 cursor-pointer '+(mode===farmerMode?'bg-emerald-50 border-emerald-600':'border-slate-200')}>
                          <input type="radio" className="mt-1 accent-emerald-700" name="farmerMode" checked={mode===farmerMode}
                            onChange={()=>{setFarmerMode(mode);setFarmerSearch('');selectFarmer('');}}/>
                          <span className="text-xs text-slate-600"><strong className="block text-sm text-slate-900">{mode==='new'?'New farmer':'Existing farmer'}</strong>
                            {mode==='new'?'Register a person and their first farm.':'Add a farm to a registered farmer.'}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {farmerMode==='existing' && !linkedFarmer && <>
                    <label className="block text-xs font-semibold">Find a farmer
                      <input type="search" value={farmerSearch} onChange={e=>setFarmerSearch(e.target.value)}
                        placeholder="Name, RSBSA, parcel ID or barangay" className={OFFICE_INPUT_CLASS}/>
                    </label>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded border border-slate-200">
                      {matches.map(p=><button type="button" key={p.tagNumber} onClick={()=>selectFarmer(p.tagNumber)}
                        className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-emerald-50">
                        <span><strong>{p.raiserName}</strong><span className="block text-xs text-slate-600">{displayFarmerReference(p)} · {p.barangay} · {p.tagNumber}</span></span>
                        <span className="font-semibold text-emerald-800">Select</span>
                      </button>)}
                      {!matches.length && <p className="p-3 text-sm">No matching farmers in your assigned barangays.</p>}
                    </div>
                  </>}
                  {linkedFarmer && <>
                    <div className="flex flex-wrap justify-between gap-2">
                      <div><strong>{linkedFarmer.raiserName}</strong><p className="text-xs">{displayFarmerReference(linkedFarmer)} · {linkedFarmer.residential_address || linkedFarmer.address}</p></div>
                      <button type="button" className="text-xs font-semibold text-emerald-800 underline" onClick={()=>selectFarmer('')}>Change farmer</button>
                    </div>
                    <ul className="rounded-md bg-slate-50 px-3 py-2 text-xs">
                      {linkedFarms.map(p=><li className="py-1" key={p.tagNumber}>{farmLabel(p)} · {p.barangay} · {p.areaHa ?? p.weightKg} ha · {p.tagNumber}</li>)}
                    </ul>
                    <p className="text-sm font-medium text-emerald-900">Next registration · {nextFarmLabels[0]}</p>
                  </>}
                </section>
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

              {/* ========================================================
                  SECTION 1: FARMER & RSBSA IDENTIFICATION
                  ======================================================== */}
              {activeStep === 1 && (editingParcel || farmerMode==='new') && (
                <OfficeSectionCard title={sec1Label}>
                  {/* Farmer Names (Family Name, Given Name, Middle Name) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {formSchema.isVisible('reg-family-name') && (
                      <div data-registration="reg-family-name" style={{ order: formSchema.getFieldOrder('reg-family-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-family-name', 'Family Name')}{' '}
                          {formSchema.isRequired('reg-family-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={formSchema.isRequired('reg-family-name')}
                          value={formData.farmerFamilyName || ''}
                          onChange={(e) => handleNameChange('family', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-family-name', 'e.g. ALAS')}
                          className={`${OFFICE_INPUT_CLASS} font-semibold uppercase`}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-given-name') && (
                      <div data-registration="reg-given-name" style={{ order: formSchema.getFieldOrder('reg-given-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-given-name', 'Given Name')}{' '}
                          {formSchema.isRequired('reg-given-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={formSchema.isRequired('reg-given-name')}
                          value={formData.farmerGivenName || ''}
                          onChange={(e) => handleNameChange('given', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-given-name', 'e.g. MARIO')}
                          className={`${OFFICE_INPUT_CLASS} font-semibold uppercase`}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-middle-name') && (
                      <div data-registration="reg-middle-name" style={{ order: formSchema.getFieldOrder('reg-middle-name') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-middle-name', 'Middle Name')}{' '}
                          {formSchema.isRequired('reg-middle-name') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={formSchema.isRequired('reg-middle-name')}
                          value={formData.farmerMiddleName || ''}
                          onChange={(e) => handleNameChange('middle', e.target.value)}
                          placeholder={formSchema.getPlaceholder('reg-middle-name', 'e.g. CABUG-OS')}
                          className={`${OFFICE_INPUT_CLASS} uppercase`}
                        />
                      </div>
                    )}
                    {formSchema.isVisible('reg-suffix') && (
                      <div data-registration="reg-suffix" style={{ order: formSchema.getFieldOrder('reg-suffix') }} className="space-y-1">
                        <label htmlFor={suffixId} className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-suffix', 'Suffix')}{' '}
                          {formSchema.isRequired('reg-suffix') && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          id={suffixId}
                          type="text"
                          list={`${suffixId}-options`}
                          maxLength={24}
                          required={formSchema.isRequired('reg-suffix')}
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
                        {nameDuplicateResolution === 'same_person' && accessible.some((p) => p.tagNumber === duplicateNameMatch.tagNumber) && (
                          <button type="button" className="gov-btn gov-btn-primary" onClick={() => { const tag = duplicateNameMatch.tagNumber!; setFarmerMode('existing'); selectFarmer(tag); }}>
                            Add this farm to the existing farmer
                          </button>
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {formSchema.isVisible('reg-birthday') && (
                      <div data-registration="reg-birthday" style={{ order: formSchema.getFieldOrder('reg-birthday') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-birthday', 'Date of Birth')}{' '}
                          {formSchema.isRequired('reg-birthday') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <input
                          type="date"
                          required={formSchema.isRequired('reg-birthday')}
                          value={formData.birthday || ''}
                          onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
                          className={OFFICE_INPUT_CLASS}
                        />
                      </div>
                    )}

                    {formSchema.isVisible('reg-sex') && (
                      <label data-registration="reg-sex" style={{ order: formSchema.getFieldOrder('reg-sex') }} className={`${OFFICE_LABEL_CLASS} block`}>
                        {formSchema.getLabel('reg-sex', 'Sex')}{formSchema.isRequired('reg-sex') && <span className="text-red-600"> *</span>}
                        <select value={formData.farmerSex || ''} required={formSchema.isRequired('reg-sex')} onChange={(e) => setFormData({ ...formData, farmerSex: e.target.value })} className={`${OFFICE_SELECT_CLASS} mt-1`}>
                          <option value="">Not recorded</option><option>Female</option><option>Male</option>
                        </select>
                      </label>
                    )}
                    {formSchema.isVisible('reg-email') && (
                      <label data-registration="reg-email" style={{ order: formSchema.getFieldOrder('reg-email') }} className={`${OFFICE_LABEL_CLASS} block`}>
                        {formSchema.getLabel('reg-email', 'Email (optional)')}{formSchema.isRequired('reg-email') && <span className="text-red-600"> *</span>}
                        <input type="email" maxLength={160} autoComplete="off" value={formData.farmerEmail || ''} required={formSchema.isRequired('reg-email')} onChange={(e) => setFormData({ ...formData, farmerEmail: e.target.value })}
                          placeholder={formSchema.getPlaceholder('reg-email', 'name@example.com')} className={`${OFFICE_INPUT_CLASS} mt-1`} />
                      </label>
                    )}

                    {formSchema.isVisible('reg-res-barangay') && (
                      <div data-registration="reg-res-barangay" style={{ order: formSchema.getFieldOrder('reg-res-barangay') }} className="space-y-1">
                        <label className={OFFICE_LABEL_CLASS}>
                          {formSchema.getLabel('reg-res-barangay', 'Residential Barangay')}{' '}
                          {formSchema.isRequired('reg-res-barangay') && (
                            <span className="text-red-600">*</span>
                          )}
                        </label>
                        <select
                          value={selectedResidentialBarangay}
                          onChange={(e) => {
                            const chosenRes = e.target.value as OfficialBarangay;
                            const code = BARANGAY_PARCEL_CODES[chosenRes];
                            if (!code) return;
                            setFallbackParcelId((id) => updateParcelBarangayCode(id, code));
                            setFormData((prev) => ({
                              ...prev,
                              tagNumber: !editingParcel && !parcelIdOverridden
                                ? updateParcelBarangayCode(prev.tagNumber || '', code)
                                : prev.tagNumber,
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

                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {/* RSBSA Reference Number */}
                    {formSchema.isVisible('reg-rsbsa') && (
                      <div data-registration="reg-rsbsa" style={{ order: formSchema.getFieldOrder('reg-rsbsa') }} className="space-y-1">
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
                        {showOfficial ? (
                          <input type="text" aria-label="Official RSBSA number" inputMode="numeric"
                            required={formSchema.isRequired('reg-rsbsa')}
                            value={formData.swineNameOrId === 'NO RSBSA' ? '' : formData.swineNameOrId || ''}
                            onChange={e=>setFormData({...formData,swineNameOrId:formatRsbsaInput(e.target.value)})}
                            placeholder="00-00-00-000-000000"
                            className={OFFICE_INPUT_CLASS+' font-mono font-semibold'}/>
                        ) : <>
                          <input aria-label="Automatic local farmer reference" readOnly value={autoReference}
                            className={OFFICE_INPUT_CLASS+' font-mono font-semibold bg-slate-50'}/>
                          <p className="text-xs text-slate-600">Automatic local reference · No official RSBSA on file</p>
                        </>}
                        {!formSchema.isRequired('reg-rsbsa') && (!editingParcel || !isRsbsaReference(rsbsaReference(editingParcel.swineNameOrId || editingParcel.rsbsa_no))) &&
                          <button type="button" className="text-xs font-semibold text-emerald-800 underline"
                            onClick={()=>{setEnterOfficial(!showOfficial);setFormData({...formData,swineNameOrId:''});setError(null);}}>
                            {showOfficial ? 'Use automatic local reference' : 'Enter official RSBSA number'}
                          </button>}
                        {duplicateRsbsaMatch && (
                          <div className="mt-1 p-2 bg-red-50 border border-red-300 rounded-md flex items-start gap-1.5 text-[11px] text-red-800">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                            <span>
                              Already registered under{' '}
                              <strong className="underline">{duplicateRsbsaMatch.farmerName}</strong>.
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Parcel ID (Unique Tag) */}
                    {formSchema.isVisible('reg-parcel-id') && (
                      <div data-registration="reg-parcel-id" style={{ order: formSchema.getFieldOrder('reg-parcel-id') }} className="space-y-1">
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
                          readOnly={Boolean(editingParcel)}
                          onChange={(e) => {
                            setParcelIdOverridden(true);
                            setFormData({ ...formData, tagNumber: e.target.value });
                          }}
                          placeholder={formSchema.getPlaceholder('reg-parcel-id', `e.g. ${parcelPrefix}-POB1-101`)}
                          className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                        />
                      </div>
                    )}

                    {/* Contact Number */}
                    {formSchema.isVisible('reg-contact') && (
                      <div data-registration="reg-contact" style={{ order: formSchema.getFieldOrder('reg-contact') }} className="space-y-1">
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
                            setFormData({ ...formData, contactNumber: digits });
                          }}
                          maxLength={11}
                          placeholder={formSchema.getPlaceholder('reg-contact', '09XXXXXXXXX')}
                          className={`${OFFICE_INPUT_CLASS} font-mono`}
                        />
                      </div>
                    )}
                  </div>

                  {formSchema.isVisible('reg-farmer-photo') && (
                    <div>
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
                      onChangeUrl={(url) => setFormData({ ...formData, photoUrl: url })}
                      onRemove={() => setFormData({ ...formData, photoUrl: undefined })}
                    /></div>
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
                    title={editingParcel ? sec2Label : nextFarmLabels[0] + ' · Location and area'}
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
                        <span className={OFFICE_LABEL_CLASS}>Ecosystem {!editingParcel && <span className="text-red-600">*</span>}</span>
                        <select data-farm-field="eco" aria-label="Ecosystem" className={OFFICE_SELECT_CLASS} value={formData.purpose || formData.ecosystem || ''}
                          onChange={event => setFormData(data => ({ ...data, purpose: event.target.value, ecosystem: event.target.value }))}>
                          <option value="">Select ecosystem</option>
                          {(formData.purpose || formData.ecosystem) && !['Irrigated', 'Rainfed'].includes(formData.purpose || formData.ecosystem || '') &&
                            <option>{formData.purpose || formData.ecosystem}</option>}
                          <option>Irrigated</option><option>Rainfed</option>
                        </select>
                      </label>
                      {/* Farm Barangay - RESTRICTED TO LFT ASSIGNED JURISDICTION */}
                      {(!editingParcel || formSchema.isVisible('reg-farm-barangay')) && (
                        <div data-registration="reg-farm-barangay" style={{ order: formSchema.getFieldOrder('reg-farm-barangay') }} className="space-y-1 sm:col-span-2">
                          <div className="flex items-center justify-between gap-2">
                            <label className={OFFICE_LABEL_CLASS}>
                              {formSchema.getLabel('reg-farm-barangay', 'Farm Location Barangay')}{' '}
                              {(!editingParcel || formSchema.isRequired('reg-farm-barangay')) && (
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
                                ...formData,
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
                        <div data-registration="reg-purok" style={{ order: formSchema.getFieldOrder('reg-purok') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-purok', 'Purok / Sitio')}{' '}
                            {(!editingParcel || formSchema.isRequired('reg-purok')) && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="text"
                            disabled={formData.purok==='N/A'} list="primary-puroks" data-farm-field="sitio" aria-label="Purok / Sitio" aria-required={!editingParcel || formSchema.isRequired('reg-purok')}
                            value={formData.purok || ''}
                            onChange={(e) => setFormData({ ...formData, purok: e.target.value })}
                            placeholder={formSchema.getPlaceholder('reg-purok', 'e.g. Purok Riverside')}
                            className={OFFICE_INPUT_CLASS}
                          />
                          {purokList('primary-puroks',formData.barangay || effectiveDefaultBarangay)}
                          {noSitioControl(formData.purok,purok=>setFormData(prev=>({...prev,purok})))}
                        </div>
                      )}

                      {/* Farm Area in Hectares */}
                      {(!editingParcel || formSchema.isVisible('reg-area')) && (
                        <div data-registration="reg-area" style={{ order: formSchema.getFieldOrder('reg-area') }} className="space-y-1">
                          <label className={OFFICE_LABEL_CLASS}>
                            {formSchema.getLabel('reg-area', 'Farm Area (Hectares)')}{' '}
                            {(!editingParcel || formSchema.isRequired('reg-area')) && (
                              <span className="text-red-600">*</span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0.05}
                            max={100}
                            data-farm-field="area" required={formSchema.isRequired('reg-area')}
                            value={formData.weightKg || ''}
                            onChange={(e) => setFormData({ ...formData, weightKg: Number(e.target.value) })}
                            placeholder={formSchema.getPlaceholder('reg-area', 'e.g. 1.25')}
                            className={`${OFFICE_INPUT_CLASS} font-semibold`}
                          />
                        </div>
                      )}
                    </div>

                    {/* GPS Coordinates */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {formSchema.isVisible('reg-lat') && (
                        <div data-registration="reg-lat" style={{ order: formSchema.getFieldOrder('reg-lat') }} className="space-y-1">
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
                            onChange={(e) => setFormData({ ...formData, lat: Number(e.target.value), gpsAccuracyMeters: formData.gpsAccuracyMeters === undefined ? undefined : null })}
                            placeholder={formSchema.getPlaceholder('reg-lat', '10.5335')}
                            className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                          />
                        </div>
                      )}

                      {formSchema.isVisible('reg-lng') && (
                        <div data-registration="reg-lng" style={{ order: formSchema.getFieldOrder('reg-lng') }} className="space-y-1">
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
                            onChange={(e) => setFormData({ ...formData, lng: Number(e.target.value), gpsAccuracyMeters: formData.gpsAccuracyMeters === undefined ? undefined : null })}
                            placeholder={formSchema.getPlaceholder('reg-lng', '125.1620')}
                            className={`${OFFICE_INPUT_CLASS} font-mono font-semibold`}
                          />
                        </div>
                      )}
                    </div>

                    <RegistrationLocationMap required={!editingParcel} keepArea={!editingParcel} others={[...savedFarms, ...drawnFarms.filter(farm => farm.id !== 'first')]}
                      barangay={formData.barangay || effectiveDefaultBarangay} hectares={formData.weightKg}
                      latitude={formData.lat}
                      longitude={formData.lng}
                      onPick={(lat, lng) => {
                        setGeoSuccess(false);
                        setFormData((prev) => ({ ...prev, lat, lng, gpsAccuracyMeters: prev.gpsAccuracyMeters === undefined ? undefined : null }));
                      }}
                      disabled={geoLoading}
                      boundary={formData.boundaryCoords}
                      onBoundaryChange={(boundaryCoords) => { setError(null); setFormData(previous => ({ ...previous, boundaryCoords })); }}
                    />
                    {formData.lat && formData.lng ? (() => {
                      const farm = { lat: Number(formData.lat), lng: Number(formData.lng), boundaryCoords: formData.boundaryCoords, gpsAccuracyMeters: formData.gpsAccuracyMeters, barangay: formData.barangay || effectiveDefaultBarangay };
                      const problems = gpsProblems(farm); // The map above already warns about the wrong barangay
                      return <div role="status" className={`rounded-lg p-3 text-sm ${problems.length ? 'bg-amber-50 text-amber-950' : 'bg-gov-green-soft'}`}><p>GPS accuracy: <strong>{gpsAccuracyText(farm)}</strong></p>
                        {problems.map((problem) => <p key={problem} className="mt-1">{problem}</p>)}{problems.length > 0 && <p className="mt-1">You can still save. The farm will be listed for checking.</p>}</div>;
                    })() : null}
                    {formData.lat && formData.lng && accessible.some(p=>!p.isArchived && p.tagNumber!==editingParcel?.tagNumber &&
                      sharesLand({tagNumber:'',lat:Number(formData.lat),lng:Number(formData.lng),boundaryCoords:formData.boundaryCoords},p)) ?
                      <p role="alert" className="bg-amber-50 text-amber-900 p-3 text-sm">A registered parcel overlaps this land. Check the boundary, owner and tenant. Link an existing farmer if this is the same person.</p> : null}

                    {formSchema.isVisible('reg-field-photo') && (
                      <div>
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
                        onChangeUrl={(url) => setFormData({ ...formData, fieldPhotoUrl: url })}
                        onRemove={() => setFormData({ ...formData, fieldPhotoUrl: undefined })}
                      /></div>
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
                      <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white p-3 text-sm">
                        <strong>{extraParcels.length + 1} farm{extraParcels.length ? 's' : ''} in this registration</strong>
                        <span>New area · {extraParcels.reduce((sum,item)=>sum+(Number(item.area)||0),Number(formData.weightKg)||0).toFixed(2)} ha</span>
                      </div>
                      {extraParcels.map((entry, index) => {
                        const update = (fields: Partial<typeof entry>) => setExtraParcels(before => before.map(item =>
                          item.id === entry.id ? { ...item, ...fields } : item
                        ));
                        return <OfficeSectionCard key={entry.id} title={nextFarmLabels[index + 1]}>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label>Farm barangay *<select aria-label="Barangay" className={OFFICE_SELECT_CLASS} value={entry.barangay} onChange={e => update({ barangay: e.target.value })}>
                              {availableBarangays.map(b => <option key={b.name}>{b.name}</option>)}
                            </select></label>
                            <div><label>Purok / Sitio *<input disabled={entry.purok==='N/A'} list={'puroks-'+entry.id} data-farm-field="sitio" aria-label="Sitio"  className={OFFICE_INPUT_CLASS} value={entry.purok} onChange={e => update({ purok: e.target.value })} /></label>{purokList('puroks-'+entry.id,entry.barangay)}{noSitioControl(entry.purok,purok=>update({purok}))}</div>
                            <label>Farm area (ha) *<input data-farm-field="area" aria-label="Area (ha)" className={OFFICE_INPUT_CLASS} type="number" required min="0.05" max="100" step="0.01" value={entry.area} onChange={e => update({ area: e.target.value })} /></label>
                            <label>Ecosystem *<select data-farm-field="eco" aria-label="Ecosystem" className={OFFICE_SELECT_CLASS} value={entry.ecosystem} onChange={e => update({ ecosystem: e.target.value })}>
                              <option value="">Select ecosystem</option><option>Irrigated</option><option>Rainfed</option>
                            </select></label>
                          </div>
                          <RegistrationLocationMap required keepArea others={[...savedFarms, ...drawnFarms.filter(farm => farm.id !== entry.id)]} barangay={entry.barangay} hectares={entry.area} latitude={entry.lat} longitude={entry.lng} boundary={entry.boundary} disabled={false}
                            onPick={(lat, lng) => update({ lat, lng })} onBoundaryChange={boundary => {setError(null);update({ boundary })}} />
                          <button type="button" className="text-sm font-semibold text-red-700" onClick={() =>
                            setExtraParcels(before => before.filter(item => item.id !== entry.id))}>Remove {nextFarmLabels[index + 1]}</button>
                        </OfficeSectionCard>;
                      })}
                      <button type="button" className="w-full rounded-lg border border-dashed border-emerald-500 bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-900"
                        onClick={() => setExtraParcels(before => [...before, {
                          id: `${parcelPrefix}-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
                          barangay: formData.barangay || effectiveDefaultBarangay, purok: '', area: '', ecosystem: ''
                        }])}>+ Add farm for this farmer</button>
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
                        ['reg-rsbsa', 'RSBSA No. / Reference', linkedFarmer || !formData.swineNameOrId || formData.swineNameOrId==='NO RSBSA' ? autoReference : formData.swineNameOrId],
                        ['reg-parcel-id', 'Registration Parcel ID', registrationParcelId],
                        ['reg-family-name', 'Family Name', formData.farmerFamilyName],
                        ['reg-given-name', 'Given Name', formData.farmerGivenName],
                        ['reg-middle-name', 'Middle Name', formData.farmerMiddleName],
                        ['reg-suffix', 'Suffix', formData.farmerSuffix],
                        ['reg-contact', 'Mobile / Contact No.', formData.contactNumber],
                        ['reg-birthday', 'Date of Birth', formData.birthday],
                        ['reg-sex', 'Sex', formData.farmerSex],
                        ['reg-email', 'Email', formData.farmerEmail],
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
                        ['', 'Ecosystem', formData.purpose || formData.ecosystem],
                        ['reg-area', 'Farm Area (Hectares)', formData.weightKg],
                        ['reg-lat', 'Latitude', formData.lat],
                        ['reg-lng', 'Longitude', formData.lng],
                        ['', 'GPS accuracy', gpsAccuracyText(formData)],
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
                            <dd className="break-words text-sm text-slate-900">{value === '' || value == null ? 'Not provided' : value}</dd>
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
            <div className="bg-slate-50 px-2 sm:px-5 py-2 border-t border-slate-200 flex items-center justify-between gap-1 flex-wrap shrink-0">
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

              <div className="flex flex-wrap justify-end items-center gap-2 ml-auto max-w-full">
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
                    <span>{activeStep === 3 ? 'Edit' : 'Back'}</span>
                  </button>
                )}

                {activeStep < 3 ? (
                  <button
                    type="submit"
                    disabled={
                      (activeStep === 1 && farmerMode === 'existing' && !linkedFarmer) ||
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person')
                    }
                    className={`disabled:opacity-50 px-4 py-2 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person')
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : 'bg-gov-forest hover:bg-gov-forest-dark text-white cursor-pointer'
                    }`}
                  >
                    <span>{activeStep === 1 ? "Next: Farm location" : "Next: Check and save"}</span>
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
                    className={`disabled:opacity-50 px-4 py-2 rounded-md text-xs font-semibold transition flex items-center gap-2 ${
                      isRestrictedForEditing ||
                      Boolean(duplicateRsbsaMatch) ||
                      Boolean(duplicateNameMatch && nameDuplicateResolution !== 'distinct_person') ||
                      isSubmitting || isUploadingPhoto || isUploadingFieldPhoto || geoLoading
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : 'bg-gov-forest hover:bg-gov-forest-dark text-white cursor-pointer'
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
                          {editingParcel ? 'Save changes' : 'Save registration'}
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
        <div className="fixed inset-0 z-70 bg-slate-950/70 flex items-center justify-center p-4">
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
