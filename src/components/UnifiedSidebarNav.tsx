import { INBOX_EVENT } from '../utils/farmerInbox';
import { newReportCount } from '../utils/fieldService';
import React, { useState } from 'react';
import { PortalTab } from '../types';
import { useApp } from '../context/AppContext';
import { harvestBoard } from '../data/farmPlan';
import {
  LayoutDashboard,
  Activity,
  Compass,
  Wheat,
  Printer,
  Users,
  Settings,
  Globe,
  Sliders,
  ClipboardCheck,
  FileText,
  Search,
  MessageSquare,
  Shield,
  Layers,
  Sparkles,
  ExternalLink,
  Sprout,
  CalendarCheck,
  HandHeart,
  ChevronDown
} from 'lucide-react';
import { AID_TABS } from './AidTabs';

interface UnifiedSidebarNavProps {
  activeTab: PortalTab;
  onNavigateTab: (tab: PortalTab) => void;
  onOpenAddParcel: () => void;
  onOpenAccount?: () => void;
  isAuthenticated?: boolean;
  isCentralAdmin: boolean;
  isSidebarCollapsed: boolean;
  showEvaluation: boolean;
  parcelsCount: number;
  header?: React.ReactNode;
  unreadMessages?: number;
}

export const UnifiedSidebarNav: React.FC<UnifiedSidebarNavProps> = ({
  activeTab,
  onNavigateTab,
  onOpenAddParcel,
  onOpenAccount,
  isAuthenticated = false,
  isCentralAdmin,
  isSidebarCollapsed,
  showEvaluation,
  parcelsCount,
  header,
  unreadMessages = 0
}) => {
  const { t, parcels } = useApp();
  const [newReports, setNewReports] = React.useState(0);
  React.useEffect(() => { if (!isAuthenticated) return; const load = () => { if (!document.hidden) void newReportCount().then(setNewReports); }; load(); const timer = setInterval(load, 120000); window.addEventListener(INBOX_EVENT, load); return () => { clearInterval(timer); window.removeEventListener(INBOX_EVENT, load); }; }, [isAuthenticated, activeTab]);
  const readyCount = React.useMemo(() => harvestBoard(parcels).filter((row) => row.status !== 'Ripening').length, [parcels]);
  const [navSearchQuery, setNavSearchQuery] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  React.useEffect(() => { document.querySelector('.portal-sidebar [aria-current="page"]')?.scrollIntoView({ block: 'nearest' }); }, [activeTab]);

  // Main menu items filtered strictly by authentication & role
  const primaryMenuItems = [
    ...(isAuthenticated
      ? [
          {
            id: isCentralAdmin ? 'dashboard' : 'lft_dashboard',
            tab: (isCentralAdmin ? 'dashboard' : 'lft_dashboard') as PortalTab,
            label: 'Dashboard',
            icon: isCentralAdmin ? LayoutDashboard : Activity,
          },
        ]
      : []),
    {
        id: 'map',
        tab: 'map' as PortalTab,
        label: 'GIS Rice Map',
        icon: Compass,
    },
    {
      id: 'eartags',
      tab: 'eartags' as PortalTab,
      label: 'Rice Farm Records',
      icon: Wheat,
      badge: parcelsCount > 0 ? parcelsCount : undefined
    },
    ...(isAuthenticated
      ? [
          { id: 'subsidies', tab: 'subsidies' as PortalTab, label: 'Agricultural Assistance', icon: HandHeart },
          { id: 'harvest', tab: 'harvest' as PortalTab, label: 'Ready for Harvest', icon: CalendarCheck, badge: readyCount || undefined },
          { id: 'crop_health', tab: 'crop_health' as PortalTab, label: 'Barangay Crop Health', icon: Shield },
          { id: 'crop_advisor', tab: 'crop_advisor' as PortalTab, label: 'Crop Advisor', icon: Sprout },
          { id: 'field_reports', tab: 'field_reports' as PortalTab, label: 'Field Reports', icon: ClipboardCheck, badge: newReports || undefined },
          { id: 'notices', tab: 'notices' as PortalTab, label: 'Notices and Guides', icon: FileText },
          { id: 'messages', tab: 'messages' as PortalTab, label: 'Messages', icon: MessageSquare, badge: unreadMessages || undefined },
          { id: 'activity', tab: 'activity' as PortalTab, label: 'Activity Log', icon: Activity }
        ]
      : []),
    {
      id: 'reports',
      tab: 'reports' as PortalTab,
      label: 'Print Official Reports',
      icon: Printer,
    },
    ...(showEvaluation ? [{
      id: 'evaluation',
      tab: 'evaluation' as PortalTab,
      label: isCentralAdmin ? 'Total User Rating' : 'Rate the System',
      icon: ClipboardCheck,
    }] : []),
    ...(isCentralAdmin
      ? [
          {
            id: 'barangays',
            tab: 'barangays' as PortalTab,
            label: 'Manage Barangay (15)',
            icon: Layers,
          }
        ]
      : []),
    {
      id: 'legal_decrees',
      tab: 'legal_decrees' as PortalTab,
      label: 'Legal Decrees & Ordinances',
      icon: FileText,
    },
    ...(isAuthenticated
      ? [
          {
            id: 'account',
            tab: 'account' as PortalTab,
            label: 'My Account',
            icon: Users,
          }
        ]
      : [])
  ].filter(item => isAuthenticated || !['eartags', 'reports', 'messages'].includes(item.tab));

  // Admin section items (Settings placed last below User Accounts)
  const adminMenuItems = [
    {
      id: 'landing_cms',
      tab: 'landing_cms' as PortalTab,
      label: 'Landing Page',
      icon: Globe,
    },
    {
      id: 'registry_form',
      tab: 'registry_form' as PortalTab,
      label: 'Registry Form Customization',
      icon: Sliders,
    },
    {
      id: 'accounts',
      tab: 'accounts' as PortalTab,
      label: 'User Accounts',
      icon: Users,
    },
    {
      id: 'settings',
      tab: 'settings' as PortalTab,
      label: 'Settings',
      icon: Settings,
    }
  ];

  // Filter items by nav search query
  const q = navSearchQuery.toLowerCase().trim();
  const filteredPrimary = primaryMenuItems.filter(item =>
    !q || item.label.toLowerCase().includes(q) || item.tab === 'subsidies' && 'give programs who to prioritize stock assistance history distribution'.includes(q)
  );
  const filteredAdmin = adminMenuItems.filter(item =>
    !q || item.label.toLowerCase().includes(q)
  );

  const menuGroups = [
    { title: 'Every day', tabs: ['dashboard', 'lft_dashboard', 'eartags', 'map', 'subsidies'] },
    { title: 'Crops', tabs: ['crop_advisor', 'harvest', 'field_reports'] },
    { title: 'Office', tabs: ['notices', 'messages', 'reports'] },
    // Used now and then. Folded under More, but searching still finds them.
    { title: 'More records', more: true, tabs: ['crop_health', 'legal_decrees', 'activity', 'barangays', 'evaluation', 'account'] },
    { title: 'System setup', more: true, tabs: [] as string[] }
  ];
  const inMore = menuGroups.some((group) => group.more && group.tabs.includes(activeTab)) || adminMenuItems.some((item) => item.tab === activeTab), showMore = moreOpen || inMore || Boolean(q);

  // One short line for pages whose names alone are easy to mix up.
  const uses: Partial<Record<PortalTab, string>> = {
    crop_advisor: 'What to plant, apply and treat', harvest: 'Set the harvest day', crop_health: 'Where crops have problems', field_reports: 'Requests, pests, floods, complaints', notices: 'Write to farmers',
    subsidies: isCentralAdmin ? 'Give, programs, stock, history' : 'Give and check the stock'
  };

  // Collapsed icon-rail mode
  if (isSidebarCollapsed) {
    return (
      <div className="flex-1 overflow-y-auto sidebar-scroll py-3 px-2 space-y-1.5 flex flex-col items-center">
        {primaryMenuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.tab || item.tab === 'subsidies' && AID_TABS.includes(activeTab);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateTab(item.tab)}
              className={`w-9 h-9 rounded-md flex items-center justify-center transition cursor-pointer relative ${
                isActive
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
              title={item.label}
            >
              <Icon className="w-4 h-4" />
              {item.badge !== undefined && (
                <span className="absolute -top-1 -right-1 px-1 py-0.2 bg-emerald-500 text-white text-[9px] font-bold rounded-sm">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {isCentralAdmin && (
          <>
            <div className="w-6 border-b border-white/15 my-1" />
            {adminMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.tab || item.tab === 'subsidies' && AID_TABS.includes(activeTab);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.tab)}
                  className={`w-9 h-9 rounded-md flex items-center justify-center transition cursor-pointer relative ${
                    isActive
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                  title={item.label}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </>
        )}

      </div>
    );
  }

  // Expanded formal office sidebar navigation
  return (
    <div className="flex-1 overflow-y-auto sidebar-scroll space-y-3 px-4 py-4">
      {header}
      <label className="sidebar-tile flex items-center gap-2 px-3"><Search className="h-4 w-4 shrink-0 opacity-70" />
        <input type="search" aria-label="Find a page" placeholder="Find a page..." value={navSearchQuery} onChange={(event) => setNavSearchQuery(event.target.value)}
          className="w-full min-w-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-current placeholder:opacity-60" /></label>
      {menuGroups.map(group => {
        const toggle = isAuthenticated && group.title === 'More records' && !q && !inMore && <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)} className="flex w-full cursor-pointer items-center justify-between rounded-[10px] px-3.5 py-2.5 text-[13px] font-semibold text-emerald-50 hover:bg-white/10"><span className="text-left">More<span className="block text-xs font-normal text-emerald-100/80">{isCentralAdmin ? 'Settings, accounts, activity and others' : 'Account, activity and others'}</span></span><ChevronDown className={`h-4 w-4 transition ${moreOpen ? 'rotate-180' : ''}`} /></button>;
        if (group.more && isAuthenticated && !showMore) return toggle ? <React.Fragment key={group.title}>{toggle}</React.Fragment> : null;
        const items = group.tabs.flatMap(tab => filteredPrimary.filter(item => item.tab === tab));
        if (isCentralAdmin && group.title === 'System setup') items.push(...filteredAdmin);
        if (!items.length) return null;
        return <React.Fragment key={group.title}>{toggle}<div className="space-y-1">
          <h2 className="px-3.5 pb-0.5 pt-2 text-xs font-semibold text-emerald-200/80">{group.title}</h2>
          {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.tab || item.tab === 'subsidies' && AID_TABS.includes(activeTab);
          return (
            <button
              key={item.id}
              aria-current={isActive ? 'page' : undefined}
              type="button"
              onClick={() => onNavigateTab(item.tab)}
              className={`w-full flex items-center justify-between rounded-[10px] px-3.5 py-2.5 text-[13px] transition cursor-pointer ${
                isActive
                  ? 'bg-emerald-600 text-white font-bold shadow-[inset_3px_0_0_#c7dc96]'
                  : 'text-emerald-50 hover:bg-white/10 font-semibold'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-emerald-300'}`} />
                <span className="min-w-0 text-left"><span className="block truncate">{item.label}</span>{uses[item.tab] && <span className={`block truncate text-xs font-normal ${isActive ? 'text-white' : 'text-emerald-100/80'}`}>{uses[item.tab]}</span>}</span>
              </div>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm tabular-nums ${
                    isActive ? 'bg-white/20 text-white' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div></React.Fragment>;
      })}


    </div>
  );
};
