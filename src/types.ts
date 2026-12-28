export interface Barangay {
  name: string;
  puroks: number;
  purokNames?: string[];
  terrain: string;
  registeredSwine: number; // registered farm parcels
  registeredRaisers: number; // registered farmers
  totalAreaHa: number;
  irrigatedAreaHa: number;
  rainfedAreaHa: number;
  focalPerson: string;
  contactNumber: string;
  username: string;
  lat: number;
  lng: number;
  asfStatus: string; // Agro-Ecosystem zone / Irrigation Sector
}

export interface SeasonalProductionRecord {
  id: string; // Unique seasonal record ID e.g. "PROD-2026WS-001"
  parcelTag: string; // Foreign key linking to FarmParcel.tagNumber
  season: string; // e.g. "Wet Season (WS) 2026", "Dry Season (DS) 2026"
  seasonName?: string; // e.g. "Dry Season (DS) 2025", "Wet Season (WS) 2025"
  seedVariety: string; // e.g. "NSIC Rc 222", "NSIC Rc 488H"
  varietyPlanted?: string; // alias for seedVariety (e.g. "NSIC Rc 222")
  seedType: 'INBRED' | 'HYBRID' | 'UNKNOWN' | '';
  ecosystem?: string;
  irrigationAssociation?: string;
  tenure?: string;
  targetYieldMt?: number | null;
  plantingDate: string; // YYYY-MM-DD
  estimatedHarvestDate: string; // YYYY-MM-DD (calculated based on variety maturity)
  actualHarvestDate?: string; // YYYY-MM-DD
  harvestDate?: string; // alias for actualHarvestDate / harvest date
  harvestedAreaHa?: number;
  actualProductionVolumeMt: number; // in Metric Tons (MT)
  actualProductionBags?: number; // in 50-kg cavans/bags (= MT * 20)
  yieldBags?: number; // alias for actualProductionBags (ihap sa sako/kaban)
  yieldMtPerHa: number; // MT per hectare = actualProductionVolumeMt / weightKg
  yieldMetricTons?: number; // alias for yieldMtPerHa
  pricePerBag?: number; // PHP per 50-kg bag for this season
  grossIncome?: number;
  productionStatus: 'Standing Crop' | 'Harvest Completed' | 'Crop Failure / Damaged' | 'Not recorded';
  status?: 'Harvested' | 'Damaged' | 'Ongoing' | 'Not recorded'; // status alias
  growthStage?: string; // e.g. "Tillering (Vegetative)", "Panicle Initiation"
  elapsedDas?: number; // Days after sowing
  maturityPercentage?: number; // % maturity
  lftOfficerName: string; // LFT Technician who recorded/updated
  recordedAt: string; // ISO date timestamp
  fieldNotes?: Record<string,string>;
  remarks?: string; // Irrigation condition, fertilizer, pest advisory
}

export interface FarmParcel {
  farmLabel?: string;
  farmerGroupId?: string;
  parcelVerificationStatus?: typeof import('./data/officeRegistry').VERIFICATION_STATUSES[number];
  farmerVerificationStatus?: FarmParcel['parcelVerificationStatus'] | 'Rejected';
  farmerReviewNote?: string; // Why the registration was rejected
  parcelVerifiedBy?: string;
  parcelVerifiedAt?: string;
  farmerVerifiedBy?: string;
  farmerVerifiedAt?: string;
  offlineBatchId?: string;
  revision?: number; // Counts saves, so an older copy cannot overwrite newer work
  tagNumber: string; // e.g. SLG-POB1-101
  swineNameOrId: string; // RSBSA reference number, e.g. RSBSA-08-64-15-001
  raiserName: string; // Farmer / Tiller Name
  barangay: string;
  purok: string;
  address: string;
  contactNumber: string;
  breed: string; // Rice Variety, e.g. NSIC Rc 222 (Tubigan 18)
  variety?: string; // Variety alias
  ecosystem?: string; // Ecosystem alias
  tenure?: string; // Tenurial status alias
  standingCropStage?: string;
  harvestDate?: string;
  waterSource?: string;
  gpsAccuracyMeters?: number | null; // Empty when nobody measured it
  polygonCoords?: any;
  sex: string; // Tenurial Status: Owner-Cultivator, Tenant, ARB Beneficiary, Leaseholder
  ageMonths: number; // Cropping Days / Days after Sowing
  weightKg: number; // Farm Area in Hectares (ha)
  areaHa?: number; // Farm Area in Hectares (ha alias)
  scale: string; // Farm Scale: Smallholder (<2 ha), Medium Farm (2-5 ha), Commercial (>5 ha)
  purpose: string; // Agro-Ecosystem: Irrigated Lowland (NIA), Rainfed Lowland, Hybrid Seed Production, Upland Rice
  vaccinationStatus: string; // Insurance & RSBSA status: RSBSA Enrolled & PCIC Insured, etc.
  healthStatus: string; // Crop Stage: Seedling, Tillering, Panicle Initiation, Flowering, Harvesting, Fallow
  biosecurityScore: string; // GIS status: Georeferenced (GPS Polygon Mapped)
  registrationDate: string;
  focalPerson: string; // Assigned LFT Officer
  lat: number;
  lng: number;
  syncStatus: string;
  targetYieldMt?: number; // Projected yield in Metric Tons
  boundaryCoords?: [number, number][]; // GPS polygon boundary vertices [[lat, lng], ...]
  plantingDate?: string; // Date of Planting / Transplanting (e.g. 2026-08-10)
  croppingSeason?: string; // e.g. Wet Season (WS) 2026 (June – Nov 2026)
  irrigationAssociation?: string; // e.g. Balagawan Communal Irrigators Association (BCIA)
  farmerFamilyName?: string; // e.g. ALAS
  farmerGivenName?: string; // e.g. MARIO
  farmerSuffix?: string;
  farmerMiddleName?: string; // e.g. CABUG-OS
  birthday?: string; // e.g. 1949-05-16
  farmerSex?: string; // Female or Male. The older "sex" field below holds the tenure.
  farmerEmail?: string;
  farmLocation?: string; // e.g. BALAGAWAN or HINUNDAYAN
  seedType?: string; // INBRED / HYBRID / UNKNOWN
  commodity?: string; // Rice
  pestAdvisoryNotice?: string; // Pest & Disease observations
  farmerPhotoUrl?: string;
  landPhotoUrl?: string;
  photoUrl?: string; // Farmer ID Photo
  fieldPhotoUrl?: string; // Farm Field Photo
  photo_url?: string; // Supabase database column alias
  field_photo_url?: string; // Supabase database column alias
  rsbsa_no?: string; // Supabase rice_farm_records column alias
  residential_address?: string; // Supabase rice_farm_records column alias
  farm_area_ha?: number; // Supabase rice_farm_records column alias
  commodity_planted?: string; // Supabase rice_farm_records column alias
  season?: string; // Supabase rice_farm_records column alias
  gps_coordinates?: string; // Supabase rice_farm_records column alias
  is_pending_sync?: boolean; // Offline queue pending sync status
  isPendingSync?: boolean; // Offline queue pending sync status alias
  isArchived?: boolean; // Soft archive status
  is_archived?: boolean; // Supabase column alias for archive status
  customFields?: Record<string, string>; // Dynamic custom form fields persisted alongside parcel
  seasonalRecords?: SeasonalProductionRecord[]; // Master-Detail: Production records twice a year
}

export interface User {
  id?: string;
  username: string;
  role: 'Central Admin' | 'Barangay Focal Person';
  name: string;
  title: string;
  barangay?: string;
  assignedBarangays?: string[];
  photoUrl?: string;
  email?: string;
  contactNumber?: string;
  office?: string;
  scope?: string;
  status?: string;
}

export interface OfficialSignatory {
  id: string;
  roleLabel: string; // e.g. "Prepared & Verified by:", "Reviewed & Certified by:", "Noted & Approved by:", etc.
  name: string;
  title: string;
}

export interface LftAccount {
  id: string;
  authUserId?: string;
  name: string;
  barangay: string;
  assignedBarangays?: string[];
  username: string;
  contactNumber: string;
  terrain: string;
  areaHa: number;
  status: string;
  email?: string;
  puroks?: number;
  photoUrl?: string;
  password?: string;
}

export const isAccountActive = (status?: string): boolean => {
  if (!status) return true;
  const s = status.trim().toLowerCase();
  if (
    s.includes('inactive') ||
    s.includes('disabled') ||
    s.includes('pending') ||
    s.includes('deactivated') ||
    s.includes('suspended') ||
    s.includes('revoked') ||
    s === 'off'
  ) {
    return false;
  }
  return true;
};

export type Language = 'EN' | 'CEB';

export type SettingsTab = 'municipal' | 'appearance' | 'media' | 'gis' | 'check' | 'maintenance';
export type PortalTab = 'dashboard' | 'lft_dashboard' | 'brgy_dashboard' | 'map' | 'gis_measure' | 'eartags' | 'subsidies' | 'reports' | 'accounts' | 'photos' | 'evaluation' | 'settings' | 'legal_decrees' | 'barangays' | 'account' | 'registry_form' | 'harvest' | 'crop_health' | 'crop_advisor' | 'activity' | 'messages' | 'aid_programs' | 'aid_priority' | 'aid_stock' | 'aid_history' | 'landing_cms' | 'field_reports' | 'notices';

export type SubsidyCategory = 'Seedlings / Seeds' | 'Fertilizer' | 'Pesticide' | 'Farm Input Pack' | 'Cash / Voucher';

export interface GovernmentSubsidyProgram {
  id: string;
  title: string;
  category: SubsidyCategory;
  itemDescription: string;
  defaultQuantity: string;
  fundingSource: string;
  season: string;
  targetBarangay: string;
  distributionDate: string;
  status: 'Active' | 'Completed' | 'Upcoming';
  venue?: string;
  bring?: string;
  /** Shown on the public landing page while open or coming soon. */
  showPublic?: boolean;
  /** Priority and allocation rules of this program. Missing values use the defaults. */
  rules?: Partial<import('./data/aidRules').AidRules>;
  createdAt: string;
}

export interface SubsidyClaimRecord {
  id: string;
  programId: string;
  parcelTag: string;
  rsbsaNo: string;
  ownerName: string;
  barangay: string;
  claimed: boolean;
  inputType?: SubsidyCategory;
  itemGiven?: string;
  claimedAt: string;
  quantityReceived: string;
  slipOrVoucherNo?: string;
  recipientName?: string;
  releasedBy: string;
  remarks: string;
  updatedAt: string;
}

export interface SubsidyHistoryEntry {
  id: string;
  programId?: string;
  programTitle: string;
  fundingSource: string;
  parcelTag: string;
  rsbsaNo: string;
  ownerName: string;
  barangay: string;
  inputType: SubsidyCategory;
  itemGiven: string;
  quantityGiven: string;
  dateGiven: string;
  slipOrVoucherNo?: string;
  recipientName?: string;
  releasedBy: string;
  remarks: string;
  recordedAt: string;
}

export interface BackgroundPreset {
  id: string;
  url: string;
  name: string;
  timestamp: string;
  source: 'preset' | 'upload';
}

export interface ReportConfig {
  reportType: string;
  selectedBarangay: string;
  paperSize: 'a4' | 'long' | 'letter';
  orientation: 'portrait' | 'landscape';
  memoRef: string;
  subject: string;
  date: string;
  signatoryPrepared: string;
  signatoryPreparedTitle: string;
  signatoryReviewed: string;
  signatoryReviewedTitle: string;
  signatoryApproved: string;
  signatoryApprovedTitle: string;
}

export interface OfficeContactInfo {
  facebook?: string;
  schedule: string;
  hotline: string;
  mobile: string;
  email: string;
}

export interface MunicipalBrandingSettings {
  appearance?: import('./components/InterfaceEditor').Appearance;
  municipalityName: string;
  registryTitle: string;
  officeName: string;
  republicText?: string;
  provinceText?: string;
  mayorName?: string;
  silagoSealUrl?: string | null;
  bagOngSilagoLogoUrl?: string | null;
  daLogoUrl?: string | null;
}

export interface MandateCardItem {
  id: string;
  tag: string;
  title: string;
  description: string;
  iconName?: string;
}

export interface LandingPageConfig {
  publicLogos?: string[];
  // Hero Badges & Headlines
  heroBadge: string;
  heroPwaBadge: string;
  heroHeadline: string;
  heroDescription: string;
  heroReturnBtnText: string;
  heroReturnLftBtnText: string;
  heroSignInBtnText: string;

  // Hero Section Background Customization
  heroBgColor?: string;
  heroBgImageUrl?: string;
  heroBgOpacity?: number;
  heroBgBlur?: number;
  heroBgOverlayOpacity?: number;

  // Hero Right Logo Card & Logo Backing Customization
  heroCardBgColor?: string;
  heroCardBgImageUrl?: string;
  heroCardBgOpacity?: number;
  heroCardBgBlur?: number;
  heroCardBgOverlayOpacity?: number;
  heroLogoBackingColor?: string;
  heroCardTextTheme?: 'light' | 'dark';

  // Announcement Banner

  // Live Stats Labels & Season
  statLabelParcels: string;
  statLabelFarmers: string;
  statLabelBarangays: string;
  seasonYear: string;
  seasonLabel: string;

  // Role Access Cards
  adminPortalTag: string;
  adminPortalTitle: string;
  adminPortalDesc: string;
  adminPortalBtn: string;

  lftPortalTag: string;
  lftPortalTitle: string;
  lftPortalDesc: string;
  lftPortalBtn: string;

  publicPortalTag: string;
  publicPortalTitle: string;
  publicPortalDesc: string;
  publicPortalBtn: string;

  // Coverage Section
  coverageTag: string;
  coverageTitle: string;
  coverageDesc: string;
  filterAllLabel: string;
  filterCoastalLabel: string;
  filterInlandLabel: string;

  // LGU Field Operations Banner
  lftBannerTag: string;
  lftBannerTitle: string;
  lftBannerDesc: string;
  lftBannerBtn: string;

  // Dynamic Mandate / Partnership / Information Cards (Editable + Addable)
  mandateCards: MandateCardItem[];
  aboutTitle?: string;
  aboutText?: string;
  aboutImage?: string;
  galleryTitle?: string;
  galleryText?: string;
  gallery?: import('./data/landingContent').LandingPhoto[];
  videosTitle?: string;
  videosText?: string;
  videos?: import('./data/landingContent').LandingVideo[];
  /** Pictures and heading of the registry totals. */
  board?: Partial<import('./data/landingContent').LandingBoard>;
  /** The part of the About photo and the headline background that shows. */
  aboutView?: import('./data/photoView').PhotoView;
  heroView?: import('./data/photoView').PhotoView;
  announcements?: import('./data/announcements').Announcement[];
  /** Published notices and guides kept with the page while their own tables are not in the database. */
  officeNotices?: import('./utils/notices').PublicNotice[];
  officeGuides?: import('./data/guides').Guide[];
  /** Programs and laws for visitors, carried here while the public page function does not send them. */
  officePrograms?: unknown[];
  officeDecrees?: unknown[];
  /** Farmer records locked with each farmer's own access code. */
  officeFarmers?: import('./data/farmerCode').LockedRecord[];
  sections?: import('./data/landingContent').LandingSections;
  sectionOrder?: import('./data/landingContent').LandingBlock[];
  assistanceIntro?: string;
  assistanceSteps?: import('./data/landingContent').LandingStep[];
  priorityNote?: string;

  // Footer & Office Details
  footerOfficeName: string;
  footerOfficeSubtitle: string;
  footerOfficeAddress: string;
  footerNavTitle: string;
  footerNavAbout: string;
  footerNavDirectory: string;
  footerHoursTitle: string;
  footerPortalAccessTitle: string;
  footerPortalAccessDesc: string;
  footerPortalAccessBtn: string;
  footerCopyright: string;
}



