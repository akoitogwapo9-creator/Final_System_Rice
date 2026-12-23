import React, { useState } from 'react';
import { PortalTab } from '../types';
import { useApp } from '../context/AppContext';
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
  Sprout
} from 'lucide-react';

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
  parcelsCount
}) => {
  const { t } = useApp();
  const [navSearchQuery, setNavSearchQuery] = useState('');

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
          {
            id: 'subsidies',
            tab: 'subsidies' as PortalTab,
            label: 'Crops & Seed Distribution',
            icon: Sprout,
          }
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
  ].filter(item => isAuthenticated || !['eartags', 'reports'].includes(item.tab));

  // Admin section items (Settings placed last below User Accounts)
  const adminMenuItems = [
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
    !q || item.label.toLowerCase().includes(q)
  );
  const filteredAdmin = adminMenuItems.filter(item =>
    !q || item.label.toLowerCase().includes(q)
  );

  const menuGroups = [
    { title: 'Daily work', tabs: ['dashboard', 'lft_dashboard', 'map', 'evaluation'] },
    { title: 'Records and reports', tabs: ['eartags', 'reports', 'legal_decrees'] },
    { title: 'Assistance', tabs: ['subsidies'] },
    { title: 'Administration', tabs: ['barangays', 'account'] }
  ];

  // Collapsed icon-rail mode
  if (isSidebarCollapsed) {
    return (
      <div className="flex-1 overflow-y-auto sidebar-scroll py-3 px-2 space-y-1.5 flex flex-col items-center">
        {primaryMenuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.tab;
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
              const isActive = activeTab === item.tab;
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
    <div className="flex-1 overflow-y-auto sidebar-scroll px-3 py-2.5 space-y-3">
      {menuGroups.map(group => {
        const items = filteredPrimary.filter(item => group.tabs.includes(item.tab));
        if (isCentralAdmin && group.title === 'Administration') items.push(...filteredAdmin);
        if (!items.length) return null;
        return <div key={group.title} className="space-y-0.5">
          <div className="px-2.5 pb-1 text-xs font-semibold text-white/65">
            {group.title}
          </div>
          {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.tab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateTab(item.tab)}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[13.5px] transition cursor-pointer ${
                isActive
                  ? 'bg-white text-gov-forest font-semibold'
                  : 'text-white/80 hover:text-white hover:bg-white/8 font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-gov-green' : 'text-white/65'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm tabular-nums ${
                    isActive ? 'bg-gov-green-soft text-gov-forest' : 'bg-white/10 text-white/80'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>;
      })}


    </div>
  );
};
