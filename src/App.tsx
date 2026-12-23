import {StaffSecurity} from './components/StaffSecurity';
import { OfficeAuditView } from './views/OfficeAuditView';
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
import { CropPlantingModal } from './components/CropPlantingModal';
import { RegistryLogos, sidebarColor } from './components/InterfaceEditor';
import { DaLogo, SilagoSeal, BagOngSilagoLogo, OfficialSealsTrio } from './components/Seals';
import { DashboardView } from './views/DashboardView';
import { LftDashboardView } from './views/LftDashboardView';
import { MapView } from './views/MapView';
import { GisMeasureView } from './views/GisMeasureView';
import { DatabaseView } from './views/DatabaseView';
import { SubsidiesView } from './views/SubsidiesView';
import { ReportsView } from './views/ReportsView';
import { AccountsView } from './views/AccountsView';
import { EvaluationView } from './views/EvaluationView';
import { SettingsView } from './views/SettingsView';
import { AccountProfileView, BarangaysView, LegalDecreesView, RegistryFormCustomizationView } from './views/AdminManagementViews';
import { FarmParcel, Barangay, PortalTab, User } from './types';
import { BARANGAYS } from './data/barangays';
import { AdminProfileModal } from './components/AdminProfileModal';
import { LftAccountSettingsModal } from './components/LftAccountSettingsModal';
import { UnifiedSidebarNav } from './components/UnifiedSidebarNav';
import { RiceSsistantChat } from './components/RiceSsistantChat';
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
  Shield
} from 'lucide-react';

const fieldSections = [['map','GIS Rice Map'],['eartags','Rice Farm Records'],['subsidies','Crops & Seed Distribution'],['reports','Print Official Reports']] as const;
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
    setSyncNotification,
    activeTab,
    setActiveTab
  } = useApp();

  const [isAdminProfileOpen, setIsAdminProfileOpen] = useState(false);
  const [isLftAccountModalOpen, setIsLftAccountModalOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Role permissions check
  const isCentralAdmin = currentUser?.role === 'Central Admin';

  const [viewMode, setViewMode] = useState<'landing' | 'portal'>('landing');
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
  const [distributionView, setDistributionView] = useState<'inventory' | 'programs'>('inventory');
  const [isCropPlantingOpen, setIsCropPlantingOpen] = useState(false);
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
          if (currentUser && currentUser.role !== 'Central Admin' && ['dashboard', 'accounts', 'photos', 'registry_form', 'gis_measure'].includes(target)) {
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
        } else if (tabParam && ['dashboard', 'lft_dashboard', 'brgy_dashboard', 'map', 'gis_measure', 'eartags', 'subsidies', 'reports', 'accounts', 'photos', 'settings', 'legal_decrees', 'barangays', 'account', 'registry_form'].includes(tabParam)) {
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
      if (activeTab === 'dashboard' || activeTab === 'accounts' || activeTab === 'photos' || activeTab === 'registry_form' || activeTab === 'gis_measure') {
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
    subTab?: 'profile' | 'municipal' | 'featured_card' | 'display' | 'media' | 'landing'
  ) => {
    const adminOnlyTabs: PortalTab[] = ['dashboard', 'accounts', 'photos', 'registry_form', 'gis_measure'];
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
    }
  };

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
        return 'Crops & Seed Distribution';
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
      settings: 'Manage your account, municipal registry details, media, and display preferences.'
      , legal_decrees: 'Official law registry · Legislative database of enacted municipal ordinances and references.'
      , barangays: 'Configure all 15 barangay jurisdictions, GIS boundaries, land area, and extension worker assignments.'
      , account: 'Manage your officer profile, contact details, and account security.'
      , registry_form: 'Configure the fields displayed in the Rice Farm Registration and Crop & Planting forms.'
    };
    return descriptions[activeTab] || 'Rice Farm Registry and Georeferencing';
  };

  useLivePage(!currentUser ? '' : isAddParcelOpen ? (editingParcel ? 'Edit farm' : 'Farm registration') :
    isCropPlantingOpen ? 'Crop planting' : selectedParcel ? 'Farm details' : selectedBarangay ? 'Barangay details' :
    isAdminProfileOpen || isLftAccountModalOpen ? 'Account details' : pageNames[activeTab]);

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
    <VisitorPresence login={isLoginModalOpen}/>
    <LandingPage language={language} setLanguage={setLanguage} onOpenLogin={handleOpenLogin} onNavigateToPortalTab={handleOpenLogin}/>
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

        <div className={`app-portal relative z-10 flex ${activeTab === 'registry_form' ? 'h-dvh overflow-hidden' : 'min-h-screen'} ${bgActive && bgPhotoUrl ? 'has-portal-wallpaper bg-transparent' : 'bg-[#f4f6f1]'}`}>
          {/* Mobile Sidebar Backdrop */}
          {mobileSidebarOpen && (
            <div
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden backdrop-blur-sm"
            />
          )}

          {/* Registry navigation */}
          <aside
            style={{backgroundColor:sidebarColor(municipalBranding.appearance)}} className={`portal-sidebar fixed inset-y-0 left-0 z-50 bg-gov-forest text-white flex flex-col justify-between border-r border-gov-forest-dark transition-all duration-300 lg:translate-x-0 lg:static lg:h-dvh shrink-0 ${
              mobileSidebarOpen ? 'translate-x-0 w-68' : '-translate-x-full lg:translate-x-0'
            } ${isSidebarCollapsed ? 'lg:w-[70px]' : 'lg:w-68'}`}
          >
            {/* Top Branding & Seals */}
            {!isSidebarCollapsed ? (
              <div className="p-3.5 border-b border-white/10 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between">
                  <RegistryLogos value={municipalBranding.appearance}/>
                  <div className="flex items-center gap-1">
                    {/* Mobile Sidebar Close Button */}
                    <button
                      type="button"
                      onClick={() => setMobileSidebarOpen(false)}
                      className="lg:hidden p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-sm bg-white/10 text-emerald-100 border border-white/15 uppercase tracking-wider inline-block">
                      {isCentralAdmin ? 'Central Admin' : permissions.isLftOfficer ? 'LFT Officer' : 'Staff'}
                    </span>
                    {!isOnline ? (
                      <button
                        type="button"
                        onClick={() => syncOfflineQueue()}
                        className="flex items-center gap-1 text-[9.5px] font-semibold text-amber-300 hover:text-amber-200 transition cursor-pointer"
                        title="Click to attempt synchronization"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <span>Offline ({offlineQueueCount})</span>
                      </button>
                    ) : offlineQueueCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => syncOfflineQueue()}
                        className="flex items-center gap-1 text-[9.5px] font-semibold text-sky-300 hover:text-white transition cursor-pointer"
                        title="Records queued offline. Click to upload now."
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                        <span>Syncing ({offlineQueueCount})</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1 text-[9.5px] font-semibold text-emerald-300" title="Connected to Supabase Realtime">
                        <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                        <span>{realtimeStatus === 'connected' ? 'Live Synced' : realtimeStatus}</span>
                      </div>
                    )}
                  </div>
                  <span className="font-serif text-[13px] font-bold text-white block leading-snug mt-1.5">
                    {municipalBranding?.registryTitle || 'Rice Farm Registry & GIS'}
                  </span>
                  <p className="text-[10px] text-white/65 leading-tight">
                    {municipalBranding?.municipalityName || 'Municipality of Silago'} • {municipalBranding?.officeName || 'Municipal Agriculture Office'}
                  </p>
                </div>

                {/* User Profile Card */}
                <div className="bg-white/[0.05] border border-white/12 rounded p-2 flex items-center gap-2.5">
                  <div className="relative shrink-0">
                    <div className="w-8 h-8 rounded bg-gov-green text-white font-bold flex items-center justify-center text-xs overflow-hidden border border-white/20">
                      {(currentUser?.photoUrl || (isCentralAdmin && adminProfile.photoUrl)) ? (
                        <SafeImage
                          src={currentUser?.photoUrl || (isCentralAdmin ? adminProfile.photoUrl : '')}
                          alt="User Avatar"
                          fallbackType="farmer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{currentUser?.name ? currentUser.name.charAt(0) : (isCentralAdmin ? 'A' : permissions.isLftOfficer ? 'L' : 'P')}</span>
                      )}
                    </div>
                    <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-gov-forest ${currentUser ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-white block truncate leading-tight">
                      {currentUser?.name || (isCentralAdmin ? adminProfile.name : 'Staff')}
                    </span>
                    <span className="text-[10px] text-white/65 block truncate leading-tight mt-0.5">
                      {currentUser?.title || (isCentralAdmin ? adminProfile.title : 'View-Only Mode (Sign in to edit)')}
                    </span>
                  </div>
                  {!currentUser && (
                    <button
                      type="button"
                      onClick={() => setIsLoginModalOpen(true)}
                      className="px-2 py-1 bg-gov-green hover:bg-emerald-800 text-white rounded text-[10px] font-semibold transition cursor-pointer shrink-0"
                    >
                      Sign In
                    </button>
                  )}
                </div>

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
                  className="w-full py-2 px-3 rounded border border-white/20 bg-gov-green hover:bg-emerald-800 text-white font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-emerald-200" />
                  <span>{permissions.isPublicVisitor ? '+ Register (Login Required)' : '+ Register Farmer & Farm'}</span>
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
                    className="w-full py-1.5 px-3 rounded border border-white/15 bg-white/[0.06] hover:bg-white/12 text-white/95 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Wheat className="w-3.5 h-3.5 text-amber-300" />
                    <span>Crop &amp; Planting Form</span>
                  </button>
                )}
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
                    } else if (isCentralAdmin) {
                      setIsAdminProfileOpen(true);
                    } else {
                      setIsLftAccountModalOpen(true);
                    }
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
                    title="Crop & Planting Form (Select Registered Farmer)"
                  >
                    <Wheat className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Unified Accordion Sidebar Navigation Component */}
            <UnifiedSidebarNav showEvaluation={evaluationAvailable}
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
                else if (isCentralAdmin) setIsAdminProfileOpen(true);
                else setIsLftAccountModalOpen(true);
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
                {/* Language Switcher */}
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Language</span>
                  <div className="flex items-center bg-white/5 p-0.5 rounded-lg border border-white/10 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setLanguage('EN')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                        language === 'EN' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLanguage('CEB')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                        language === 'CEB' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      CEB
                    </button>
                  </div>
                </div>

                {/* Status Row */}
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full inline-block ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                    <span className="text-white font-medium">{isOnline ? 'Online' : 'Offline'}</span>
                  </div>
                  <span className="text-slate-400 font-medium">GIS Synced</span>
                </div>

                <button type="button" onClick={()=>{setMobileSidebarOpen(false); setViewMode('landing'); window.scrollTo(0,0);}} className="w-full block rounded border border-white/20 p-2 text-center text-xs text-white hover:bg-white/10">View landing page</button>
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
          <div className={`flex h-dvh min-w-0 flex-1 flex-col ${activeTab === 'registry_form' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
            {/* Flush Formal Office Top Header Bar */}
            <header className="portal-topbar bg-white border-b border-gov-line px-4 sm:px-6 py-2.5 flex items-center justify-between sticky top-0 z-30 gap-4 shrink-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                {/* Mobile sidebar toggle button */}
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="lg:hidden p-1.5 rounded border border-gov-line text-gov-muted hover:bg-gov-canvas transition cursor-pointer"
                  title="Open Navigation Menu"
                >
                  <Menu className="w-4 h-4" />
                </button>

                {/* Desktop sidebar collapse/expand toggle button */}
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                  className="hidden lg:flex p-1.5 rounded border border-gov-line text-gov-muted hover:bg-gov-canvas hover:text-gov-ink transition cursor-pointer"
                  title={isSidebarCollapsed ? "Expand Sidebar (Full labels)" : "Collapse Sidebar (Icon rail)"}
                >
                  {isSidebarCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4 text-gov-green" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>

                <RegistryLogos compact value={municipalBranding.appearance}/>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-serif font-bold text-[15px] text-gov-ink tracking-tight truncate">
                      {municipalBranding?.municipalityName ? municipalBranding.municipalityName.toUpperCase() : 'MUNICIPALITY OF SILAGO'}
                    </span>
                    <span className="gov-badge gov-badge-green">
                      {isCentralAdmin ? 'Admin' : permissions.isLftOfficer ? 'LFT Officer' : 'Staff'}
                    </span>
                    <span className="hidden md:inline text-[10.5px] font-semibold uppercase tracking-widest text-gov-muted truncate">
                      {municipalBranding?.registryTitle ? municipalBranding.registryTitle.toUpperCase() : 'MUNICIPAL RICE REGISTRY & GEOREFERENCING'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-gov-muted mt-0.5">
                    <span>Workspace</span>
                    <span>&rsaquo;</span>
                    <span className="font-semibold text-gov-ink">
                      {activeTab === 'eartags' ? 'Rice Records' : getHeaderTitle()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {currentUser?.username === 'silago.test' && (
                  <span className="hidden sm:inline-flex gov-badge gov-badge-gold uppercase tracking-wide">
                    Test Account
                  </span>
                )}
                {/* PWA Install Button */}
                <PWAInstallButton compact className="hidden sm:inline-flex" />

                {/* Clean Rectangular Office User Menu */}
                <div
                  onClick={() => {
                    if (!currentUser) setIsLoginModalOpen(true);
                    else if (isCentralAdmin) setIsAdminProfileOpen(true);
                    else setIsLftAccountModalOpen(true);
                  }}
                  className="flex items-center gap-2 px-2.5 py-1 rounded border border-gov-line bg-white hover:bg-gov-canvas transition cursor-pointer ml-1"
                  title="User Account & Settings"
                >
                  <div className="w-7 h-7 rounded-sm bg-gov-forest text-white font-semibold flex items-center justify-center text-xs overflow-hidden">
                    {currentUser?.photoUrl || (isCentralAdmin && adminProfile.photoUrl) ? (
                      <SafeImage
                        src={currentUser?.photoUrl || (isCentralAdmin ? adminProfile.photoUrl : '')}
                        alt="Avatar"
                        fallbackType="farmer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{currentUser?.name ? currentUser.name.charAt(0) : (isCentralAdmin ? 'A' : permissions.isLftOfficer ? 'L' : 'P')}</span>
                    )}
                  </div>
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-semibold text-gov-ink leading-tight">
                      {currentUser?.name || 'Staff'}
                    </span>
                    <span className="text-[10px] text-gov-muted leading-tight">
                      {currentUser?.title || 'View-Only Mode · Sign In to Edit'}
                    </span>
                  </div>
                </div>
              </div>
            </header>

            {/* Body View Area */}
            <main className={`portal-content min-h-0 flex-1 ${activeTab === 'registry_form' ? 'overflow-hidden p-2 sm:p-3' : 'p-4 sm:p-5 lg:p-6'} ${bgActive && bgPhotoUrl ? 'bg-transparent' : 'bg-gov-canvas'}`}>
              {activeTab === 'dashboard' && isCentralAdmin && (
                <DashboardView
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
                />
              )}

              {activeTab === 'subsidies' && currentUser && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2" aria-label="Distribution sections">
                    {(isCentralAdmin ? ['inventory', 'programs'] as const : ['inventory'] as const).map(view => <button key={view} type="button"
                      aria-pressed={distributionView === view} onClick={() => {setReleaseTarget(undefined);setDistributionView(view)}}
                      className={`rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold ${distributionView === view ? 'bg-emerald-800 text-white' : 'bg-white text-slate-800'}`}>
                      {view === 'inventory' ? 'Stock, requests & releases' : 'Programs & history'}
                    </button>)}
                  </div>
                  {distributionView === 'inventory' || !isCentralAdmin ? <OfficeDistributionView target={releaseTarget} key={currentUser.id || currentUser.username} onOpenCrops={() => {
                    setCropTargetParcel(null);
                    setIsCropPlantingOpen(true);
                  }} /> : <SubsidiesView onRelease={(program,parcel)=>{setReleaseTarget({program,parcel});setDistributionView('inventory')}} />}
                </div>
              )}

              {activeTab === 'reports' && <ReportsView initialBarangay={reportBarangayFilter} />}

              {activeTab === 'accounts' && isCentralAdmin && <><AccountsView /><OfficeAuditView /></>}

              {activeTab === 'evaluation' && evaluationAvailable && <EvaluationView key={explorationKey} onCompleted={submitted=>{
                setRatingStatus({key:explorationKey,done:true,submitted});
                setActiveTab('lft_dashboard');
              }} />}

              {activeTab === 'settings' && isCentralAdmin && (
                <SettingsView
                  onManageBarangays={() => handleNavigateToPortalTab('barangays')}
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
              {activeTab === 'account' && currentUser && <><AccountProfileView onSignOut={handleSignOut} />{(import.meta as any).env.VITE_STAFF_MFA==='true' && <StaffSecurity/>}</>}
              {activeTab === 'registry_form' && isCentralAdmin && <RegistryFormCustomizationView />}
            </main>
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

      <CropPlantingModal
        isOpen={Boolean(currentUser) && isCropPlantingOpen}
        initialParcel={cropTargetParcel}
        onClose={() => {
          setIsCropPlantingOpen(false);
          setCropTargetParcel(null);
        }}
      />

      <AdminProfileModal
        isOpen={isCentralAdmin && isAdminProfileOpen}
        onClose={() => setIsAdminProfileOpen(false)}
      />

      <LftAccountSettingsModal
        isOpen={permissions.isLftOfficer && isLftAccountModalOpen}
        onClose={() => setIsLftAccountModalOpen(false)}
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
  if (isPasswordRecoveryLocation) return <PasswordRecoveryPage />;
  return <AppProvider syncPortalNavigation><AppContent /></AppProvider>;
}

export default App;
