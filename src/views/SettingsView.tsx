import {officeFields,facebookUrl,useHeroImage} from '../components/PublicOffice';
import { LandingBarangays, LogoRow } from '../components/LandingControls';
import { PasswordFields, usePasswordFields } from '../components/PasswordFields';
import { DEFAULT_REGISTRY_PREFERENCES, MAP_LAYER_OPTIONS, normalizeRegistryPreferences, RegistryPreferences } from '../data/registryPreferences';
import React, { useState, useRef, useEffect } from 'react';
import { InterfaceEditor } from '../components/InterfaceEditor';
import { AnnouncementsEditor } from '../components/AnnouncementsEditor';
import { LandingContentEditor, PublicPageStatus, SectionSwitches } from '../components/LandingContentEditor';
import type { LandingContent } from '../components/LandingContentEditor';
import { LandingMediaEditor, mediaProblem } from '../components/LandingMediaEditor';
import { deleteLandingPhotos } from '../utils/landingMedia';
import { landingSteps } from '../data/landingContent';
import { DEFAULT_LANDING_PAGE_CONFIG, DEFAULT_MUNICIPAL_BRANDING, DEFAULT_OFFICE_CONTACT_INFO, useApp } from '../context/AppContext';
import { SilagoSeal, DaLogo, BagOngSilagoLogo, SlsuBadge, OfficialSealsTrio } from '../components/Seals';
import { MediaSettingsActions, PhotosView } from './PhotosView';
import { uploadHeroBackgroundImage } from '../components/HeroBackgroundEditor';
import { SLSU_EXTENSION_PRESETS, DEFAULT_SLSU_PHOTO } from '../data/photos';
import { getOfflinePendingFarms, uploadFarmPhoto, supabaseDb } from '../utils/supabaseClient';
import { LandingPageConfig } from '../types';
import {
  Settings as SettingsIcon,
  UserCheck,
  Lock,
  Building,
  Sliders,
  Database,
  Save,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Upload,
  Link as LinkIcon,
  RotateCcw,
  Download,
  Image as ImageIcon,
  Key,
  Shield,
  FileSpreadsheet,
  MapPin,
  Phone,
  Mail,
  Wheat,
  User,
  Users,
  Compass,
  Sparkles,
  ExternalLink,
  Check,
  Globe,
  Clock
} from 'lucide-react';

interface SettingsViewProps {
  onNavigateToLanding?: () => void;
  onManageBarangays: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onNavigateToLanding, onManageBarangays }) => {
  const {
    currentUser, registryPreferences, saveRegistryPreferences, seasons, isOnline, isRealtimeSyncing, offlineQueueCount, syncOfflineQueue, syncWithSupabase, resetParcels, flushAdminSettings, flushBarangayProfiles, getPendingSettings,
    updateCurrentUserProfile,
    updateCurrentUserPassword,
    adminProfile,
    updateAdminProfile,
    parcels,
    lftAccounts, barangayProfiles, legalDecrees, subsidyPrograms, subsidyClaims, subsidyHistory,
    language,
    setLanguage,
    slsuBadgeTag,
    setSlsuBadgeTag,
    slsuTopTags,
    setSlsuTopTags,
    slsuCenterTitle,
    setSlsuCenterTitle,
    slsuCenterSubtitle,
    setSlsuCenterSubtitle,
    slsuCaption,
    setSlsuCaption,
    slsuMotto,
    setSlsuMotto,
    slsuPhotoUrl,
    setSlsuPhotoUrl,
    slsuLayoutMode,
    setSlsuLayoutMode,
    resetSlsuDetails,
    settingsActiveSubTab,
    setSettingsActiveSubTab,
    officeContactInfo,
    updateOfficeContactInfo,
    resetOfficeContactInfo,
    municipalBranding,
    updateMunicipalBranding,
    resetMunicipalBranding,
    landingPageConfig,
    updateLandingPageConfig
  } = useApp();

  const isCentralAdmin = currentUser?.role === 'Central Admin';

  const [activeSubTab, setActiveSubTab] = useState<'appearance' | 'profile' | 'municipal' | 'featured_card' | 'display' | 'media' | 'landing' | 'gis' | 'maintenance'>(() => {
    return settingsActiveSubTab === 'featured_card' || settingsActiveSubTab === 'profile' ? 'media' : settingsActiveSubTab || 'landing';
  });

  useEffect(() => {
    if (settingsActiveSubTab && settingsActiveSubTab !== 'featured_card' && settingsActiveSubTab !== 'profile') {
      setActiveSubTab(settingsActiveSubTab);
    }
  }, [settingsActiveSubTab]);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const mediaActions = useRef<MediaSettingsActions>(null);
  const [settingsDraft, setSettingsDraft] = useState(registryPreferences);
  const [languageDraft, setLanguageDraft] = useState(language);
  const [savingSettings, setSavingSettings] = useState(false);
  const [queueVisible, setQueueVisible] = useState(false);
  const loadedPreferences = useRef(registryPreferences);
  useEffect(() => {
    const previous = loadedPreferences.current;
    loadedPreferences.current = registryPreferences;
    setSettingsDraft((draft) => Object.fromEntries(
      (Object.keys(registryPreferences) as (keyof RegistryPreferences)[]).map((key) => [
        key, Object.is(draft[key], previous[key]) ? registryPreferences[key] : draft[key]
      ])
    ) as unknown as RegistryPreferences);
  }, [registryPreferences]);
  useEffect(() => setLanguageDraft(language), [language]);

  const changePreference = <K extends keyof RegistryPreferences>(key: K, value: RegistryPreferences[K]) =>
    setSettingsDraft((previous) => ({ ...previous, [key]: value }));


  const { heroHeadline, heroDescription, heroBgImageUrl, heroBgOpacity, heroBgOverlayOpacity, heroBgBlur } = landingPageConfig;
  const [landingForm, setLandingForm] = useState<Pick<LandingPageConfig, 'heroHeadline' | 'heroDescription' | 'heroBgImageUrl' | 'heroBgOpacity' | 'heroBgOverlayOpacity' | 'heroBgBlur'>>(
    () => ({ heroHeadline, heroDescription, heroBgImageUrl, heroBgOpacity, heroBgOverlayOpacity, heroBgBlur })
  );
  const landingContent = ({ sections, assistanceIntro, assistanceSteps, priorityNote, mandateCards, aboutTitle, aboutText, aboutImage, galleryTitle, galleryText, gallery, videosTitle, videosText, videos, coverageTitle, footerOfficeName, footerOfficeSubtitle, footerOfficeAddress, footerCopyright }: LandingPageConfig): LandingContent =>
    ({ sections, assistanceIntro, assistanceSteps: landingSteps(assistanceSteps), priorityNote, mandateCards, aboutTitle, aboutText, aboutImage, galleryTitle, galleryText, gallery: gallery || [], videosTitle, videosText, videos: videos || [], coverageTitle, footerOfficeName, footerOfficeSubtitle, footerOfficeAddress, footerCopyright });
  const savedContent = JSON.stringify(landingContent(landingPageConfig));
  const [contentForm, setContentForm] = useState<LandingContent>(() => JSON.parse(savedContent));
  // Compared as text, so a background sync with the same content keeps what is being typed.
  useEffect(() => setContentForm(JSON.parse(savedContent)), [savedContent]);
  const changeContent = (change: Partial<LandingContent> | ((draft: LandingContent) => Partial<LandingContent>)) => setContentForm((draft) => ({ ...draft, ...(typeof change === 'function' ? change(draft) : change) }));
  const [uploadingLandingImage, setUploadingLandingImage] = useState(false);

  useEffect(() => {
    setLandingForm({ heroHeadline, heroDescription, heroBgImageUrl, heroBgOpacity, heroBgOverlayOpacity, heroBgBlur });
  }, [heroHeadline, heroDescription, heroBgImageUrl, heroBgOpacity, heroBgOverlayOpacity, heroBgBlur]);

  const handleLandingImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp','image/avif','image/gif'].includes(file.type) || file.size > 15 * 1024 * 1024) {
      showToast('error', 'Select an image file up to 15 MB.');
      return;
    }
    setUploadingLandingImage(true);
    try {
      const url = await uploadHeroBackgroundImage(file);
      setLandingForm((draft) => ({ ...draft, heroBgImageUrl: url,heroBgOpacity:100,heroBgOverlayOpacity:45,heroBgBlur:0 }));
    } catch {
      showToast('error', 'Unable to load the selected image.');
    } finally {
      setUploadingLandingImage(false);
    }
  };

  // Office Hours & Hotline Form State
  const [contactForm,setContactForm]=useState(()=>officeFields(officeContactInfo));
  useEffect(()=>setContactForm(officeFields(officeContactInfo)),[officeContactInfo]);
  const previewImage=useHeroImage(landingForm.heroBgImageUrl);
  const validContacts=()=>{
    if(contactForm.facebook.trim() && !facebookUrl(contactForm.facebook)){
      showToast('error','Enter an HTTPS Facebook page link or clear the field.');
      return false;
    }
    if(contactForm.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactForm.email.trim())){
      showToast('error','Enter a valid public email or leave it blank.');
      return false;
    }
    return true;
  };

  // Municipal Identity & Registry System Branding Form State
  const [brandingForm, setBrandingForm] = useState({
    municipalityName: municipalBranding?.municipalityName || 'Municipality of Silago',
    registryTitle: municipalBranding?.registryTitle || 'Rice Farm Registry',
    officeName: municipalBranding?.officeName || 'Municipal Agriculture Office',
    republicText: municipalBranding?.republicText || 'Republic of the Philippines',
    provinceText: municipalBranding?.provinceText || 'Province of Southern Leyte',
    mayorName: municipalBranding?.mayorName || 'Hon. Lemuel P. Honor',
    silagoSealUrl: municipalBranding?.silagoSealUrl || null,
    bagOngSilagoLogoUrl: municipalBranding?.bagOngSilagoLogoUrl || null,
    daLogoUrl: municipalBranding?.daLogoUrl || null
  });

  useEffect(() => {
    if (municipalBranding) {
      setBrandingForm({
        municipalityName: municipalBranding.municipalityName,
        registryTitle: municipalBranding.registryTitle,
        officeName: municipalBranding.officeName,
        republicText: municipalBranding.republicText,
        provinceText: municipalBranding.provinceText,
        mayorName: municipalBranding.mayorName,
        silagoSealUrl: municipalBranding.silagoSealUrl,
        bagOngSilagoLogoUrl: municipalBranding.bagOngSilagoLogoUrl,
        daLogoUrl: municipalBranding.daLogoUrl
      });
    }
  }, [municipalBranding]);

  // Sync with global subtab if changed from outside
  useEffect(() => {
    if (settingsActiveSubTab) {
      const nextTab = settingsActiveSubTab === 'featured_card' || settingsActiveSubTab === 'profile' ? 'media' : settingsActiveSubTab;
      setActiveSubTab(nextTab);
      if (nextTab !== settingsActiveSubTab) setSettingsActiveSubTab(nextTab);
    }
  }, [settingsActiveSubTab]);

  // Featured Landing Card form state
  const [featuredCardForm, setFeaturedCardForm] = useState({
    badgeTag: slsuBadgeTag || 'SILAGO RICE DEMONSTRATION COMPLEX',
    topTags: slsuTopTags || '• HIGH YIELD • CERTIFIED SEED • CLIMATE RESILIENT •',
    title: slsuCenterTitle || 'SILAGO RICE PRODUCTION & RESEARCH CENTER',
    subtitle: slsuCenterSubtitle || 'Silago Model Rice Farm & Certified Inbred Seed Complex',
    caption: slsuCaption || 'High-yield palay demonstration, climate-resilient inbred seed repository & farmer field school',
    motto: slsuMotto || '• CLIMATE RESILIENT • CERTIFIED SEED • HIGH YIELD •',
    photoUrl: slsuPhotoUrl,
    layoutMode: slsuLayoutMode || 'full'
  });
  const [customFeaturedUrlInput, setCustomFeaturedUrlInput] = useState('');
  const featuredPhotoFileRef = useRef<HTMLInputElement | null>(null);

  // Sync featuredCardForm when context values change
  useEffect(() => {
    setFeaturedCardForm({
      badgeTag: slsuBadgeTag || 'SILAGO RICE DEMONSTRATION COMPLEX',
      topTags: slsuTopTags || '• HIGH YIELD • CERTIFIED SEED • CLIMATE RESILIENT •',
      title: slsuCenterTitle || 'SILAGO RICE PRODUCTION & RESEARCH CENTER',
      subtitle: slsuCenterSubtitle || 'Silago Model Rice Farm & Certified Inbred Seed Complex',
      caption: slsuCaption || 'High-yield palay demonstration, climate-resilient inbred seed repository & farmer field school',
      motto: slsuMotto || '• CLIMATE RESILIENT • CERTIFIED SEED • HIGH YIELD •',
      photoUrl: slsuPhotoUrl,
      layoutMode: slsuLayoutMode || 'full'
    });
  }, [slsuBadgeTag, slsuTopTags, slsuCenterTitle, slsuCenterSubtitle, slsuCaption, slsuMotto, slsuPhotoUrl, slsuLayoutMode]);

  // LFT specific state
  const [lftSubTab, setLftSubTab] = useState<'profile' | 'password' | 'territory' | 'display'>('profile');
  const [lftName, setLftName] = useState(currentUser?.name || 'Wella S. Bongons');
  const [lftTitle, setLftTitle] = useState(currentUser?.title || 'Local Farmer Technician (LFT)');
  const [lftContact, setLftContact] = useState(currentUser?.contactNumber || '0917-234-5678');
  const [lftEmail, setLftEmail] = useState(currentUser?.email || 'wella.bongons@silago-agriculture.gov.ph');
  const [lftPhoto, setLftPhoto] = useState(currentUser?.photoUrl || '');

  const lftPhotoFileRef = useRef<HTMLInputElement | null>(null);

  // Sync LFT state on user change
  useEffect(() => {
    if (currentUser && currentUser.role !== 'Central Admin') {
      setLftName(currentUser.name || '');
      setLftTitle(currentUser.title || 'Local Farmer Technician (LFT)');
      setLftContact(currentUser.contactNumber || '');
      setLftEmail(currentUser.email || '');
      setLftPhoto(currentUser.photoUrl || '');
    }
  }, [currentUser]);

  // Profile Form State (Admin)
  const [profileForm, setProfileForm] = useState({
    name: adminProfile.name || 'Engr. Arnaldo M. Valdez',
    title: adminProfile.title || 'Municipal Agriculturist / Municipal LFT Coordinator',
    office: adminProfile.office || 'Office of the Municipal Agricultural Services',
    email: adminProfile.email || 'arnaldo.valdez@silago-agriculture.gov.ph',
    contactNumber: adminProfile.contactNumber || '0917-888-2345',
    photoUrl: adminProfile.photoUrl || ''
  });

  // Password Change State (Admin)
  const secrets = usePasswordFields(currentUser?.username, currentUser?.email);

  // Municipal Info State (stored in Cloud Database)
  const [municipalInfo, setMunicipalInfo] = useState({
    republic: 'Republic of the Philippines',
    province: 'Province of Southern Leyte',
    municipality: 'Municipality of Silago',
    office: 'Office of the Municipal Agricultural Services',
    mayor: 'Hon. Lemuel P. Honor',
    standardBagWeightKg: 50
  });

  useEffect(() => {
    supabaseDb.getSetting<typeof municipalInfo>('silago_municipal_settings').then((saved) => {
      if (saved) {
        setMunicipalInfo(saved);
      }
    });
  }, []);

  const photoFileRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.name.trim()) {
      showToast('error', 'Administrator name cannot be empty.');
      return;
    }
    updateAdminProfile(profileForm);
    showToast('success', 'Central Administrator profile updated successfully.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = secrets.read();
    if (!values || !values.current) return;
    const passwordError = await updateCurrentUserPassword(values.current, values.next, values.repeat);
    if (passwordError) {
      showToast('error', passwordError);
      return;
    }
    secrets.clear();
    showToast('success', 'Administrative security password has been changed successfully in cloud database.');
  };

  const handleSaveBranding = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    updateMunicipalBranding(brandingForm);
    setMunicipalInfo((prev) => ({
      ...prev,
      municipality: brandingForm.municipalityName,
      office: brandingForm.officeName,
      republic: brandingForm.republicText,
      province: brandingForm.provinceText,
      mayor: brandingForm.mayorName
    }));
    supabaseDb.setSetting('silago_municipal_settings', {
      ...municipalInfo,
      municipality: brandingForm.municipalityName,
      office: brandingForm.officeName,
      republic: brandingForm.republicText,
      province: brandingForm.provinceText,
      mayor: brandingForm.mayorName
    });
    showToast('success', 'Municipal Identity & Registry System Branding saved successfully to cloud database.');
  };

  const handleResetBranding = () => {
    if (window.confirm('Reset all Municipal Branding (Municipality Seal, Bag-ong Silago Logo, and System Titles) to official Silago defaults?')) {
      resetMunicipalBranding();
      setBrandingForm({
        municipalityName: 'Municipality of Silago',
        registryTitle: 'Rice Farm Registry',
        officeName: 'Municipal Agriculture Office',
        republicText: 'Republic of the Philippines',
        provinceText: 'Province of Southern Leyte',
        mayorName: 'Hon. Lemuel P. Honor',
        silagoSealUrl: null,
        bagOngSilagoLogoUrl: null,
        daLogoUrl: null
      });


      showToast('success', 'Branding reset to official municipal defaults.');
    }
  };

  const handleSaveMunicipalInfo = (e: React.FormEvent) => {
    e.preventDefault();
    supabaseDb.setSetting('silago_municipal_settings', municipalInfo);
    showToast('success', 'Municipal Registry & Office jurisdiction settings saved to cloud database.');
  };

  const handleSaveOfficeContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if(!validContacts())return;
    updateOfficeContactInfo(officeFields(contactForm));
    try {
      const synced=await flushAdminSettings();
      showToast(synced?'success':'error',synced?'Office contact details published.':'Contact changes are waiting for cloud sync.');
    }catch{showToast('error','Could not publish contacts. Please retry.')}
  };
  const handleResetOfficeContact = () => {
    if(window.confirm('Restore default office contacts?')){
      resetOfficeContactInfo();
      setContactForm(officeFields(DEFAULT_OFFICE_CONTACT_INFO));
    }
  };

  const handleSaveFeaturedCard = (e: React.FormEvent) => {
    e.preventDefault();
    setSlsuBadgeTag(featuredCardForm.badgeTag.trim() || 'SILAGO RICE DEMONSTRATION COMPLEX');
    setSlsuTopTags(featuredCardForm.topTags.trim() || '• HIGH YIELD • CERTIFIED SEED • CLIMATE RESILIENT •');
    setSlsuCenterTitle(featuredCardForm.title.trim() || 'SILAGO RICE PRODUCTION & RESEARCH CENTER');
    setSlsuCenterSubtitle(featuredCardForm.subtitle.trim() || 'Silago Model Rice Farm & Certified Inbred Seed Complex');
    setSlsuCaption(featuredCardForm.caption.trim() || 'High-yield palay demonstration, climate-resilient inbred seed repository & farmer field school');
    setSlsuMotto(featuredCardForm.motto.trim() || '• CLIMATE RESILIENT • CERTIFIED SEED • HIGH YIELD •');
    setSlsuPhotoUrl(featuredCardForm.photoUrl);
    setSlsuLayoutMode(featuredCardForm.layoutMode);
    showToast('success', 'Landing page featured card content & showcase settings updated successfully!');
  };

  const handleResetFeaturedCard = () => {
    if (window.confirm('Reset featured landing card to standard municipal defaults?')) {
      resetSlsuDetails();
      setFeaturedCardForm({
        badgeTag: 'SILAGO RICE DEMONSTRATION COMPLEX',
        topTags: '• HIGH YIELD • CERTIFIED SEED • CLIMATE RESILIENT •',
        title: 'SILAGO RICE PRODUCTION & RESEARCH CENTER',
        subtitle: 'Silago Model Rice Farm & Certified Inbred Seed Complex',
        caption: 'High-yield palay demonstration, climate-resilient inbred seed repository & farmer field school',
        motto: '• CLIMATE RESILIENT • CERTIFIED SEED • HIGH YIELD •',
        photoUrl: DEFAULT_SLSU_PHOTO,
        layoutMode: 'full'
      });
      showToast('success', 'Featured card restored to defaults.');
    }
  };

  const handleFeaturedPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('error', 'Photo must be under 15MB.');
      return;
    }
    try {
      const publicUrl = await uploadFarmPhoto(file, 'slsu_featured_demo_card');
      setFeaturedCardForm((prev) => ({ ...prev, photoUrl: publicUrl, layoutMode: 'full' }));
      setSlsuPhotoUrl(publicUrl);
      setSlsuLayoutMode('full');
      showToast('success', 'Featured card photo uploaded to cloud storage.');
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setFeaturedCardForm((prev) => ({ ...prev, photoUrl: dataUrl, layoutMode: 'full' }));
          setSlsuPhotoUrl(dataUrl);
          setSlsuLayoutMode('full');
          showToast('success', 'Featured card photo applied.');
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleApplyCustomFeaturedPhotoUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customFeaturedUrlInput.trim()) return;
    setFeaturedCardForm((prev) => ({ ...prev, photoUrl: customFeaturedUrlInput.trim(), layoutMode: 'full' }));
    setSlsuPhotoUrl(customFeaturedUrlInput.trim());
    setSlsuLayoutMode('full');
    setCustomFeaturedUrlInput('');
    showToast('success', 'Direct photo URL applied.');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const publicUrl = await uploadFarmPhoto(file, 'admin_profile_photo');
      setProfileForm((prev) => ({ ...prev, photoUrl: publicUrl }));
      updateAdminProfile({ photoUrl: publicUrl });
      showToast('success', 'Profile photo uploaded to cloud storage.');
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setProfileForm((prev) => ({ ...prev, photoUrl: dataUrl }));
          updateAdminProfile({ photoUrl: dataUrl });
          showToast('success', 'Profile photo uploaded.');
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleExportDataJson = () => {
    const backupData = {
      exportedAt: new Date().toISOString(),
      parcelsCount: parcels.length,
      lftAccountsCount: lftAccounts.length,
      parcels,
      lftAccounts,
      adminProfile
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `silago-rice-registry-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Full system registry exported as JSON backup.');
  };

  const handleExportParcelsCsv = () => {
    if (parcels.length === 0) {
      showToast('error', 'No farm records available to export.');
      return;
    }
    const headers = ['Tag Number', 'RSBSA ID', 'Farmer Name', 'Barangay', 'Purok', 'Variety', 'Area (Ha)', 'Tenure', 'Agro-Ecosystem', 'Status', 'Date'];
    const rows = parcels.map((p) => [
      p.tagNumber,
      `"${p.swineNameOrId || ''}"`,
      `"${p.raiserName || ''}"`,
      `"${p.barangay || ''}"`,
      `"${p.purok || ''}"`,
      `"${p.breed || ''}"`,
      p.weightKg,
      `"${p.sex || ''}"`,
      `"${p.purpose || ''}"`,
      `"${p.healthStatus || ''}"`,
      p.registrationDate
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `silago-rice-parcels-masterlist-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Rice farm records exported to CSV.');
  };

  // LFT specific handlers & calculations
  const handleSaveLftProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lftName.trim()) {
      showToast('error', 'Officer name cannot be empty.');
      return;
    }
    updateCurrentUserProfile({
      name: lftName.trim(),
      title: lftTitle.trim(),
      contactNumber: lftContact.trim(),
      email: lftEmail.trim(),
      photoUrl: lftPhoto
    });
    showToast('success', 'LFT Officer profile details updated successfully.');
  };

  const handleLftChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const values=secrets.read();
    if (!values?.current) return;
    const passwordError = await updateCurrentUserPassword(values.current,values.next,values.repeat);
    if (passwordError) {
      showToast('error', passwordError);
      return;
    }
    secrets.clear();
    showToast('success', 'LFT account password updated successfully.');
  };

  const handleLftPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const cleanUsername = (currentUser?.username || currentUser?.name || 'lft_officer').replace(/[^a-zA-Z0-9_-]/g, '_');
      const publicUrl = await uploadFarmPhoto(file, `lft_profile_${cleanUsername}`);
      setLftPhoto(publicUrl);
      updateCurrentUserProfile({ photoUrl: publicUrl });
      showToast('success', 'LFT profile photo uploaded to cloud storage.');
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setLftPhoto(dataUrl);
          updateCurrentUserProfile({ photoUrl: dataUrl });
          showToast('success', 'LFT profile photo updated successfully.');
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const assignedList = currentUser?.assignedBarangays && currentUser.assignedBarangays.length > 0
    ? currentUser.assignedBarangays
    : currentUser?.barangay
      ? currentUser.barangay.split(',').map((b) => b.trim())
      : ['Salvacion', 'Laguma', 'Pd2', 'Pd1', 'Sap-ang'];

  const lftParcels = parcels.filter((p) => assignedList.includes(p.barangay));
  const lftTotalArea = lftParcels.reduce((acc, p) => acc + (p.weightKg || 0), 0);
  const lftRsbsaCount = lftParcels.filter((p) => p.swineNameOrId && p.swineNameOrId.trim().length > 0).length;

  // Render dedicated LFT Account Settings if user is not Central Admin
  if (!isCentralAdmin) {
    return (
      <div className="space-y-6">
        {/* Hidden File Input for LFT Avatar */}
        <input
          type="file"
          ref={lftPhotoFileRef}
          accept="image/*"
          onChange={handleLftPhotoUpload}
          className="hidden"
        />

        {/* Floating Notification */}
        {notification && (
          <div
            className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-top-3 ${
              notification.type === 'success'
                ? 'bg-emerald-500 text-white border-emerald-400'
                : 'bg-rose-500 text-white border-rose-400'
            }`}
          >
            {notification.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{notification.message}</span>
          </div>
        )}

        {/* 1. LFT Header Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0 ring-1 ring-emerald-100">
                <Shield className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-widest bg-emerald-50 text-emerald-800 border border-emerald-100 px-2.5 py-0.5 rounded-md">
                    AUTHORIZED LFT ACCOUNT
                  </span>
                  <span className="text-[10px] font-semibold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">
                    Field Technician
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  LFT Account &amp; Profile Settings
                </h2>
                <p className="text-sm text-slate-500 max-w-2xl leading-relaxed">
                  Manage your personal technician profile, official contact phone, security password, and review your assigned territorial jurisdiction.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Logged in as: <strong className="text-slate-900 font-bold">{currentUser?.name || 'Local Farmer Technician'}</strong>
              </div>
            </div>
          </div>

          {/* Sub-tab Navigation */}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-200 flex-wrap">
            <button
              type="button"
              onClick={() => setLftSubTab('profile')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 cursor-pointer ${
                lftSubTab === 'profile'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Officer Profile &amp; Contact</span>
            </button>

            <button
              type="button"
              onClick={() => setLftSubTab('password')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 cursor-pointer ${
                lftSubTab === 'password'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>Security &amp; Password</span>
            </button>

            <button
              type="button"
              onClick={() => setLftSubTab('territory')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 cursor-pointer ${
                lftSubTab === 'territory'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Building className="w-4 h-4" />
              <span>Field Territory ({assignedList.length} Barangays)</span>
            </button>

            <button
              type="button"
              onClick={() => setLftSubTab('display')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 cursor-pointer ${
                lftSubTab === 'display'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Language</span>
            </button>
          </div>
        </div>

        {/* 2. Sub-tab Content for LFT */}

        {/* Tab 1: Profile & Contact */}
        {lftSubTab === 'profile' && (
          <form onSubmit={handleSaveLftProfile} className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Technician Profile &amp; Field Identity</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your name and contact number appear on registered rice farm receipts and official records.
                </p>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Profile Changes</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Photo Upload Box */}
              <div className="lg:col-span-1 flex flex-col items-center justify-center p-6 border border-dashed border-slate-300 rounded-2xl bg-slate-50/50 space-y-3 text-center">
                <div className="w-24 h-24 rounded-2xl bg-slate-200 text-slate-500 font-bold flex items-center justify-center text-3xl overflow-hidden border-2 border-white shadow-md relative group">
                  {lftPhoto ? (
                    <img src={lftPhoto} alt="LFT Avatar" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <span>{lftName.charAt(0) || 'L'}</span>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-700">Official Officer Photo</p>
                  <p className="text-[11px] text-slate-500">JPG or PNG, max 2MB recommended</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => lftPhotoFileRef.current?.click()}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold shadow-2xs flex items-center gap-1 cursor-pointer"
                  >
                    <Upload size={13} />
                    <span>Upload</span>
                  </button>
                  {lftPhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setLftPhoto('');
                        updateCurrentUserProfile({ photoUrl: '' });
                      }}
                      className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Form Fields */}
              <div className="lg:col-span-2 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Full Officer Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={lftName}
                      onChange={(e) => setLftName(e.target.value)}
                      placeholder="e.g. Wella S. Bongons"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-sm font-medium text-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Official Title / Designation
                    </label>
                    <input
                      type="text"
                      value={lftTitle}
                      onChange={(e) => setLftTitle(e.target.value)}
                      placeholder="e.g. Local Farmer Technician (LFT)"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-sm font-medium text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Mobile Contact Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={lftContact}
                        onChange={(e) => setLftContact(e.target.value)}
                        placeholder="e.g. 0917-234-5678"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-sm font-medium text-slate-800"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Official Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={lftEmail}
                        onChange={(e) => setLftEmail(e.target.value)}
                        placeholder="e.g. wella.bongons@silago-agriculture.gov.ph"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 text-sm font-medium text-slate-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Assigned Field Jurisdiction
                    </label>
                    <div className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 truncate">
                      {assignedList.join(', ')}
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Territory assignments are configured by the Central Admin.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* Tab 2: Security & Password */}
        {lftSubTab === 'password' && (
          <form onSubmit={handleLftChangePassword} className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Account Security &amp; Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update your authentication credentials for logging in to the LFT Portal.
                </p>
              </div>
              <button
                type="submit" disabled={!secrets.valid}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Update Password</span>
              </button>
            </div>

              <PasswordFields fields={secrets} current />
          </form>
        )}

        {/* Tab 3: Territory & Jurisdiction */}
        {lftSubTab === 'territory' && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-6">
            <div>
              <h3 className="text-lg font-bold text-slate-800">Assigned Field Territory &amp; Rice Coverage</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Overview of municipal barangays assigned to your field inspection and farmer verification duties.
              </p>
            </div>

            {/* Metric Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-blue-50/60 border border-blue-100">
                <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider block">
                  Registered Rice Farms
                </span>
                <span className="text-3xl font-black text-[#0b2545] font-serif mt-1 block">
                  {lftParcels.length}
                </span>
                <span className="text-xs text-slate-500 mt-1 block">
                  Within your assigned barangays
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-emerald-50/60 border border-emerald-100">
                <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                  Mapped Hectares (Ha)
                </span>
                <span className="text-3xl font-black text-emerald-900 font-serif mt-1 block">
                  {lftTotalArea.toFixed(2)} ha
                </span>
                <span className="text-xs text-slate-500 mt-1 block">
                  Total productive rice area
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-purple-50/60 border border-purple-100">
                <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider block">
                  RSBSA Verified Farmers
                </span>
                <span className="text-3xl font-black text-purple-900 font-serif mt-1 block">
                  {lftRsbsaCount}
                </span>
                <span className="text-xs text-slate-500 mt-1 block">
                  Enrolled in DA National Registry
                </span>
              </div>
            </div>

            {/* Barangay Badges */}
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Assigned Barangay Registry
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {assignedList.map((bg) => {
                  const bgCount = lftParcels.filter((p) => p.barangay === bg).length;
                  const bgArea = lftParcels
                    .filter((p) => p.barangay === bg)
                    .reduce((acc, p) => acc + (p.weightKg || 0), 0);
                  return (
                    <div key={bg} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-white hover:shadow-xs transition">
                      <div className="flex items-center gap-1.5 text-blue-600 mb-1">
                        <MapPin size={14} />
                        <span className="font-bold text-xs text-slate-900 truncate">{bg}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {bgCount} farms • {bgArea.toFixed(1)} ha
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Wheat className="w-4 h-4 text-amber-600" />
                <span>Ready to conduct on-site farm mapping or add new RSBSA registrations?</span>
              </div>
              <span className="text-[11px] font-bold text-blue-600">
                Click "+ Add Rice Farm Registration" in the sidebar anytime.
              </span>
            </div>
          </div>
        )}

        {/* Tab 4: Display & Language */}
        {lftSubTab === 'display' && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-6">
            <div>
              <h3 className="text-lg font-bold text-slate-800">Language Preferences</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose the language used on your field tablet or desktop.
              </p>
            </div>

            {/* Language Selection */}
            <div className="p-5 border border-slate-200 rounded-2xl space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-slate-800">Interface Language</h4>
                  <p className="text-xs text-slate-500">Switch between English and Cebuano / Bisaya terminology</p>
                </div>
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage('EN');
                      showToast('success', 'Language set to English.');
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      language === 'EN' ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage('CEB');
                      showToast('success', 'Pinulongan gi-ilis sa Sinugboanon / Bisaya.');
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      language === 'CEB' ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Cebuano
                  </button>
                </div>
              </div>
            </div>


          </div>
        )}
      </div>
    );
  }

  const preferenceGroups = {
    municipal: ['activeSeason', 'agriculturistName', 'agriculturistTitle'],
    landing: ['showBarangayDirectory', 'showLegalRepository'],
    gis: ['mapLayer', 'mapLatitude', 'mapLongitude', 'mapZoom', 'areaPrecision', 'parcelPrefix'],
    display: ['dateFormat', 'uppercaseNames']
  } as const;
  const settingsTabs = [
    ['appearance', 'Logos & Interface'],
    ['municipal', 'Municipal Registry & Office Setup'],
    ['landing', 'Landing Page & Public Portal'],
    ['media', 'Branding, Seals & Media'],
    ['gis', 'GIS Map & Registry Defaults'],
    ['maintenance', 'Data Sync, Backup & Maintenance'],
    ['display', 'Language & Interface Preferences']
  ] as const;
  const preferenceKeys = activeSubTab in preferenceGroups
    ? preferenceGroups[activeSubTab as keyof typeof preferenceGroups] : [];
  const inputStyle = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
  const panelStyle = 'space-y-4 rounded-xl border border-blue-100 bg-white p-4 shadow-sm';
  const actionStyle = 'rounded-md border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50';
  const pendingSettings = activeSubTab === 'maintenance' ? getPendingSettings() : [];
  const resetSettingsDraft = () => {
    const defaults = Object.fromEntries(preferenceKeys.map((key) => [key, DEFAULT_REGISTRY_PREFERENCES[key]]));
    setSettingsDraft((previous) => ({ ...previous, ...defaults }));
    if (activeSubTab === 'municipal') {
      setBrandingForm({ ...brandingForm, ...DEFAULT_MUNICIPAL_BRANDING, silagoSealUrl: brandingForm.silagoSealUrl, bagOngSilagoLogoUrl: brandingForm.bagOngSilagoLogoUrl, daLogoUrl: brandingForm.daLogoUrl });
      setContactForm(officeFields(DEFAULT_OFFICE_CONTACT_INFO));
    }
    if (activeSubTab === 'landing') {
      // Photos and videos have no default to go back to, so they stay.
      setContentForm((draft) => ({ ...landingContent(DEFAULT_LANDING_PAGE_CONFIG), aboutImage: draft.aboutImage, gallery: draft.gallery, videos: draft.videos }));
      setLandingForm({

        heroHeadline: DEFAULT_LANDING_PAGE_CONFIG.heroHeadline,
        heroDescription: DEFAULT_LANDING_PAGE_CONFIG.heroDescription,
        heroBgImageUrl: DEFAULT_LANDING_PAGE_CONFIG.heroBgImageUrl
      });
    }
    if (activeSubTab === 'display') setLanguageDraft('EN');
    if (activeSubTab === 'media') { mediaActions.current?.reset(); return; }
    showToast('success', 'Defaults loaded. Save All Changes to apply them.');
  };

  const saveSettings = async () => {
    if (!isCentralAdmin) return;
    if (activeSubTab === 'media') { mediaActions.current?.save(); return; }
    setSavingSettings(true);
    try {
      if (activeSubTab === 'municipal') {
        if(!validContacts())return;
        updateMunicipalBranding(brandingForm);
        updateOfficeContactInfo(officeFields(contactForm));
      }
      if(activeSubTab==='landing' && landingForm.heroBgImageUrl?.trim() && !/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(landingForm.heroBgImageUrl.trim())){
        showToast('error','Use an HTTPS image link or upload a photo.');
        return;
      }
      if (activeSubTab === 'landing' && mediaProblem(contentForm)) { showToast('error', mediaProblem(contentForm)); return; }
      const photosBefore = [landingPageConfig.aboutImage, ...(landingPageConfig.gallery || []).map((photo) => photo.url)];
      if (activeSubTab === 'landing') updateLandingPageConfig({
        ...landingForm,
        ...contentForm,
        assistanceSteps: landingSteps(contentForm.assistanceSteps),
        mandateCards: contentForm.mandateCards.filter((card) => card.title.trim()),
        heroHeadline: landingForm.heroHeadline.trim(),
        heroDescription: landingForm.heroDescription.trim(),
        heroBgImageUrl: landingForm.heroBgImageUrl?.trim() || ''
      });
      if (activeSubTab === 'display') setLanguage(languageDraft);
      const normalized = normalizeRegistryPreferences(settingsDraft);
      const changes = Object.fromEntries(preferenceKeys.map((key) => [key, normalized[key]]));
      setSettingsDraft((draft) => ({ ...draft, ...changes }));
      const synced = await saveRegistryPreferences(changes);
      const contentSynced = await flushAdminSettings();
      if (activeSubTab === 'landing' && contentSynced) await deleteLandingPhotos(photosBefore, [contentForm.aboutImage, ...(contentForm.gallery || []).map((photo) => photo.url)]).catch(() => {});
      showToast('success', synced && contentSynced ? 'Settings saved.' : 'Settings saved on this device. Cloud sync is pending.');
    } catch {
      showToast('error', 'Settings could not be saved. Please try again.');
    } finally {
      setSavingSettings(false);
    }
  };

  const syncSettings = async () => {
    setSavingSettings(true);
    try {
      await syncOfflineQueue();
      await syncWithSupabase();
      const settingsSynced = await flushAdminSettings();
      const profilesSynced = await flushBarangayProfiles();
      const pending = getOfflinePendingFarms().length;
      showToast('success', pending || !settingsSynced || !profilesSynced ? 'Sync checked. Some updates are still pending.' : 'Sync check complete.');
    } catch {
      showToast('error', 'Sync could not finish. Please try again.');
    } finally { setSavingSettings(false); }
  };

  const exportBackup = (format: 'json' | 'csv') => {
    const csvCell = (value: unknown) => {
      const field = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
      return '"' + (/^[=+@\-]/.test(field) && typeof value !== 'number' ? "'" : '') + field.replace(/"/g, '""') + '"';
    };
    const columns = [...new Set(parcels.flatMap((parcel) => Object.keys(parcel)))];
    const body = format === 'json'
      ? JSON.stringify({ exportedAt: new Date().toISOString(), parcels, preferences: registryPreferences, barangayProfiles, municipalBranding, officeContactInfo, landingPageConfig, legalDecrees, subsidyPrograms, subsidyClaims, subsidyHistory, pendingFarms: getOfflinePendingFarms() }, null, 2)
      : [columns.map(csvCell).join(','), ...parcels.map((parcel) => columns.map((key) => csvCell(parcel[key as keyof typeof parcel])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([body], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `silago-registry-backup.${format}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-3">
      {/* Hidden File Input for Avatar */}
      <input
        type="file"
        ref={photoFileRef}
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Floating Notification */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-top-3 ${
            notification.type === 'success'
              ? 'bg-emerald-500 text-white border-emerald-400'
              : 'bg-rose-500 text-white border-rose-400'
          }`}
        >
          {notification.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{notification.message}</span>
        </div>
      )}

      <section className="sticky top-0 z-20 space-y-2 rounded-xl border border-blue-100 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-blue-950">Settings</h1>
          {activeSubTab !== 'appearance' && activeSubTab !== 'maintenance' && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={resetSettingsDraft} disabled={activeSubTab === 'landing' && uploadingLandingImage} className={actionStyle}>Reset Defaults</button>
            <button type="button" disabled={savingSettings || (activeSubTab === 'landing' && uploadingLandingImage)} onClick={saveSettings} className="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{savingSettings ? 'Saving…' : 'Save All Changes'}</button>
          </div>}
        </div>
        <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 lg:grid-cols-3">
          {settingsTabs.map(([id, label]) => <button key={id} type="button" aria-pressed={activeSubTab === id} onClick={() => {
            setActiveSubTab(id);
            if (id !== 'appearance' && id !== 'gis' && id !== 'maintenance') setSettingsActiveSubTab(id);
          }} className="rounded-md px-2 py-1.5 text-left text-xs font-semibold text-blue-900 hover:bg-blue-50 aria-pressed:bg-blue-700 aria-pressed:text-white">{label}</button>)}
        </nav>
      </section>

      {activeSubTab === 'appearance' && <InterfaceEditor />}
      {activeSubTab === 'media' && <PhotosView initialTab="all" actionsRef={mediaActions} />}

      {activeSubTab === 'municipal' && <section className={panelStyle}>
        <h2 className="font-bold text-blue-950">Official Report Signatory &amp; Cropping Season</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Municipal Agriculturist Name<input className={inputStyle} value={settingsDraft.agriculturistName} onChange={(e) => changePreference('agriculturistName', e.target.value)} /></label>
          <label className="text-sm">Signatory Title<input className={inputStyle} value={settingsDraft.agriculturistTitle} onChange={(e) => changePreference('agriculturistTitle', e.target.value)} /></label>
          <label className="text-sm">Active Cropping Season &amp; Year<input list="registry-settings-seasons" className={inputStyle} value={settingsDraft.activeSeason} onChange={(e) => changePreference('activeSeason', e.target.value)} /><datalist id="registry-settings-seasons">{seasons.map((season) => <option key={season} value={season} />)}</datalist></label>
        </div>
      </section>}

      {activeSubTab === 'landing' && <PublicPageStatus />}
      {activeSubTab === 'landing' && <nav aria-label="Parts of the landing page" className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-100 bg-white p-3 text-sm shadow-sm">
        <span className="mr-1 font-semibold">Go to</span>
        {([['edit-updates', 'Updates'], ['edit-headline', 'Headline and background'], ['edit-visibility', 'Show or hide'], ['edit-about', 'About'], ['edit-gallery', 'Photos'], ['edit-videos', 'Videos'], ['edit-steps', 'How to get help'], ['edit-cards', 'Information cards'], ['edit-footer', 'Footer']] as const).map(([id, name]) =>
          <button key={id} type="button" className="rounded-md px-2 py-1.5 font-semibold text-blue-800 underline hover:bg-blue-50" onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}>{name}</button>)}
      </nav>}
      {activeSubTab === 'landing' && <div id="edit-updates" className="scroll-mt-80 sm:scroll-mt-44"><AnnouncementsEditor /></div>}
      {activeSubTab === 'landing' && <section className={panelStyle} aria-label="Landing Page & Public Portal">
        <div className="space-y-2"><LogoRow logos={landingPageConfig.publicLogos}/><button type="button" className="text-sm font-semibold text-emerald-800 underline" onClick={()=>setActiveSubTab('appearance')}>Manage shared logos in Logos &amp; Interface</button>
          <button type="button" className="ml-4 text-sm font-semibold text-emerald-800 underline" onClick={()=>setActiveSubTab('municipal')}>Edit office name, hours and contact numbers</button></div>
        <LandingBarangays/>
        <div id="edit-headline" className="scroll-mt-80 sm:scroll-mt-44 grid gap-3">
          <label className="text-sm font-semibold text-slate-800">Hero Headline
            <input className={inputStyle} value={landingForm.heroHeadline} onChange={(e) => setLandingForm((draft) => ({ ...draft, heroHeadline: e.target.value }))} />
          </label>
          <label className="text-sm font-semibold text-slate-800">Hero Subtext
            <textarea rows={3} className={inputStyle} value={landingForm.heroDescription} onChange={(e) => setLandingForm((draft) => ({ ...draft, heroDescription: e.target.value }))} />
          </label>
        </div>
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <label className="block text-sm font-semibold text-blue-950">Background Showcase Image
            <input type="url" className={inputStyle} value={landingForm.heroBgImageUrl?.startsWith('data:') ? '' : landingForm.heroBgImageUrl || ''}
              placeholder={landingForm.heroBgImageUrl?.startsWith('data:') ? 'Uploaded image' : 'Paste an image URL'}
              onChange={(e) => setLandingForm((draft) => ({ ...draft, heroBgImageUrl: e.target.value }))} />
          </label>
          {previewImage && <div className="relative isolate overflow-hidden rounded-lg bg-emerald-950 px-6 py-12">
            <img src={previewImage} alt="Background showcase preview" className="absolute inset-0 h-full w-full object-cover" style={{opacity:(landingForm.heroBgOpacity??90)/100,filter:'blur('+(landingForm.heroBgBlur??0)+'px)'}}/>
            <div className="absolute inset-0 bg-black" style={{opacity:(landingForm.heroBgOverlayOpacity??45)/100}}/>
            <strong className="relative text-xl text-white">{landingForm.heroHeadline}</strong>
          </div>}
          {landingForm.heroBgImageUrl && <div className="grid gap-4 sm:grid-cols-3">
            {(['heroBgOpacity','heroBgOverlayOpacity','heroBgBlur'] as const).map((key,i)=>{
              const value=landingForm[key]??[90,45,0][i];
              return <label key={key} className="text-xs font-semibold">{['Image visibility','Dark overlay','Blur'][i]} · {value}{i===2?'px':'%'}
                <input type="range" className="block w-full accent-emerald-700" min={0} max={i===2?16:100} value={value} onChange={e=>setLandingForm({...landingForm,[key]:Number(e.target.value)})}/>
              </label>
            })}
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span className="sr-only">Upload background showcase image</span>
              <input type="file" accept="image/*" disabled={uploadingLandingImage} onChange={handleLandingImageUpload}
                className="max-w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-semibold file:text-blue-800" />
            </label>
            {uploadingLandingImage && <span role="status" className="text-xs text-slate-600">Loading image…</span>}
            {landingForm.heroBgImageUrl && <button type="button" className={actionStyle} disabled={uploadingLandingImage}
              onClick={() => setLandingForm((draft) => ({ ...draft, heroBgImageUrl: '' }))}>Remove Image</button>}
          </div>
        </div>
        <fieldset id="edit-visibility" className="scroll-mt-80 sm:scroll-mt-44 border-t border-slate-100 pt-3">
          <legend className="pr-2 text-sm font-semibold text-blue-950">Public Section Visibility</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {([
              ['showBarangayDirectory', 'Barangay Directory'],
              ['showLegalRepository', 'Law Repository']
            ] as const).map(([key, label]) => <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={settingsDraft[key]} onChange={(e) => changePreference(key, e.target.checked)} />{label}</label>)}
            <SectionSwitches form={contentForm} onChange={changeContent} />
          </div>
          <p className="mt-2 text-xs text-slate-600">Open assistance programs come from Assistance Programs. Turn on “Show on the landing page” in the program.</p>
        </fieldset>
        <LandingMediaEditor form={contentForm} onChange={changeContent} onBusy={setUploadingLandingImage} />
        <LandingContentEditor form={contentForm} onChange={changeContent} />
        <button type="button" className={actionStyle} onClick={onManageBarangays}>Open full barangay directory →</button>
      </section>}

      {activeSubTab === 'gis' && <section className={panelStyle}>
        <h2 className="font-bold text-blue-950">GIS Map &amp; Registry Defaults</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">Default Map Layer<select className={inputStyle} value={settingsDraft.mapLayer} onChange={(e) => changePreference('mapLayer', e.target.value as RegistryPreferences['mapLayer'])}>
            {Object.entries(MAP_LAYER_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {([
            ['mapLatitude', 'Map Center Latitude', -85, 85, 'any'],
            ['mapLongitude', 'Map Center Longitude', -180, 180, 'any'],
            ['mapZoom', 'Map Zoom', 3, 19, 1],
            ['areaPrecision', 'Hectare Decimal Places', 0, 4, 1]
          ] as const).map(([key, label, min, max, step]) => <label key={key} className="text-sm">{label}<input className={inputStyle} type="number" min={min} max={max} step={step} value={Number.isNaN(settingsDraft[key]) ? '' : settingsDraft[key]} onChange={(e) => changePreference(key, e.target.valueAsNumber)} /></label>)}
          <label className="text-sm">New Parcel ID Prefix<input className={inputStyle} maxLength={24} value={settingsDraft.parcelPrefix} onChange={(e) => changePreference('parcelPrefix', e.target.value.toUpperCase())} /></label>
        </div>
      </section>}

      {activeSubTab === 'maintenance' && <section className={panelStyle}>
        <h2 className="font-bold text-blue-950">Data Sync, Backup &amp; Maintenance</h2>
        <p role="status" className="text-sm text-slate-700">{isOnline ? 'Online' : 'Offline'} · {offlineQueueCount} farm updates pending · {pendingSettings.length} settings or barangay updates pending{isRealtimeSyncing ? ' · Syncing' : ''}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionStyle} disabled={!isOnline || savingSettings || isRealtimeSyncing} onClick={syncSettings}>{savingSettings ? 'Syncing…' : 'Sync Now with Supabase'}</button>
          <button type="button" className={actionStyle} onClick={() => exportBackup('json')}>Export Full JSON Backup</button>
          <button type="button" className={actionStyle} onClick={() => exportBackup('csv')}>Export Full CSV Backup</button>
          <button type="button" className={actionStyle} aria-expanded={queueVisible} onClick={() => setQueueVisible(!queueVisible)}>View Pending Sync Queue</button>
          <button type="button" className={actionStyle} onClick={() => {
            if (!window.confirm('Clear the downloaded farm records on this device? Pending updates will be kept.')) return;
            resetParcels();
            localStorage.removeItem('silago_rice_parcels');
            showToast('success', 'Local farm cache cleared.');
          }}>Clear Local Cache</button>
        </div>
        {queueVisible && <ul className="space-y-1 text-sm text-slate-700">
          {pendingSettings.map((setting) => <li key={setting}>{setting.replace(/^silago_/, '').replace(/_/g, ' ')}</li>)}
          {getOfflinePendingFarms().map((farm) => <li key={farm.tagNumber}>{farm.tagNumber} · {farm.barangay}</li>)}
          {!pendingSettings.length && !getOfflinePendingFarms().length && <li>No updates are pending.</li>}
        </ul>}
      </section>}

      {/* ============================================================ */}
      {/* SUB-TAB 1: ADMINISTRATOR PROFILE & PASSWORD                 */}
      {/* ============================================================ */}
      {activeSubTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Column 1: Profile Avatar Card */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5 text-center flex flex-col items-center justify-between">
            <div className="space-y-4 w-full">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                ADMINISTRATIVE IDENTITY
              </span>

              <div className="relative group w-28 h-28 mx-auto">
                <div className="w-28 h-28 rounded-3xl bg-emerald-700 text-white font-black text-3xl flex items-center justify-center overflow-hidden border-4 border-slate-100 shadow-md">
                  {profileForm.photoUrl ? (
                    <img
                      src={profileForm.photoUrl}
                      alt={profileForm.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span>{profileForm.name.charAt(0)}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => photoFileRef.current?.click()}
                  className="absolute bottom-0 right-0 p-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-2xl shadow-lg border-2 border-white transition cursor-pointer"
                  title="Upload profile photo"
                >
                  <Upload size={14} />
                </button>
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 font-serif">{profileForm.name}</h3>
                <p className="text-xs text-blue-600 font-medium mt-0.5">{profileForm.title}</p>
                <p className="text-[11px] text-slate-500 mt-1">{profileForm.office}</p>
              </div>

              <div className="pt-2 border-t border-slate-100 text-left space-y-2 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Account Role:</span>
                  <span className="font-bold text-slate-800 bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md">
                    Central Admin
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Security Level:</span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                    Full Clearance (Level 1)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Silago Jurisdiction:</span>
                  <span className="font-bold text-slate-700">15 Barangays</span>
                </div>
              </div>
            </div>

            <div className="w-full space-y-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => photoFileRef.current?.click()}
                className="w-full py-2.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Upload size={14} />
                <span>Upload New Photo from Device</span>
              </button>
            </div>
          </div>

          {/* Column 2: Edit Profile Form */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5 lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">Official Profile Information</h3>
              </div>
              <span className="text-[11px] text-slate-400">Displays on certificates &amp; reports</span>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Full Name with Honorific / Title</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-medium"
                    placeholder="e.g. Engr. Arnaldo M. Valdez"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Official Designation / Position</label>
                  <input
                    type="text"
                    value={profileForm.title}
                    onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden"
                    placeholder="e.g. Municipal Agriculturist / Coordinator"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Department / Office</label>
                <input
                  type="text"
                  value={profileForm.office}
                  onChange={(e) => setProfileForm({ ...profileForm, office: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden"
                  placeholder="e.g. Office of the Municipal Agricultural Services"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Official Government Email</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden"
                    placeholder="officer@silago-agriculture.gov.ph"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Direct Contact Hotline</label>
                  <input
                    type="text"
                    value={profileForm.contactNumber}
                    onChange={(e) => setProfileForm({ ...profileForm, contactNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden"
                    placeholder="0917-888-2345"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Avatar Image Web Link (Optional)</label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={profileForm.photoUrl}
                    onChange={(e) => setProfileForm({ ...profileForm, photoUrl: e.target.value })}
                    placeholder="https://example.com/avatar.jpg"
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-mono"
                  />
                  {profileForm.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setProfileForm({ ...profileForm, photoUrl: '' })}
                      className="px-3 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <Save size={14} />
                  <span>Save Profile Updates</span>
                </button>
              </div>
            </form>

            {/* Password Management Box */}
            <div className="pt-6 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Key className="w-5 h-5 text-amber-600" />
                  <h3 className="font-bold text-sm text-slate-900">Change Administrative Password</h3>
                </div>

              </div>

              <form onSubmit={handleChangePassword} className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
<PasswordFields fields={secrets} current />

                <div className="flex items-center justify-between pt-1">

                  <button
type="submit" disabled={!secrets.valid}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Lock size={13} />
                    <span>Update Password</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 2: MUNICIPAL REGISTRY & OFFICE SETUP                 */}
      {/* ============================================================ */}
      {activeSubTab === 'municipal' && (
        <div className="space-y-6">
          {/* ============================================================ */}
          {/* CARD 1: OFFICIAL MUNICIPAL IDENTITY & REGISTRY SYSTEM BRANDING */}
          {/* ============================================================ */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-2xl border border-emerald-200">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base text-slate-900">
                      Municipal Identity &amp; Registry Branding
                    </h3>
                    <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                      Central Admin
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adjust the Municipality Name, Registry Title, and Agriculture Office across the system.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetBranding}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-slate-200 hover:border-rose-200 transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                title="Reset branding text to official Silago defaults"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Defaults</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Form Controls (7 cols) */}
              <div className="lg:col-span-7 space-y-5">
        <div className="space-y-2"><LogoRow logos={landingPageConfig.publicLogos}/><button type="button" className="text-sm font-semibold text-emerald-800 underline" onClick={()=>setActiveSubTab('appearance')}>Manage shared logos in Logos &amp; Interface</button></div>

                {/* 3 Text Adjustment Fields */}
                <div className="space-y-3.5">
                  {/* Item 3: Municipality Name */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>Municipality Name</span>
                      <span className="text-[10.5px] text-slate-400 font-normal">(e.g. Municipality of Silago)</span>
                    </label>
                    <input
                      type="text"
                      value={brandingForm.municipalityName}
                      onChange={(e) => setBrandingForm({ ...brandingForm, municipalityName: e.target.value })}
                      placeholder="Municipality of Silago"
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    <p className="text-[10.5px] text-slate-400">
                      Official local government unit name shown on portal masthead, sidebar, and reports.
                    </p>
                  </div>

                  {/* Item 4: Registry Title */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>Rice Farm Registry Title</span>
                      <span className="text-[10.5px] text-slate-400 font-normal">(e.g. Rice Farm Registry)</span>
                    </label>
                    <input
                      type="text"
                      value={brandingForm.registryTitle}
                      onChange={(e) => setBrandingForm({ ...brandingForm, registryTitle: e.target.value })}
                      placeholder="Rice Farm Registry"
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    <p className="text-[10.5px] text-slate-400">
                      Primary registry title shown across portal mastheads, sidebar brand, and document headers.
                    </p>
                  </div>

                  {/* Item 5: Office Name */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <span>Municipal Agriculture Office</span>
                      <span className="text-[10.5px] text-slate-400 font-normal">(e.g. Municipal Agriculture Office)</span>
                    </label>
                    <input
                      type="text"
                      value={brandingForm.officeName}
                      onChange={(e) => setBrandingForm({ ...brandingForm, officeName: e.target.value })}
                      placeholder="Municipal Agriculture Office"
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    <p className="text-[10.5px] text-slate-400">
                      Agriculture department or DA unit administering this registry.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    Saves to municipal central database and syncs across all devices.
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveBranding()}
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
                  >
                    <Save size={14} />
                    <span>Save Branding Adjustments</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Live Visual Preview Card (5 cols) */}
              <div className="lg:col-span-5 flex flex-col justify-start">
                <div className="w-full text-center mb-2">
                  <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
                    Live Preview (Landing Card Representation)
                  </span>
                </div>

                <div className="w-full relative flex min-h-[300px] flex-col items-center justify-center overflow-hidden rounded-[2rem] border border-emerald-900/30 bg-gradient-to-b from-[#0f3d2a] to-[#072418] p-6 text-center shadow-xl">
                  {/* Decorative background border */}
                  <div className="pointer-events-none absolute inset-3 rounded-[1.5rem] border border-white/10" />

                  <OfficialSealsTrio className="justify-center"/>
                  <div className="relative mt-4 flex items-center justify-center gap-3">

                    <div className="text-left">
                      <span className="block text-[9.5px] font-bold uppercase tracking-[0.18em] text-lime-200">
                        {brandingForm.municipalityName || 'Municipality of Silago'}
                      </span>
                      <span className="mt-0.5 block font-serif text-base font-bold leading-tight text-white">
                        {brandingForm.registryTitle || 'Rice Farm Registry'}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-emerald-50/70">
                        {brandingForm.officeName || 'Municipal Agriculture Office'}
                      </span>
                    </div>
                  </div>

                  {/* Sidebar Header Snippet Preview */}
                  <div className="mt-4 w-full bg-black/30 rounded-xl p-2.5 border border-white/10 text-left">
                    <span className="text-[9px] uppercase tracking-wider text-emerald-400 font-bold block">
                      Sidebar Masthead:
                    </span>
                    <span className="text-xs font-bold text-white block mt-0.5 truncate">
                      {brandingForm.registryTitle || 'Rice Farm Registry'}
                    </span>
                    <span className="text-[10px] text-slate-300 block truncate">
                      {brandingForm.municipalityName} • {brandingForm.officeName}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* CARD 2: JURISDICTION & LETTERHEAD */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building className="w-5 h-5 text-blue-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">Official Municipal Jurisdiction &amp; Letterhead</h3>
                <p className="text-xs text-slate-500">Defines header text across generated endorsement letters and registry masterlists</p>
              </div>
            </div>
            <OfficialSealsTrio />
          </div>

          <form onSubmit={handleSaveMunicipalInfo} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Country Line Header</label>
                <input
                  type="text"
                  value={municipalInfo.republic}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, republic: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Province Header</label>
                <input
                  type="text"
                  value={municipalInfo.province}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, province: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Municipality Title</label>
                <input
                  type="text"
                  value={municipalInfo.municipality}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, municipality: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Municipal Department / Office</label>
                <input
                  type="text"
                  value={municipalInfo.office}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, office: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Incumbent Municipal Mayor</label>
                <input
                  type="text"
                  value={municipalInfo.mayor}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, mayor: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Standard Rice Cavan / Bag Weight (kg)</label>
                <input
                  type="number"
                  value={municipalInfo.standardBagWeightKg}
                  onChange={(e) => setMunicipalInfo({ ...municipalInfo, standardBagWeightKg: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-hidden font-mono"
                />
                <span className="text-[10.5px] text-slate-400 block">Standard DA conversion: 1 Metric Ton (MT) = 20 Bags (50kg each)</span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
              >
                <Save size={14} />
                <span>Save Municipal Information</span>
              </button>
            </div>
          </form>

          {/* ============================================================ */}
          {/* OFFICE HOURS & PUBLIC CONTACT HOTLINES CONFIGURATION         */}
          {/* ============================================================ */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-slate-900">Office Hours &amp; Public Contact Hotlines</h3>
                    <span className="text-[9.5px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                      Central Admin Managed
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure the official operational hours, telephone hotlines, mobile lines, and public assistance email.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetOfficeContact}
                className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl border border-slate-200 transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                title="Reset to official DA Silago defaults"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>Reset Defaults</span>
              </button>
            </div>

            <form onSubmit={handleSaveOfficeContact} className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* 1. Schedule */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Official Office Schedule</span>
                  </label>
                  <input
                    type="text"
                    value={contactForm.schedule}
                    onChange={(e) => setContactForm({ ...contactForm, schedule: e.target.value })}
                    placeholder="e.g. Monday – Friday: 8:00 AM – 5:00 PM"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-hidden"
                  />
                  <span className="text-[10px] text-slate-400 block">Regular government working hours &amp; public assistance days</span>
                </div>

                {/* 2. Landline Hotline */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-blue-600" />
                    <span>Landline Hotline Number</span>
                  </label>
                  <input
                    type="text"
                    value={contactForm.hotline}
                    onChange={(e) => setContactForm({ ...contactForm, hotline: e.target.value })}
                    placeholder="e.g. (053) 572-8812"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-hidden font-mono"
                  />
                  <span className="text-[10px] text-slate-400 block">Municipal Agriculture Office landline telephone</span>
                </div>

                {/* 3. Mobile Hotline */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Official Mobile Hotline</span>
                  </label>
                  <input
                    type="text"
                    value={contactForm.mobile}
                    onChange={(e) => setContactForm({ ...contactForm, mobile: e.target.value })}
                    placeholder="e.g. 0917-822-4911"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-hidden font-mono"
                  />
                  <span className="text-[10px] text-slate-400 block">Emergency &amp; SMS advisory hotline for farmers</span>
                </div>

                {/* 4. Official Email */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>Public Contact Email</span>
                  </label>
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    placeholder="e.g. agri.silago@southernleyte.gov.ph"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-hidden"
                  />
                  <span className="text-[10px] text-slate-400 block">Inquiries, endorsements &amp; official correspondence</span>
                </div>
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Facebook Page
                  <input type="url" className={inputStyle} placeholder="https://www.facebook.com/YourPage" value={contactForm.facebook} onChange={e=>setContactForm({...contactForm,facebook:e.target.value})}/>
                </label>
                <div className="sm:col-span-2 flex gap-3 items-center flex-wrap text-xs">
                  Clear any field to hide it on the public landing page.
                  <button type="button" className={actionStyle} onClick={()=>setContactForm({...contactForm,hotline:'',mobile:''})}>Remove both hotlines</button>
                  {facebookUrl(contactForm.facebook) && <a className="underline" href={facebookUrl(contactForm.facebook)} target="_blank" rel="noopener noreferrer">Preview Facebook page</a>}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-slate-200">
                <span className="text-[11px] text-slate-500">
                  Settings are stored in the municipal central database and synced across administrative tools.
                </span>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <Save size={14} />
                  <span>Save Office Hours &amp; Hotline</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 3: LANDING PAGE FEATURED CARD (CENTRAL ADMIN)        */}
      {/* ============================================================ */}
      {activeSubTab === 'featured_card' && (
        <div className="space-y-6">
          {/* Hidden File Input for Card Image */}
          <input
            type="file"
            ref={featuredPhotoFileRef}
            accept="image/*"
            onChange={handleFeaturedPhotoUpload}
            className="hidden"
          />

          {/* Section Header Card */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-md">
                <Sparkles className="w-6 h-6 text-amber-100" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-md">
                    PUBLIC HERO SHOWCASE
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Synchronized
                  </span>
                </div>
                <h3 className="font-serif font-black text-lg sm:text-xl text-[#0b2545]">
                  Landing Page Featured Card Configuration
                </h3>
                <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
                  Manage the official palay research complex showcase card shown on the public landing page hero section. Changes update live across public and administrative portals.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetFeaturedCard}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-rose-600 font-bold text-xs rounded-xl border border-slate-200 transition flex items-center gap-1.5 cursor-pointer"
                title="Restore standard DA-MAO municipal default content"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Defaults</span>
              </button>
            </div>
          </div>

          {/* Two-Column Form & Real-Time Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Columns: The Edit Form */}
            <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm space-y-6">
              <form onSubmit={handleSaveFeaturedCard} className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">Card Content &amp; Headlines</h4>
                    <p className="text-xs text-slate-500">Configure all 6 public showcase labels in exact display order</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">All fields required</span>
                </div>

                <div className="space-y-4">
                  {/* Field 1: Badge Header */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        <span>Badge Header</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Top Pill Header
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      value={featuredCardForm.badgeTag}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, badgeTag: e.target.value })}
                      placeholder="e.g. SILAGO RICE DEMONSTRATION COMPLEX"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xs font-bold text-slate-900"
                    />
                    <p className="text-[11px] text-slate-500">
                      Top-level municipal status tag shown in the glowing pill badge at the card's top left.
                    </p>
                  </div>

                  {/* Field 2: Sub-tagline (Top Tags) */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span>Sub-tagline (Top Tags)</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Top Tags
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      value={featuredCardForm.topTags}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, topTags: e.target.value })}
                      placeholder="e.g. • HIGH YIELD • CERTIFIED SEED • CLIMATE RESILIENT •"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none text-xs font-mono font-bold text-amber-700"
                    />
                    <p className="text-[11px] text-slate-500">
                      Secondary headline tags rendered directly under the top badge with high visibility.
                    </p>
                  </div>

                  {/* Field 3: Main Facility Title */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                        <span>Main Facility Title</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Primary Title
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      value={featuredCardForm.title}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, title: e.target.value })}
                      placeholder="e.g. SILAGO RICE PRODUCTION & RESEARCH CENTER"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none text-xs font-serif font-black uppercase tracking-wider text-slate-900"
                    />
                    <p className="text-[11px] text-slate-500">
                      Primary golden headline displayed prominently in the center of the showcase card.
                    </p>
                  </div>

                  {/* Field 4: Complex Subtitle */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                        <span>Complex Subtitle</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Secondary Heading
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      value={featuredCardForm.subtitle}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, subtitle: e.target.value })}
                      placeholder="e.g. Silago Model Rice Farm & Certified Inbred Seed Complex"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none text-xs font-bold text-slate-900"
                    />
                    <p className="text-[11px] text-slate-500">
                      Defines the complex facility scope, research trials, or breeding seed nursery name.
                    </p>
                  </div>

                  {/* Field 5: Description / Subtitle Details */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        <span>Description / Subtitle Details</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Details &amp; Summary
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      required
                      value={featuredCardForm.caption}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, caption: e.target.value })}
                      placeholder="e.g. High-yield palay demonstration, climate-resilient inbred seed repository & farmer field school"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xs font-medium text-slate-800 leading-relaxed"
                    />
                    <p className="text-[11px] text-slate-500">
                      Summary of high-yield palay demonstration plots, inbred seed repositories, and field schools.
                    </p>
                  </div>

                  {/* Field 6: Bottom Tagline / Highlights */}
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span>Bottom Tagline / Highlights</span>
                        <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Bottom Highlights
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      value={featuredCardForm.motto}
                      onChange={(e) => setFeaturedCardForm({ ...featuredCardForm, motto: e.target.value })}
                      placeholder="e.g. • CLIMATE RESILIENT • CERTIFIED SEED • HIGH YIELD •"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none text-xs font-mono font-bold text-amber-700"
                    />
                    <p className="text-[11px] text-slate-500">
                      Core agricultural highlights displayed at the bottom of the card with bullet formatting.
                    </p>
                  </div>
                </div>

                {/* Media & Layout Options */}
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-xs text-slate-900">Showcase Photography &amp; Layout Mode</h4>
                      <p className="text-[11px] text-slate-500">Select demonstration photo and visual overlay style</p>
                    </div>
                  </div>

                  {/* Layout mode switcher */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFeaturedCardForm({ ...featuredCardForm, layoutMode: 'full' })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        featuredCardForm.layoutMode === 'full'
                          ? 'bg-amber-50 border-amber-500 text-amber-950 font-bold ring-1 ring-amber-400'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs">Full Photo Overlay</span>
                        {featuredCardForm.layoutMode === 'full' && <CheckCircle2 className="w-4 h-4 text-amber-600" />}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 font-normal">
                        Full-bleed backdrop with dark gradient readability layer
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFeaturedCardForm({ ...featuredCardForm, layoutMode: 'banner' })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        featuredCardForm.layoutMode === 'banner'
                          ? 'bg-blue-50 border-blue-500 text-blue-950 font-bold ring-1 ring-blue-400'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs">Top Banner Header</span>
                        {featuredCardForm.layoutMode === 'banner' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 font-normal">
                        Banner photo header above information card body
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFeaturedCardForm({ ...featuredCardForm, layoutMode: 'seal' })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        featuredCardForm.layoutMode === 'seal'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold ring-1 ring-emerald-400'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs">Heraldic Seal Only</span>
                        {featuredCardForm.layoutMode === 'seal' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 font-normal">
                        Classic official heraldic seal with high-contrast background
                      </p>
                    </button>
                  </div>

                  {/* Photo Upload and URL inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <strong className="block font-bold text-slate-800 text-xs">Upload Photo File</strong>
                      <p className="text-[11px] text-slate-500">
                        Upload custom model rice farm, plot trials, or nursery photography.
                      </p>
                      <button
                        type="button"
                        onClick={() => featuredPhotoFileRef.current?.click()}
                        className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Photo File</span>
                      </button>
                    </div>

                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <strong className="block font-bold text-slate-800 text-xs">Direct Web Image URL</strong>
                      <p className="text-[11px] text-slate-500">
                        Or enter direct HTTPS URL to municipal image asset.
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="url"
                          value={customFeaturedUrlInput}
                          onChange={(e) => setCustomFeaturedUrlInput(e.target.value)}
                          placeholder="https://example.com/photo.jpg"
                          className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCustomFeaturedPhotoUrl}
                          disabled={!customFeaturedUrlInput.trim()}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white font-bold text-xs rounded-lg cursor-pointer transition shrink-0"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Presets */}
                  <div className="space-y-2 pt-1">
                    <label className="font-bold text-slate-800 text-xs block">
                      Quick Select Silago Agricultural Showcase Presets:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SLSU_EXTENSION_PRESETS.map((preset) => {
                        const isSelected = featuredCardForm.photoUrl === preset.url;
                        return (
                          <div
                            key={preset.id}
                            onClick={() => {
                              setFeaturedCardForm({ ...featuredCardForm, photoUrl: preset.url, layoutMode: 'full' });
                            }}
                            className={`group relative rounded-xl overflow-hidden border-2 cursor-pointer transition ${
                              isSelected ? 'border-amber-500 ring-2 ring-amber-400' : 'border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            <img
                              src={preset.url}
                              alt={preset.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-16 object-cover"
                            />
                            <div className="p-1 bg-slate-900/90 text-white">
                              <span className="text-[9px] font-bold block truncate">{preset.name}</span>
                            </div>
                            {isSelected && (
                              <div className="absolute top-1 right-1 bg-amber-500 text-white p-0.5 rounded-full shadow">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Form Action Buttons */}
                <div className="pt-4 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3">
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Click Save to publish changes immediately to the Landing Page.</span>
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Featured Card Configuration</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Right 5 Columns: Sticky Live Real-Time Preview */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-2">
                    <Eye className="w-4 h-4 text-blue-600" />
                    <span>Real-Time Live Card Preview</span>
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Live Feedback
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  This preview renders the actual component matching what visitors and farmers see on the homepage.
                </p>

                {/* Preview Container */}
                <div className="p-3 bg-slate-900 rounded-2xl flex justify-center border border-slate-800">
                  <div className="w-full max-w-sm">
                    <SlsuBadge
                      overrideData={{
                        title: featuredCardForm.title,
                        subtitle: featuredCardForm.subtitle,
                        caption: featuredCardForm.caption,
                        motto: featuredCardForm.motto,
                        badgeTag: featuredCardForm.badgeTag,
                        topTags: featuredCardForm.topTags,
                        photoUrl: featuredCardForm.photoUrl,
                        layoutMode: featuredCardForm.layoutMode
                      }}
                      previewOnly
                    />
                  </div>
                </div>

                {/* Card Placement & Quick Public Link */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium">Card Status:</span>
                    <span className="font-bold text-emerald-600 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Active &amp; Published
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium">Placement:</span>
                    <span className="font-bold text-slate-800">Landing Page Hero (Right)</span>
                  </div>

                  {onNavigateToLanding && (
                    <button
                      type="button"
                      onClick={onNavigateToLanding}
                      className="w-full py-2.5 mt-2 bg-slate-100 hover:bg-slate-200 text-slate-800 hover:text-blue-700 font-bold text-xs rounded-xl border border-slate-200 transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 text-sky-600" />
                      <span>View on Public Landing Page</span>
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </button>
                  )}
                </div>
              </div>

              {/* Dynamic Storage Specification Summary */}
              <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200 text-xs space-y-2">
                <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider block">
                  Configuration Persistence Specification:
                </span>
                <ul className="space-y-1 text-[11px] text-slate-600">
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                    <span><strong>Badge Header:</strong> Saved to silago_slsu_badge_tag</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span><strong>Sub-tagline:</strong> Saved to silago_slsu_top_tags</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span><strong>Main Facility Title:</strong> Saved to silago_slsu_center_title</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                    <span><strong>Complex Subtitle:</strong> Saved to silago_slsu_center_subtitle</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                    <span><strong>Description:</strong> Saved to silago_slsu_caption</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span><strong>Bottom Tagline:</strong> Saved to silago_slsu_motto</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'display' && <section className={panelStyle}>
        <h2 className="font-bold text-blue-950">Language &amp; Interface Preferences</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Default Language<select className={inputStyle} value={languageDraft} onChange={(e) => setLanguageDraft(e.target.value === 'CEB' ? 'CEB' : 'EN')}><option value="EN">English</option><option value="CEB">Cebuano (Bisaya)</option></select></label>
          <label className="text-sm">Date Format<select className={inputStyle} value={settingsDraft.dateFormat} onChange={(e) => changePreference('dateFormat', e.target.value as RegistryPreferences['dateFormat'])}><option value="MDY">MM/DD/YYYY</option><option value="DMY">DD/MM/YYYY</option><option value="ISO">YYYY-MM-DD</option></select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settingsDraft.uppercaseNames} onChange={(e) => changePreference('uppercaseNames', e.target.checked)} />Display farmer names in uppercase</label>
        </div>
      </section>}
    </div>
  );
};
