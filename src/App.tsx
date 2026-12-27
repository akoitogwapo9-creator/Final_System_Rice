import {StaffSecurity} from './components/StaffSecurity';
import { AID_TABS, AidTabs } from './components/AidTabs';
import { OfficeAuditView } from './views/OfficeAuditView';
import { CropAdvisorView } from './views/CropAdvisorView';
import { ActivityLogView, CropHealthView, HarvestReadyView } from './views/OfficeViews';
import { MessagesView, useOfficeMessages } from './views/MessagesView';
import { IMPORT_EVENT } from './components/ImportRecords';
import { pageNames, useLivePage, VisitorPresence } from './components/LivePage';
import { LandingPage } from './components/LandingPage';
import { groupRegistryRows } from './data/officeRegistry';
import { OfficeDistributionView } from './views/OfficeDistributionView';
import React, { useState, useEffect, useRef } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { isPasswordRecoveryLocation, PasswordRecoveryPage } from './views/PasswordRecoveryPage';
import { LoginModal } from './components/LoginModal';
import { SignInToast } from './components/SignInToast';
import { ParcelDetailModal } from './components/ParcelDetailModal';
import { ParcelDetailErrorBoundary } from './components/ParcelDetailErrorBoundary';
import { BarangayDetailModal } from './components/BarangayDetailModal';
import { AddParcelModal } from './components/AddParcelModal';
import { AfterPlanting, AfterRegistration } from './components/AfterRegistration';
import { CropPlantingModal } from './components/CropPlantingModal';
import { RegistryLogos, sidebarColor } from './components/InterfaceEditor';
import { DaLogo, SilagoSeal, BagOngSilagoLogo, OfficialSealsTrio } from './components/Seals';
import { DashboardView } from './views/DashboardView';
import { LftDashboardView } from './views/LftDashboardView';
import { MapView } from './views/MapView';
import { FieldReportsView } from './views/FieldReportsView';
import { NoticesView } from './views/NoticesView';
import { FarmerPage } from './views/FarmerPage';
import { GisMeasureView } from './views/GisMeasureView';
import { DatabaseView } from './views/DatabaseView';
import { SubsidiesView } from './views/SubsidiesView';
import { ReportsView } from './views/ReportsView';
import { AccountsView } from './views/AccountsView';
import { EvaluationView } from './views/EvaluationView';
import { SettingsView } from './views/SettingsView';
import { IdleSignOut } from './components/IdleSignOut';
import { isLandingPart, LandingManagerView } from './views/LandingManagerView';
import type { LandingPart } from './views/LandingManagerView';
import { AccountView } from './views/AccountView';
import { BarangaysView, LegalDecreesView, RegistryFormCustomizationView } from './views/AdminManagementViews';
import { FarmParcel, Barangay, PortalTab, SettingsTab, User } from './types';
import { BARANGAYS, isUserAuthorizedForBarangay } from './data/barangays';
import { UnifiedSidebarNav } from './components/UnifiedSidebarNav';
import { ASSISTANT_EVENT, RiceSsistantChat } from './components/RiceSsistantChat';
import { RiceSsistantLogo } from './components/RiceSsistantLogo';
import { SafeImage } from './components/SafeImage';
import { supabase, clearTabSession } from './supabase';
import {
  clearSessionUserKeys,
  clearSessionActiveTab,
  clearLegacyLocalAuthStorage
} from './utils/sessionAuth';
import { PWAInstallButton } from './components/common/PWAInstallButton';
import {
  LayoutDashboard,
  Compass,
  Wheat,
  FileText,
  Users,
  Image,
  Printer,
  LogOut,
  Globe,
  PlusCircle,
  Menu,
  X,
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
  Download,
  Shield,
  MessageSquare
} from 'lucide-react';

const fieldSections = [['map','GIS Rice Map'],['eartags','Rice Farm Records'],['subsidies','Agricultural Assistance'],['reports','Print Official Reports']] as const;
const PUBLIC_PORTAL_TABS: PortalTab[] = [];

const AppContent: React.FC = () => {
  const {
    currentUser,
    setCurrentUser,
    isAuthLoading,
    parcels,
    addParcel,
    updateParcel,
    deleteParcel,
    language,
    setLanguage,
    t,
    bgPhotoUrl,
    bgOpacity,
    bgBlur,
    bgActive,
    adminProfile,
    municipalBranding,
    setSettingsActiveSubTab,
    permissions,
    realtimeStatus,
    offlineQueueCount,
    isOnline,
    syncOfflineQueue,
    syncNotification,
    registryPreferences,
    setSyncNotification,
    activeTab,
    setActiveTab
  } = useApp();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Role permissions check
  const isCentralAdmin = currentUser?.role === 'Central Admin';

  const [viewMode, setViewMode] = useState<'landing' | 'portal'>('landing');
  const [landingPart, setLandingPart] = useState<LandingPart>('headline');
  const explorationKey = currentUser && permissions.isLftOfficer
    ? 'silago.explored.v1.' + currentUser.username : '';
  const [progress, setProgress] = useState<{key:string; visited:string[]; dismissed:boolean}>({key:'',visited:[],dismissed:false});
  const ready = progress.key === explorationKey && explorationKey !== '';
  const remaining = fieldSections.filter(([id]) => !ready || !progress.visited.includes(id));
  const [ratingStatus,setRatingStatus]=useState<{key:string;done:boolean;submitted?:boolean}|null>(null);
  const status=ratingStatus?.key===explorationKey ? ratingStatus : null;
  const evaluationAvailable=isCentralAdmin || (ready && remaining.length===0 && status?.done===false);
  useEffect(()=>{
    setRatingStatus(null);
    if(!explorationKey || viewMode!=='portal') return;
    let active=true;
    async function checkRating(){
      try {
        const {data,error}=await supabase.rpc('registry_iso_feedback');
        if(error || !data || !active) return;
        setRatingStatus(prev=>prev?.key===explorationKey && prev.done ? prev :
          {key:explorationKey,done:Array.isArray(data.scores) && data.scores.length>0});
      } catch { /* Retry on reconnect or focus. */ }
    }
    checkRating();
    window.addEventListener('online',checkRating);
    window.addEventListener('focus',checkRating);
    return ()=>{
      active=false;
      window.removeEventListener('online',checkRating);
      window.removeEventListener('focus',checkRating);
    };
  },[explorationKey,viewMode]);
  useEffect(() => {
    if (!explorationKey || viewMode!=='portal') return;
    let saved: string[] = [];
    let dismissed = false;
    try {
      const stored = JSON.parse(localStorage.getItem(explorationKey) || '{}');
      if (Array.isArray(stored.visited)) saved = stored.visited;
      dismissed = stored.dismissed === true;
    } catch { /* Use this session when storage is unavailable. */ }
    setProgress(previous => {
      const same = previous.key===explorationKey;
      const visited=fieldSections.map(([id])=>id).filter(id=>
        (same ? previous.visited : saved).includes(id) || id===activeTab);
      return {key:explorationKey, visited, dismissed: activeTab==='evaluation' && visited.length===fieldSections.length ? true : same ? previous.dismissed : dismissed};
    });
  },[explorationKey,viewMode,activeTab]);
  useEffect(()=>{
    if(!ready) return;
    try { localStorage.setItem(explorationKey,JSON.stringify({visited:progress.visited,dismissed:progress.dismissed})); } catch {}
    if(activeTab==='evaluation' && !evaluationAvailable && (status || remaining.length>0)) setActiveTab('lft_dashboard');
  },[ready,progress,explorationKey,activeTab,evaluationAvailable,setActiveTab,status,remaining.length]);


  const pageRef = useRef<HTMLDivElement>(null);
  // Each page opens at its top, not where the last page was scrolled to.
  useEffect(() => { pageRef.current?.scrollTo(0, 0); }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'photos') {
      if (isCentralAdmin) setSettingsActiveSubTab('media');
      setActiveTab('settings');
    }
  }, [activeTab, isCentralAdmin, setActiveTab, setSettingsActiveSubTab]);

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(() => new URLSearchParams(window.location.search).get('login') === '1');
  useEffect(() => {
    if (currentUser) {
      setViewMode('portal');
      setIsLoginModalOpen(false);
    }
  }, [!!currentUser]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Modal states
  const [selectedParcel, setSelectedParcel] = useState<FarmParcel | null>(null);
  const [openCertificateOnLoad, setOpenCertificateOnLoad] = useState(false);
  const [selectedBarangay, setSelectedBarangay] = useState<Barangay | null>(null);
  const [existingTag, setExistingTag] = useState<string>();
  const [isAddParcelOpen, setIsAddParcelOpen] = useState(false);
  const [editingParcel, setEditingParcel] = useState<FarmParcel | null>(null);
  const [releaseTarget,setReleaseTarget]=useState<{program:string;parcel:string}>();
  const [registered, setRegistered] = useState<FarmParcel>();
  const giveTo = (parcel: FarmParcel) => { setRegistered(undefined); setSelectedParcel(null); setReleaseTarget({ program: '', parcel: parcel.tagNumber }); setActiveTab('subsidies'); setViewMode('portal'); };
  const [isCropPlantingOpen, setIsCropPlantingOpen] = useState(false);
  const [planted, setPlanted] = useState<FarmParcel>();
  const [adviceFarm, setAdviceFarm] = useState('');
  useEffect(() => { if (activeTab !== 'crop_advisor') setAdviceFarm(''); }, [activeTab]);
  const [cropTargetParcel, setCropTargetParcel] = useState<FarmParcel | null>(null);
  const [initialCoordsForAdd, setInitialCoordsForAdd] = useState<{
    lat: number;
    lng: number;
    boundaryCoords?: [number, number][];
    areaHa?: number;
    barangay?: string;
  } | null>(null);
  const [focusBarangayForMap, setFocusBarangayForMap] = useState<Barangay | null>(null);
  const [measureBarangay, setMeasureBarangay] = useState<Barangay>(BARANGAYS[0]);
  const [focusParcelForMap, setFocusParcelForMap] = useState<FarmParcel | null>(null);
  const [reportBarangayFilter, setReportBarangayFilter] = useState<string>('Balagawan');
  const [databaseSearchFilter, setDatabaseSearchFilter] = useState<string>('');

  // Dynamic user name resolution for notifications & session extraction
  const resolveCurrentUserName = () => {
    if (currentUser?.name?.trim()) return currentUser.name.trim();
    if (currentUser?.role === 'Central Admin' && adminProfile?.name?.trim()) {
      return adminProfile.name.trim();
    }
    return currentUser?.role === 'Central Admin' ? 'Admin' : 'Field Officer / Ka-Agri';
  };

  // Automatic 2-second dismiss sign-in toast notification
  const [showSignInToast, setShowSignInToast] = useState(false);
  const [signInToastData, setSignInToastData] = useState<{
    name: string;
    role: string;
    station: string;
  }>({
    name: '',
    role: 'Central Admin',
    station: 'Central Office'
  });
  const hasTriggeredInitialToastRef = useRef(false);

  // Clean up any external OAuth error URL parameters on initial load and handle ?tab= deep links
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        const tabParam = url.searchParams.get('tab');
        const routeTabs: Record<string, PortalTab> = {
          '/barangays': 'barangays', '/account': 'account',
          '/admin/registry-form-customization': 'registry_form', '/admin/user-accounts': 'accounts',
          '/gis-measure': 'gis_measure', '/subsidies': 'subsidies',
          '/map': 'map', '/dashboard': 'dashboard', '/lft_dashboard': 'lft_dashboard',
          '/brgy_dashboard': 'brgy_dashboard'
        };
        const routeTab = routeTabs[url.pathname.replace(/\/$/, '')];
        const sanitizeDeepLink = (target: PortalTab): PortalTab => {
          if (currentUser && currentUser.role !== 'Central Admin' && ['dashboard', 'accounts', 'photos', 'registry_form', 'landing_cms', 'gis_measure', 'aid_programs', 'aid_priority', 'aid_history'].includes(target)) {
            return 'lft_dashboard';
          }
          return target;
        };

        if (routeTab) {
          if (!currentUser && !PUBLIC_PORTAL_TABS.includes(routeTab)) {
            setIsLoginModalOpen(true);
            setViewMode('landing');
            window.history.replaceState({}, document.title, '/');
          } else {
            setActiveTab(sanitizeDeepLink(routeTab));
            setViewMode('portal');
          }
        } else if (url.pathname.replace(/\/$/, '') === '/certificate') {
          if (currentUser) {
            setActiveTab('eartags');
            setViewMode('portal');
            setOpenCertificateOnLoad(true);
          } else {
            setIsLoginModalOpen(true);
          }
        } else if (tabParam === 'evaluation' && currentUser) {
          setActiveTab('evaluation');
          setViewMode('portal');
        } else if (tabParam && ['dashboard', 'lft_dashboard', 'brgy_dashboard', 'map', 'gis_measure', 'eartags', 'subsidies', 'reports', 'accounts', 'photos', 'settings', 'legal_decrees', 'barangays', 'account', 'registry_form', 'harvest', 'crop_health', 'crop_advisor', 'field_reports', 'notices', 'activity', 'messages', 'aid_programs', 'aid_priority', 'aid_stock', 'aid_history'].includes(tabParam)) {
          if (!currentUser && !PUBLIC_PORTAL_TABS.includes(tabParam as PortalTab)) {
            setIsLoginModalOpen(true);
            setViewMode('landing');
            url.searchParams.delete('tab');
            window.history.replaceState({}, document.title, url.toString());
          } else {
            setActiveTab(sanitizeDeepLink(tabParam as PortalTab));
            setViewMode('portal');
          }
        }

        if (
          url.searchParams.has('error') ||
          url.searchParams.has('error_description') ||
          url.hash.includes('error=') ||
          url.hash.includes('error_description=')
        ) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch (e) {
        console.warn('URL cleanup notice:', e);
      }
    }
  }, []);

  // Trigger upon initial authenticated mount or Central Admin init
  useEffect(() => {
    if (currentUser && !hasTriggeredInitialToastRef.current) {
      hasTriggeredInitialToastRef.current = true;
      const dynamicName = resolveCurrentUserName();
      setSignInToastData({
        name: dynamicName,
        role: currentUser.role || 'Central Admin',
        station: currentUser.office || (currentUser.barangay ? `Barangay ${currentUser.barangay}` : 'Central Office')
      });
      setShowSignInToast(true);
    }
  }, [currentUser, adminProfile.name]);

  // Enforce strict role-based & authentication route boundaries across all tabs
  useEffect(() => {
    if (!currentUser) return;
    if (!isCentralAdmin) {
      if (activeTab === 'dashboard' || activeTab === 'accounts' || activeTab === 'photos' || activeTab === 'registry_form' || activeTab === 'landing_cms' || activeTab === 'gis_measure') {
        setActiveTab('lft_dashboard');
      }
    }
  }, [currentUser, isCentralAdmin, activeTab, setActiveTab]);

  const handleOpenLogin = () => setIsLoginModalOpen(true);

  const handleLoginSuccess = (user?: User) => {
    const active = user || currentUser;
    if (!active) return;
    setViewMode('portal');
    if (active?.role !== 'Central Admin') {
      setActiveTab('lft_dashboard');
    } else {
      setActiveTab('dashboard');
    }
    const dynamicName = user?.name?.trim() || resolveCurrentUserName();
    setSignInToastData({
      name: dynamicName,
      role: active?.role || 'Central Admin',
      station: active?.office || (active?.barangay ? `Barangay ${active.barangay}` : 'Central Office')
    });
    setShowSignInToast(true);
  };

  const handleSignOut = async () => {
    // The offline copy of farmer records does not stay on a shared computer. Unsent work is kept.
    try { Object.keys(localStorage).filter((key) => key.startsWith('rice-registry-cache:')).forEach((key) => localStorage.removeItem(key)); } catch {}
    setCurrentUser(null);
    clearSessionUserKeys();
    clearSessionActiveTab();
    clearLegacyLocalAuthStorage();
    try {
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        url.searchParams.delete('login');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
    setViewMode('landing');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (e) {
      clearTabSession();
      console.warn('Sign out notice:', e);
    }
  };

  const handleNavigateToPortalTab = (
    tab: PortalTab,
    subTab?: SettingsTab
  ) => {
    const adminOnlyTabs: PortalTab[] = ['dashboard', 'accounts', 'photos', 'registry_form', 'landing_cms', 'gis_measure', 'aid_programs', 'aid_priority', 'aid_history'];
    if (tab === 'subsidies') setReleaseTarget(undefined);
    if (!currentUser && !PUBLIC_PORTAL_TABS.includes(tab)) {
      setIsLoginModalOpen(true);
      return;
    }
    if (currentUser && !isCentralAdmin && adminOnlyTabs.includes(tab)) {
      setActiveTab('lft_dashboard');
      setViewMode('portal');
      return;
    }

    if (tab === 'dashboard' && currentUser && currentUser.role !== 'Central Admin') {
      setActiveTab('lft_dashboard');
    } else {
      setActiveTab(tab);
    }
    if (subTab && isCentralAdmin) {
      setSettingsActiveSubTab(subTab);
    }
    setViewMode('portal');
  };

  useEffect(() => {
    if (currentUser) return;
    setRegistered(undefined);
    setIsAddParcelOpen(false); setExistingTag(undefined);
    setEditingParcel(null);
    setInitialCoordsForAdd(null);
    setIsCropPlantingOpen(false);
    setCropTargetParcel(null);
  }, [currentUser]);

  const handleSaveParcel = async (parcel: FarmParcel, additionalParcels: FarmParcel[] = []) => {
    if (!currentUser) throw new Error('Sign in before saving a parcel.');
    if (editingParcel) {
      await updateParcel(parcel.tagNumber, parcel);
      setEditingParcel(null);
    } else {
      await addParcel(parcel, additionalParcels);
      setRegistered(parcel);
    }
  };

  const messageBox = useOfficeMessages(Boolean(currentUser));
  useEffect(() => {
    const showRecords = () => { if (isCentralAdmin) { setActiveTab('eartags'); setViewMode('portal'); } };
    window.addEventListener(IMPORT_EVENT, showRecords);
    return () => window.removeEventListener(IMPORT_EVENT, showRecords);
  }, [isCentralAdmin, setActiveTab]);

  // Get view title for header
  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return t('nav.dashboard', 'Executive Dashboard');
      case 'lft_dashboard':
        return t('nav.lftDashboard', 'LFT Field Dashboard');
      case 'map':
        return t('nav.map', 'GIS Rice Farm Map & Georeferenced Polygons');
      case 'gis_measure':
        return 'Measure GIS: Plot & Measure Boundary';
      case 'eartags':
        return t('nav.database', 'Rice Farm Records Database');
      case 'subsidies':
      case 'aid_programs':
      case 'aid_priority':
      case 'aid_stock':
      case 'aid_history': return 'Agricultural Assistance';
      case 'reports':
        return t('nav.reports', 'Official Rice Farm Registry Reports');
      case 'accounts':
        return 'Manage System Accounts & Access';
      case 'photos':
        return t('nav.photos', 'Photo, Media & Municipal Seals Settings');
      case 'evaluation':
        return isCentralAdmin ? 'Total User Rating' : t('nav.evaluation', 'ISO/IEC 25010 Software Quality Evaluation');
      case 'settings':
        return isCentralAdmin ? 'Settings' : t('nav.settings', 'Account Settings');
      case 'legal_decrees': return 'Legal Decrees & Ordinances Management';
      case 'barangays': return 'Manage Silago Barangays';
      case 'account': return 'My Account & Profile Settings';
      case 'registry_form': return 'Form Customization';
      case 'landing_cms': return 'Landing Page';
      case 'harvest': return 'Ready for Harvest';
      case 'field_reports': return 'Field Reports';
      case 'notices': return 'Notices and Guides';
      case 'crop_health': return 'Barangay Crop Health';
      case 'crop_advisor': return 'Crop Advisor';
      case 'activity': return 'Activity Log';
      case 'messages': return 'Messages';
      default:
        return t('common.appTitle', 'Rice Farm Registry and Georeferencing');
    }
  };

  const getHeaderDescription = () => {
    const descriptions: Partial<Record<PortalTab, string>> = {
      dashboard: 'A clear overview of registry activity, coverage, and recent updates.',
      lft_dashboard: 'Your field workspace for barangay records, tasks, and local updates.',
      map: 'Explore registered farms and barangay boundaries across Silago.',
      gis_measure: 'Plot, edit, and measure an official barangay boundary.',
      eartags: 'Search, review, and maintain registered rice farm records.',
      subsidies: 'Track government free seedlings and fertilizer distributions and mark claimed riceland owners.',
      reports: 'Prepare and print official registry summaries and documents.',
      accounts: 'Create and manage accounts for Agricultural Extension Focal Persons and registry staff.',
      photos: 'Organize registry media and municipal identity assets.',
      evaluation: 'View ISO 25010 ratings.',
      settings: 'Office names, logos, map and backup.'
      , legal_decrees: 'Official law registry · Legislative database of enacted municipal ordinances and references.'
      , barangays: 'Configure all 15 barangay jurisdictions, GIS boundaries, land area, and extension worker assignments.'
      , account: 'Manage your officer profile, contact details, and account security.'
      , registry_form: 'Configure the fields displayed in the Rice Farm Registration and Crop & Planting forms.'
    };
    return descriptions[activeTab] || 'Rice Farm Registry and Georeferencing';
  };

  useLivePage(!currentUser ? '' : isAddParcelOpen ? (editingParcel ? 'Edit farm' : 'Farm registration') :
    isCropPlantingOpen ? 'Crop registry' : selectedParcel ? 'Farm details' : selectedBarangay ? 'Barangay details' :
    pageNames[activeTab]);

  if (isAuthLoading && !currentUser) {
    return (
      <div className="min-h-screen bg-[#0c2340] text-white flex flex-col items-center justify-center p-6 relative">
        <div className="flex flex-col items-center max-w-sm text-center space-y-4">
          <OfficialSealsTrio />
          <div className="flex items-center gap-2.5 mt-2">
            <div className="w-5 h-5 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-semibold tracking-wide text-slate-200">
              Checking municipal session...
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Silago Rice Farm Registry & Georeferencing System
          </p>
        </div>
      </div>
    );
  }

  if (currentUser && viewMode === 'landing') return <LandingPage currentUser={currentUser} language={language} setLanguage={setLanguage}
    onOpenLogin={() => setViewMode('portal')} onNavigateToPortalTab={handleNavigateToPortalTab}/>;
  if (!currentUser) return <>
    <LandingPage language={language} setLanguage={setLanguage} onOpenLogin={handleOpenLogin} onNavigateToPortalTab={handleOpenLogin}/>
    <VisitorPresence login={isLoginModalOpen}/>
    <LoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} onSuccess={handleLoginSuccess}/>
  </>;
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 relative selection:bg-emerald-700 selection:text-white">
      {/* Dynamic Background Image Layer */}
      {bgActive && bgPhotoUrl && (
        <div
          className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-700"
          style={{
            backgroundImage: `url("${bgPhotoUrl}")`,
            backgroundPosition: 'center',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
            opacity: bgOpacity > 1 ? bgOpacity / 100 : bgOpacity,
            filter: `blur(${bgBlur}px)`
          }}
        />
      )}

      {/* Top Offline Detection & Queued Sync Banner */}

        <div className={`app-portal relative z-10 flex h-screen flex-col overflow-hidden ${bgActive && bgPhotoUrl ? 'has-portal-wallpaper bg-transparent' : 'bg-[#f4f6f1]'}`}>
          <header className="portal-topbar flex shrink-0 items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" onClick={() => setMobileSidebarOpen(true)} className="rounded-xl border border-gov-line p-2 hover:bg-gov-canvas lg:hidden" title="Open Navigation Menu"><Menu className="h-5 w-5" /></button>
              <button type="button" onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)} className="hidden rounded-xl border border-gov-line p-2 hover:bg-gov-canvas lg:flex" title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
                {isSidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}</button>
              <RegistryLogos compact value={municipalBranding.appearance}/>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <strong className="truncate text-[15px] font-extrabold uppercase tracking-tight">{municipalBranding?.municipalityName || 'Municipality of Silago'}</strong>
                  <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 sm:inline">{isCentralAdmin ? 'Admin' : permissions.isLftOfficer ? 'LFT Officer' : 'Staff'}</span>
                </div>
                <p className="hidden truncate text-[11px] font-semibold uppercase tracking-wide text-gov-muted sm:block">{municipalBranding?.registryTitle || 'Rice Farm Registry'} and Georeferencing</p>
              </div>
              <nav aria-label="Current page" className="ml-6 hidden items-center gap-3 text-[13px] text-gov-muted xl:flex"><span>Workspace</span><span aria-hidden="true">&rsaquo;</span>
                <strong className="text-gov-ink">{activeTab === 'eartags' ? 'Rice Farm Records' : getHeaderTitle()}</strong></nav>
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {currentUser?.username === 'silago.test' && <span className="hidden gov-badge sm:inline-flex">Test account</span>}
              <PWAInstallButton compact className="hidden sm:inline-flex" />
              <select aria-label="Language" value={language} onChange={(event) => setLanguage(event.target.value === 'CEB' ? 'CEB' : 'EN')} className="hidden cursor-pointer rounded-xl border border-gov-line bg-white px-2 py-2 text-xs font-semibold sm:block"><option>EN</option><option>CEB</option></select>
              {currentUser && <button type="button" onClick={() => window.dispatchEvent(new Event(ASSISTANT_EVENT))} aria-label="Ask the assistant" title="Ask the assistant" className="flex cursor-pointer items-center gap-2 rounded-xl border border-gov-line p-1.5 text-xs font-semibold hover:bg-gov-canvas md:pr-3">
                <RiceSsistantLogo size={24} className="shrink-0" /><span className="hidden md:inline">Ask</span></button>}
              <button type="button" onClick={() => setActiveTab('messages')} aria-label={messageBox.unread ? `Messages, ${messageBox.unread} unread` : 'Messages'} title="Messages" className="relative rounded-xl p-2 text-gov-muted hover:bg-gov-canvas">
                <MessageSquare className="h-5 w-5" />{messageBox.unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">{messageBox.unread}</span>}</button>
              <button type="button" aria-label="Open my account" title="My account" onClick={() => {
                if (!currentUser) setIsLoginModalOpen(true);
                else setActiveTab('account');
              }} className="flex cursor-pointer items-center gap-2.5 rounded-xl p-1 text-left hover:bg-gov-canvas">
                <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-gov-green text-sm font-bold text-white">
                  {currentUser?.photoUrl || (isCentralAdmin && adminProfile.photoUrl) ? <SafeImage src={currentUser?.photoUrl || (isCentralAdmin ? adminProfile.photoUrl : '')} alt="" fallbackType="farmer" className="h-full w-full object-cover" /> : (currentUser?.name || 'A').charAt(0)}</span>
                <span className="hidden sm:block"><strong className="block text-xs">{currentUser?.name || 'Staff'}</strong><span className="block text-[11px] text-gov-muted">{currentUser?.title}</span></span>
              </button>
              <button type="button" onClick={handleSignOut} aria-label="Sign out from the header" title="Sign out" className="hidden rounded-xl p-2 text-gov-muted hover:bg-rose-50 hover:text-rose-700 sm:block"><LogOut className="h-4 w-4" /></button>
            </div>
          </header>
          <div className="flex min-h-0 flex-1">
          {/* Mobile Sidebar Backdrop */}
          {mobileSidebarOpen && (
            <div
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden backdrop-blur-sm"
            />
          )}

          {/* Registry navigation */}
          <aside
            style={{backgroundColor:sidebarColor(municipalBranding.appearance)}} className={`portal-sidebar fixed inset-y-0 left-0 z-50 bg-gov-forest text-white flex flex-col justify-between border-r border-gov-forest-dark transition-all duration-300 lg:translate-x-0 lg:static lg:h-full shrink-0 ${
              mobileSidebarOpen ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0'
            } ${isSidebarCollapsed ? 'lg:w-[70px]' : 'lg:w-64 xl:w-72'}`}
          >
            {/* Top Branding & Seals */}
            {!isSidebarCollapsed ? (
              <div className="mx-4 flex shrink-0 items-center gap-3 border-b border-emerald-800 py-4">
                <RegistryLogos value={{...municipalBranding.appearance, logos: municipalBranding.appearance?.logos || [], color: municipalBranding.appearance?.color || 'Forest', square: false, size: 28}}/>
                <div className="min-w-0 flex-1"><strong className="block truncate text-sm">{municipalBranding?.registryTitle || 'Rice Farm Registry'}</strong>
                  <span className="block truncate text-[11px] text-emerald-100/80">Silago, Southern Leyte</span></div>
                <button type="button" onClick={() => setMobileSidebarOpen(false)} aria-label="Close menu" className="rounded-lg p-1.5 hover:bg-white/10 lg:hidden"><X className="h-5 w-5" /></button>
              </div>
            ) : (
              /* Collapsed Mini Header for Desktop */
              <div className="p-2.5 border-b border-white/10 flex flex-col items-center space-y-2 shrink-0">
                <RegistryLogos compact value={municipalBranding.appearance}/>
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(false)}
                  className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  title="Expand sidebar"
                >
                  <PanelLeftOpen className="w-4 h-4 text-emerald-300" />
                </button>

                {/* Mini Profile Trigger */}
                <div
                  onClick={() => {
                    if (!currentUser) {
                      setIsLoginModalOpen(true);
                    } else setActiveTab('account');
                  }}
                  className="relative cursor-pointer group"
                  title={!currentUser ? 'Staff - Click to Sign In' : `${currentUser?.name || (isCentralAdmin ? adminProfile.name : 'Authorized LFT')} - Settings`}
                >
                  <div className="w-8 h-8 rounded-md bg-emerald-800 text-white font-bold flex items-center justify-center text-xs overflow-hidden border border-white/20">
                    {(currentUser?.photoUrl || (isCentralAdmin && adminProfile.photoUrl)) ? (
                      <SafeImage
                        src={currentUser?.photoUrl || (isCentralAdmin ? adminProfile.photoUrl : '')}
                        alt="User Avatar"
                        fallbackType="farmer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{currentUser?.name ? currentUser.name.charAt(0) : (isCentralAdmin ? 'A' : currentUser ? 'L' : 'P')}</span>
                    )}
                  </div>
                  <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#163729] ${currentUser ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                </div>

                {/* Mini + Button */}
                {permissions.canAddParcels && <button
                  type="button"
                  onClick={() => {
                    if (permissions.isPublicVisitor) {
                      setIsLoginModalOpen(true);
                      return;
                    }
                    setEditingParcel(null);
                    setIsAddParcelOpen(true);
                  }}
                  className="w-8 h-8 rounded-md bg-white/10 hover:bg-white/15 border border-white/20 text-white flex items-center justify-center transition cursor-pointer"
                  title={permissions.isPublicVisitor ? 'Sign in required to register parcels' : 'Register Farmer & Farm'}
                >
                  <PlusCircle className="w-4 h-4 text-white" />
                </button>}

                {!permissions.isPublicVisitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setCropTargetParcel(null);
                      setIsCropPlantingOpen(true);
                    }}
                    className="w-8 h-8 rounded-md bg-white/5 hover:bg-white/10 border border-white/20 text-amber-300 flex items-center justify-center transition cursor-pointer"
                    title="Crop registry"
                  >
                    <Wheat className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Unified Accordion Sidebar Navigation Component */}
            <UnifiedSidebarNav unreadMessages={messageBox.unread} showEvaluation={evaluationAvailable}
              header={<>
                <button type="button" onClick={() => { setActiveTab('account'); setMobileSidebarOpen(false); }}
                  className="sidebar-tile flex w-full items-center gap-3 p-3 text-left hover:brightness-125">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-600 text-sm font-bold">
                    {currentUser?.photoUrl || (isCentralAdmin && adminProfile.photoUrl) ? <SafeImage src={currentUser?.photoUrl || (isCentralAdmin ? adminProfile.photoUrl : '')} alt="" fallbackType="farmer" className="h-full w-full object-cover" /> : (currentUser?.name || 'A').charAt(0)}</span>
                  <span className="min-w-0"><strong className="block truncate text-xs">{currentUser?.name || 'Staff'}</strong><span className="block truncate text-[11px] text-emerald-100/80">{currentUser?.title}</span></span>
                </button>
                {/* Action Button 1: + Register Farmer & Farm */}
                {permissions.canAddParcels && <button
                  type="button"
                  onClick={() => {
                    if (permissions.isPublicVisitor) {
                      setIsLoginModalOpen(true);
                      return;
                    }
                    setEditingParcel(null);
                    setIsAddParcelOpen(true);
                    setMobileSidebarOpen(false);
                  }}
                  className="sidebar-tile w-full px-3 py-2.5 hover:brightness-125 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-emerald-200" />
                  <span>{permissions.isPublicVisitor ? 'Register (sign in first)' : 'Register farmer and farm'}</span>
                </button>}

                {/* Action Button 2: Separate Crop & Planting Form */}
                {!permissions.isPublicVisitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setCropTargetParcel(null);
                      setIsCropPlantingOpen(true);
                      setMobileSidebarOpen(false);
                    }}
                    className="sidebar-tile w-full px-3 py-2.5 hover:brightness-125 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Wheat className="w-3.5 h-3.5 text-amber-300" />
                    <span>Crop registry</span>
                  </button>
                )}
              </>}
              activeTab={activeTab}
              onNavigateTab={(tab) => {
                handleNavigateToPortalTab(tab);
                setMobileSidebarOpen(false);
              }}
              onOpenAddParcel={() => {
                if (permissions.isPublicVisitor) {
                  setIsLoginModalOpen(true);
                } else {
                  setEditingParcel(null);
                  setIsAddParcelOpen(true);
                }
                setMobileSidebarOpen(false);
              }}
              onOpenAccount={() => {
                if (!currentUser) setIsLoginModalOpen(true);
                else setActiveTab('account');
                setMobileSidebarOpen(false);
              }}
              isAuthenticated={Boolean(currentUser)}
              isCentralAdmin={isCentralAdmin}
              isSidebarCollapsed={isSidebarCollapsed}
              parcelsCount={groupRegistryRows(parcels).length}
            />

            {/* Bottom Controls */}
            {!isSidebarCollapsed ? (
              <div className="p-3 border-t border-white/10 space-y-2 text-xs shrink-0">
                <button type="button" onClick={() => { if (!isOnline || offlineQueueCount) void syncOfflineQueue(); }} className="flex w-full items-center gap-2 px-1 text-left text-[11px] text-emerald-100/80">
                  <span className={`h-2 w-2 rounded-full ${!isOnline || offlineQueueCount ? 'bg-amber-400' : realtimeStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  {!isOnline ? `Offline, ${offlineQueueCount} waiting` : offlineQueueCount ? `${offlineQueueCount} records to upload` : realtimeStatus === 'connected' ? 'Live synced' : 'Connecting'}
                </button>
                <button type="button" onClick={()=>{setMobileSidebarOpen(false); setViewMode('landing'); window.scrollTo(0,0);}} className="sidebar-tile w-full block p-2 text-center text-xs font-bold text-white hover:brightness-125">View landing page</button>
                {/* Sign Out Button */}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-1.5 py-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 text-xs font-medium transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              /* Collapsed Mini Footer */
              <div className="p-2 border-t border-white/10 flex flex-col items-center space-y-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'EN' ? 'CEB' : 'EN')}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-[10px] flex items-center justify-center transition cursor-pointer"
                  title={`Language: ${language === 'EN' ? 'English (Click for Cebuano)' : 'Cebuano (Click for English)'}`}
                >
                  {language}
                </button>
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="System Online & GIS Synced" />
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </aside>

          {/* Main Content Area */}
          <div ref={pageRef} className={`flex h-full min-w-0 flex-1 flex-col ${activeTab === 'registry_form' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
            {/* Body View Area */}
            <main data-tab={activeTab} className={`portal-content min-h-0 flex-1 ${activeTab === 'registry_form' ? 'overflow-hidden p-2 sm:p-3' : 'p-4 sm:p-5 lg:p-6'} ${bgActive && bgPhotoUrl ? 'bg-transparent' : 'bg-gov-canvas'}`}>
              {activeTab === 'dashboard' && isCentralAdmin && (
                <DashboardView
                  onGive={giveTo}
                  onNavigateToTab={(tab) => setActiveTab(tab)}
                  onSelectParcel={(p) => setSelectedParcel(p)}
                  onOpenAddParcel={() => {
                    setEditingParcel(null);
                    setIsAddParcelOpen(true);
                  }}
                  onOpenCropPlanting={() => {
                    setCropTargetParcel(null);
                    setIsCropPlantingOpen(true);
                  }}
                  onSelectBarangay={(b) => setSelectedBarangay(b)}
                />
              )}

              {status?.submitted && activeTab==='lft_dashboard' && <div role="status" className="mb-3 rounded-xl bg-emerald-50 text-emerald-900 p-3">Thank you! Your rating has been saved. <button className="ml-3 underline" onClick={()=>setRatingStatus({...status,submitted:false})}>Dismiss</button></div>}
              {ready && status?.done===false && activeTab==='lft_dashboard' && remaining.length>0 && (
                <div className="mx-auto mb-3 flex max-w-7xl flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs">
                  <strong>Explore the system · {fieldSections.length-remaining.length}/{fieldSections.length}</strong>
                  {remaining.map(([id,title])=><button type="button" key={id} onClick={()=>setActiveTab(id)}
                    className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-50">{title}</button>)}
                </div>
              )}
              {!isCentralAdmin && ready && evaluationAvailable && !progress.dismissed && activeTab!=='evaluation' && (
                <aside role="status" className="fixed bottom-5 left-4 z-40 max-w-[min(22rem,85vw)] rounded-xl border border-emerald-200 bg-white p-4 text-sm shadow-lg sm:left-1/2 sm:-translate-x-1/2">
                  <strong>Rate the System</strong>
                  <p className="mt-1 text-slate-600">You’ve explored all four sections. How was your experience?</p>
                  <div className="mt-3 flex gap-3">
                    <button type="button" className="rounded bg-emerald-800 px-3 py-2 text-white" onClick={()=>setActiveTab('evaluation')}>Start evaluation</button>
                    <button type="button" onClick={()=>setProgress(prev=>({...prev,dismissed:true}))}>Later</button>
                  </div>
                </aside>
              )}
              {activeTab === 'lft_dashboard' && Boolean(currentUser) && (
                <LftDashboardView
                  onNavigateToTab={(tab) => setActiveTab(tab)}
                  onSelectParcel={(p) => setSelectedParcel(p)}
                  onOpenAddParcel={() => {
                    setEditingParcel(null);
                    setIsAddParcelOpen(true);
                  }}
                  onOpenCropPlanting={() => {
                    setCropTargetParcel(null);
                    setIsCropPlantingOpen(true);
                  }}
                  onSelectBarangay={(b) => setSelectedBarangay(b)}
                />
              )}

              {!currentUser && !PUBLIC_PORTAL_TABS.includes(activeTab) && (
                <div className="max-w-lg mx-auto my-12 bg-white border border-slate-300 rounded-md p-6 text-center space-y-4">
                  <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-300 text-emerald-800 flex items-center justify-center mx-auto">
                    <LayoutDashboard className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-slate-900">Sign In Required</h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Authorized Municipal Agriculture Office or LFT credentials are required to access this page.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsLoginModalOpen(true)}
                      className="px-4 py-2 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold transition cursor-pointer"
                    >
                      Sign In to Portal
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'map' && (
                <MapView
                  onSelectParcel={(p) => setSelectedParcel(p)}
                  onOpenAddParcelWithCoords={permissions.canAddParcels ? (coords) => {
                    setEditingParcel(null);
                    setInitialCoordsForAdd(coords);
                    setIsAddParcelOpen(true);
                  } : undefined}
                  focusBarangay={focusBarangayForMap}
                  focusParcel={focusParcelForMap}
                  onOpenLogin={() => setIsLoginModalOpen(true)}
                />
              )}

              {activeTab === 'gis_measure' && isCentralAdmin && <GisMeasureView key={measureBarangay.name} barangay={measureBarangay} onSaveAndReturn={() => setActiveTab('barangays')} />}

              {activeTab === 'eartags' && (
                <DatabaseView
                  onAddFarm={parcel => {
                    if (!currentUser || !permissions.canAddParcels) return;
                    setEditingParcel(null);
                    setInitialCoordsForAdd(null);
                    setExistingTag(parcel.tagNumber);
                    setIsAddParcelOpen(true);
                  }}
                  initialSearchQuery={databaseSearchFilter}
                  openCertificateOnLoad={openCertificateOnLoad}
                  onCertificateRouteHandled={() => setOpenCertificateOnLoad(false)}
                  onSelectParcel={(p) => setSelectedParcel(p)}
                  onEditParcel={(p) => {
                    if (!currentUser) {
                      setIsLoginModalOpen(true);
                      return;
                    }
                    setEditingParcel(p);
                    setIsAddParcelOpen(true);
                  }}
                  onOpenAddParcel={() => {
                    if (!currentUser) {
                      setIsLoginModalOpen(true);
                      return;
                    }
                    setEditingParcel(null);
                    setIsAddParcelOpen(true);
                  }}
                  onOpenCropPlanting={(p) => {
                    if (!currentUser) {
                      setIsLoginModalOpen(true);
                      return;
                    }
                    setCropTargetParcel(p || null);
                    setIsCropPlantingOpen(true);
                  }}
                  onNavigateToReports={(b) => {
                    if (b) setReportBarangayFilter(b);
                    setActiveTab('reports');
                  }}
                  onLocateOnMap={(p) => {
                    setFocusParcelForMap(p);
                    handleNavigateToPortalTab('map');
                  }}
                  onGive={giveTo}
                />
              )}

              {activeTab === 'harvest' && currentUser && <HarvestReadyView onSelectParcel={(parcel) => setSelectedParcel(parcel)} />}
              {activeTab === 'crop_health' && currentUser && <CropHealthView onOpenHarvest={() => setActiveTab('harvest')} />}
              {activeTab === 'field_reports' && currentUser && <FieldReportsView key={currentUser.id || currentUser.username} />}
              {activeTab === 'notices' && currentUser && <NoticesView key={currentUser.id || currentUser.username} />}
              {activeTab === 'crop_advisor' && currentUser && <CropAdvisorView key={currentUser.id || currentUser.username} farm={adviceFarm} />}
              {activeTab === 'activity' && currentUser && <div className="space-y-6"><ActivityLogView />{isCentralAdmin && <OfficeAuditView />}</div>}
              {activeTab === 'messages' && currentUser && <MessagesView box={messageBox} />}

              {AID_TABS.includes(activeTab) && currentUser && <AidTabs active={activeTab} isAdmin={isCentralAdmin} onOpen={handleNavigateToPortalTab} />}
              {(activeTab === 'subsidies' || activeTab === 'aid_stock') && currentUser && <OfficeDistributionView section={activeTab === 'aid_stock' ? 'stock' : 'release'} target={activeTab === 'subsidies' ? releaseTarget : undefined}
                onOpen={(tab) => { setReleaseTarget(undefined); setActiveTab(tab); }}
                key={[currentUser.id || currentUser.username, activeTab, releaseTarget?.program, releaseTarget?.parcel].join('/')} />}
              {(activeTab === 'aid_programs' || activeTab === 'aid_priority' || activeTab === 'aid_history') && isCentralAdmin && <SubsidiesView key={activeTab}
                section={activeTab === 'aid_programs' ? 'checklist' : activeTab === 'aid_priority' ? 'priority' : 'history'}
                onOpen={(tab) => { setReleaseTarget(undefined); setActiveTab(tab); }} onRelease={(program,parcel)=>{setReleaseTarget({program,parcel});setActiveTab('subsidies')}} />}

              {activeTab === 'reports' && <ReportsView initialBarangay={reportBarangayFilter} />}

              {activeTab === 'accounts' && isCentralAdmin && <AccountsView onOpenAccount={() => setActiveTab('account')} />}

              {activeTab === 'evaluation' && evaluationAvailable && <EvaluationView key={explorationKey} onCompleted={submitted=>{
                setRatingStatus({key:explorationKey,done:true,submitted});
                setActiveTab('lft_dashboard');
              }} />}

              {activeTab === 'settings' && isCentralAdmin && (
                <SettingsView
                  onOpen={(tab) => handleNavigateToPortalTab(tab)}
                  onEditLanding={(section) => { setLandingPart(section); handleNavigateToPortalTab('landing_cms'); }}
                />
              )}
              {activeTab === 'settings' && !isCentralAdmin && (
                <div className="max-w-lg mx-auto my-12 bg-white border border-gov-line rounded p-6 text-center space-y-4">
                  <div className="w-10 h-10 rounded bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-gov-ink">Central Admin Access Only</h2>
                    <p className="text-xs text-gov-muted leading-relaxed">
                      System Settings, Portal Wallpapers, and Branding configurations are strictly restricted to Central Municipal Administrators.
                    </p>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab(currentUser?.role === 'Barangay Focal Person' ? 'lft_dashboard' : 'map')}
                      className="gov-btn gov-btn-primary"
                    >
                      Return to Dashboard
                    </button>
                  </div>
                </div>
              )}
              {activeTab === 'legal_decrees' && <LegalDecreesView />}
              {activeTab === 'barangays' && (isCentralAdmin || permissions.isLftOfficer) && <BarangaysView onNavigate={setActiveTab} onMeasureBarangay={(barangay) => {
                setMeasureBarangay(barangay);
                setActiveTab('gis_measure');
                setViewMode('portal');
              }} />}
              {activeTab === 'account' && currentUser && <><AccountView onSignOut={handleSignOut} />{(import.meta as any).env.VITE_STAFF_MFA==='true' && <StaffSecurity/>}</>}
              {activeTab === 'landing_cms' && isCentralAdmin && <LandingManagerView part={landingPart} onPart={setLandingPart} onOpen={(tab) => handleNavigateToPortalTab(tab)} onOpenSettings={(tab) => handleNavigateToPortalTab('settings', tab)} />}
              {activeTab === 'registry_form' && isCentralAdmin && <RegistryFormCustomizationView />}
            </main>
          </div>
          </div>
        </div>

      {/* Global Modals */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onSuccess={handleLoginSuccess}
      />

      {selectedParcel && (
        <ParcelDetailErrorBoundary onClose={() => setSelectedParcel(null)}>
          <ParcelDetailModal
            parcel={selectedParcel}
            onClose={() => setSelectedParcel(null)}
            onGive={isUserAuthorizedForBarangay(currentUser, selectedParcel.barangay) && !selectedParcel.isArchived ? giveTo : undefined}
            onEdit={permissions.canEditParcels ? (p) => {
              setEditingParcel(p);
              setIsAddParcelOpen(true);
            } : undefined}
            onDelete={permissions.canDeleteParcels ? async (tag) => {
              await deleteParcel(tag);
              setSelectedParcel(null);
            } : undefined}
          />
        </ParcelDetailErrorBoundary>
      )}

      <BarangayDetailModal
        barangay={selectedBarangay}
        canEdit={isCentralAdmin}
        parcels={parcels}
        onClose={() => setSelectedBarangay(null)}
        onSelectParcel={(p) => setSelectedParcel(p)}
        onViewOnMap={(b) => {
          setFocusBarangayForMap(b);
          handleNavigateToPortalTab('map');
        }}
      />

      <AddParcelModal
        existingTag={existingTag}
        isOpen={Boolean(currentUser) && isAddParcelOpen}
        onClose={() => {
          setIsAddParcelOpen(false); setExistingTag(undefined);
          setEditingParcel(null);
          setInitialCoordsForAdd(null);
        }}
        onSave={handleSaveParcel}
        onDelete={deleteParcel}
        editingParcel={editingParcel}
        initialCoords={initialCoordsForAdd}
        defaultBarangay={currentUser?.barangay}
      />

      {currentUser && registered && <AfterRegistration key={registered.tagNumber} parcel={registered} parcels={parcels} online={isOnline && !registered.is_pending_sync}
        onGive={() => giveTo(registered)} onClose={() => setRegistered(undefined)}
        onPlanting={() => { setCropTargetParcel(parcels.find((item) => item.tagNumber === registered.tagNumber) || registered); setRegistered(undefined); setIsCropPlantingOpen(true); }}
        onAnother={() => { setRegistered(undefined); setEditingParcel(null); setIsAddParcelOpen(true); }} />}

      {currentUser && planted && <AfterPlanting parcel={planted} onClose={() => setPlanted(undefined)}
        onAdvice={() => { setActiveTab('crop_advisor'); setAdviceFarm(planted.tagNumber); setPlanted(undefined); setViewMode('portal'); }}
        onHarvests={() => { setPlanted(undefined); setActiveTab('harvest'); setViewMode('portal'); }}
        onAnother={() => { setPlanted(undefined); setCropTargetParcel(null); setIsCropPlantingOpen(true); }} />}

      <CropPlantingModal
        isOpen={Boolean(currentUser) && isCropPlantingOpen}
        onSaved={setPlanted}
        initialParcel={cropTargetParcel}
        onClose={() => {
          setIsCropPlantingOpen(false);
          setCropTargetParcel(null);
        }}
      />

      {/* Automatic 2-second dismiss sign-in toast notification */}
      <SignInToast
        isOpen={showSignInToast}
        name={signInToastData.name}
        role={signInToastData.role}
        station={signInToastData.station}
        onDismiss={() => setShowSignInToast(false)}
        autoDismissMs={2000}
      />

      {/* Floating Offline Sync Notification Banner */}
      {currentUser && <IdleSignOut minutes={registryPreferences.idleMinutes} onSignOut={() => void handleSignOut()} />}
      {syncNotification && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-bounce">
          <div className="bg-[#0c2340] border-2 border-emerald-500/80 text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-3 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-xs font-semibold text-emerald-100">{syncNotification}</span>
            <button
              type="button"
              onClick={() => setSyncNotification(null)}
              className="text-slate-400 hover:text-white p-1 ml-1 rounded transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Floating AI Chatbot Assistant (RiceSsistant - Role-restricted to Central Admin & LFT Field Officers) */}
      <div hidden={isAddParcelOpen || isCropPlantingOpen}>
      <RiceSsistantChat
        viewMode={viewMode}
        activeTab={activeTab}
        onNavigateTab={(tab) => {
          handleNavigateToPortalTab(tab);
        }}
        onOpenAddParcelModal={() => {
          if (!permissions.canAddParcels) return;
          setEditingParcel(null);
          setInitialCoordsForAdd(null);
          setIsAddParcelOpen(true);
        }}
        onLocateParcelOnMap={(parcel) => {
          setFocusParcelForMap(parcel);
          handleNavigateToPortalTab('map');
        }}
        onFilterRecords={(term) => {
          setDatabaseSearchFilter(term);
          setActiveTab('eartags');
          setViewMode('portal');
        }}
        onViewParcelRecord={(parcel) => {
          setSelectedParcel(parcel);
        }}
        onFilterReportBarangay={(b) => {
          setReportBarangayFilter(b);
          setActiveTab('reports');
        }}
        onFocusBarangayOnMap={(b) => {
          const matched = BARANGAYS.find((brgy) => brgy.name.toLowerCase() === b.toLowerCase());
          if (matched) {
            setFocusBarangayForMap(matched);
          }
          handleNavigateToPortalTab('map');
        }}
      />
      </div>
    </div>
  );
};

function PublicHome() {
  const [language,setLanguage] = useState<'EN'|'CEB'>('EN');
  const openStaff = () => {
    if (window.self !== window.top) return;
    window.location.assign('/?login=1');
  };
  return <><VisitorPresence/><LandingPage language={language} setLanguage={setLanguage} onOpenLogin={openStaff} onNavigateToPortalTab={openStaff}/></>;
}

export function App() {
  if (window.location.pathname.replace(/\/$/, '') === '/welcome') return <PublicHome/>;
  if (window.location.pathname.replace(/\/$/, '') === '/farmer') return <FarmerPage />;
  if (isPasswordRecoveryLocation) return <PasswordRecoveryPage />;
  return <AppProvider syncPortalNavigation><AppContent /></AppProvider>;
}

export default App;
