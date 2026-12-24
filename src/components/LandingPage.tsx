import { FairShare } from './FairShare';
import { PopularRice } from './PopularRice';
import { OpenPrograms } from './OpenPrograms';
import { AboutRegistry, PhotoGallery, VideoList } from './LandingMedia';
import { blockOrder, DEFAULT_ASSISTANCE_INTRO, DEFAULT_PRIORITY_NOTE, landingSteps, publicPrograms, showsSection } from '../data/landingContent';
import type { LandingBlock, LandingSection } from '../data/landingContent';
import { FarmerAdvice } from './FarmerAdvice';
import { FarmerBoard } from './FarmerBoard';
import { Bulletin } from './Bulletin';
import {officeFields,facebookUrl,useHeroImage} from './PublicOffice';
import React, { useState, useMemo } from 'react';
import type { User, Language } from '../types';
import { BARANGAYS, getBarangayLabel, getBarangayPublicSector, getBarangayZone, getPublicSectorLabel, PublicBarangaySector } from '../data/barangays';
import { publicDecrees, DECREE_CATEGORIES, LegalDecree } from '../data/legalDecrees';
import { PortalTab } from '../types';
import { LogoRow, registryMarks } from './RegistryMarks';
import { DEFAULT_LANDING_PAGE_CONFIG, DEFAULT_MUNICIPAL_BRANDING, DEFAULT_OFFICE_CONTACT_INFO } from '../context/AppContext';
import { DEFAULT_REGISTRY_PREFERENCES } from '../data/registryPreferences';
import { supabase } from '../supabase';
import {
  ArrowRight,
  Shield,
  Phone,
  Smartphone,
  Mail,
  Clock,
  Menu,
  X,
  Megaphone,
  Download,
  Users,
  CheckCircle2,
  Sparkles,
  FileText,
  Scale,
  Search
} from 'lucide-react';
import { PWAInstallButton } from './common/PWAInstallButton';
import { landingText } from '../locales/landing';

export type Published = {
  revision:string;
  contact?:Partial<import('../types').OfficeContactInfo>;
  landing?:Partial<typeof DEFAULT_LANDING_PAGE_CONFIG>;
  preferences?:Partial<typeof DEFAULT_REGISTRY_PREFERENCES>;
  branding?:Partial<typeof DEFAULT_MUNICIPAL_BRANDING>;
  zones?:import('../data/barangays').BarangayProfiles;
  programs?:unknown;
  decrees?:unknown;
};

interface LandingPageProps {
  currentUser?: User;
  /** Unpublished content shown in the Landing Page editor. */
  preview?: Published;
  /** Given to the Central Admin only. Everyone else can only view. */
  onEditSection?: (section: string) => void;
  language: Language;
  setLanguage: (language: Language) => void;
  onOpenLogin: () => void;
  onNavigateToPortalTab: (
    tab: PortalTab,
    subTab?: 'profile' | 'municipal' | 'featured_card' | 'display' | 'media' | 'appearance'
  ) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  currentUser, language, setLanguage, onOpenLogin, preview, onEditSection,
  onNavigateToPortalTab
}) => {
  const t = (text: string) => landingText(language, text);

  const [live, publish] = useState<Published>({revision:''});
  const published = preview || live;
  const previewing = Boolean(preview);
  React.useEffect(() => {
    if (previewing) return;
    let stopped=false, loading=false, previous='';
    async function refresh() {
      if (loading || document.hidden) return;
      loading=true;
      try {
        const {data,error}=await supabase.rpc('registry_public_landing',{previous});
        if (!stopped && !error && data?.revision) {
          previous=data.revision;
          publish(data);
        }
      } finally { loading=false; }
    }
    void refresh();
    const timer=window.setInterval(refresh,5000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{stopped=true;clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[previewing]);
  const landingPageConfig={...DEFAULT_LANDING_PAGE_CONFIG,...published.landing};
  const show=(id:LandingSection)=>showsSection(landingPageConfig.sections,id);
  const showPrograms=show('programs') && publicPrograms(published.programs).length>0;
  const canEdit=currentUser?.role==='Central Admin' && onEditSection;
  const editing=(section:LandingBlock)=>canEdit ? ()=>canEdit(section) : undefined;
  const legalDecrees=useMemo(()=>publicDecrees(published.decrees),[published.decrees]);
  const registryPreferences={...DEFAULT_REGISTRY_PREFERENCES,...published.preferences};
  const municipalBranding={...DEFAULT_MUNICIPAL_BRANDING,...published.branding};
  const officeContactInfo=officeFields(published.contact ?? (published.revision?DEFAULT_OFFICE_CONTACT_INFO:{}));
  const facebook=facebookUrl(officeContactInfo.facebook);
  const barangayProfiles=published.zones || {};
  const logos=registryMarks(landingPageConfig.publicLogos);
  const [selectedDecreeModal, setSelectedDecreeModal] = useState<LegalDecree | null>(null);
  const [decreeCategory, setDecreeCategory] = useState<string>('All Documents');
  const [decreeQuery, setDecreeQuery] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const filteredDecrees = useMemo(() => {
    const q = decreeQuery.trim().toLowerCase();
    return (legalDecrees || []).filter(
      (d) =>
        (decreeCategory === 'All Documents' || d.category === decreeCategory) &&
        (!q ||
          d.title.toLowerCase().includes(q) ||
          d.number.toLowerCase().includes(q) ||
          (d.summary || '').toLowerCase().includes(q) ||
          d.text.toLowerCase().includes(q))
    );
  }, [legalDecrees, decreeCategory, decreeQuery]);

  const liveBarangays = BARANGAYS.map(b=>({...b,...barangayProfiles[b.name]?.details}));

  const [barangayFilter, setBarangayFilter] = useState<'all' | PublicBarangaySector>('all');
  const filteredBarangays = barangayFilter === 'all' ? liveBarangays
    : liveBarangays.filter((barangay) => getBarangayPublicSector(barangay.name, barangayProfiles) === barangayFilter);

  // Scroll to section helper
  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const heroBgColor = landingPageConfig?.heroBgColor || '#123b2b';
  const heroBgImageUrl = useHeroImage(landingPageConfig?.heroBgImageUrl);
  const heroBgOpacity = typeof landingPageConfig?.heroBgOpacity === 'number' ? landingPageConfig.heroBgOpacity : 45;
  const heroBgBlur = typeof landingPageConfig?.heroBgBlur === 'number' ? landingPageConfig.heroBgBlur : 0;
  const heroBgOverlayOpacity =
    typeof landingPageConfig?.heroBgOverlayOpacity === 'number' ? landingPageConfig.heroBgOverlayOpacity : 50;

  // Each part of the page. The office sets the order.
  const blocks: Record<LandingBlock, React.ReactNode> = {
    programs: showPrograms && <OpenPrograms value={published.programs} language={language} />,
    advice: show('advice') && <FarmerAdvice language={language} />,
    varieties: show('varieties') && <PopularRice language={language} />,
    board: <FarmerBoard language={language} sections={landingPageConfig.sections} />,
    progress: show('progress') && <FairShare language={language} />,
    assistance: show('assistance') && <section id="assistance" className="mx-auto mt-12 w-full max-w-7xl scroll-mt-24 px-4 sm:px-6">
        <div className="grid gap-8 border-y border-gov-line py-10 lg:grid-cols-[1fr_2fr]">
          <div><h2 className="text-2xl font-bold sm:text-3xl">{t('How to get seed and fertilizer')}</h2>
            <p className="mt-2 leading-relaxed">{t(landingPageConfig.assistanceIntro?.trim() || DEFAULT_ASSISTANCE_INTRO)}</p></div>
          <ol className="grid gap-6 sm:grid-cols-3">
            {landingSteps(landingPageConfig.assistanceSteps).map((step) => [t(step.title), t(step.body)]).map(([title, body], index) =>
              <li key={index}><span aria-hidden="true" className="text-3xl font-bold text-gov-gold">{index + 1}</span>
                <h3 className="mt-1 text-lg font-bold">{title}</h3><p className="mt-1 leading-relaxed">{body}</p></li>)}
          </ol>
          <p className="rounded-md bg-gov-gold-soft p-4 leading-relaxed lg:col-span-2"><strong>{t('Who goes first?')}</strong> {t(landingPageConfig.priorityNote?.trim() || DEFAULT_PRIORITY_NOTE)}</p>
        </div>
      </section>,
    about: show('about') && <AboutRegistry config={landingPageConfig} language={language} onEdit={editing('about')} />,
    gallery: show('gallery') && <PhotoGallery config={landingPageConfig} language={language} onEdit={editing('gallery')} />,
    videos: show('videos') && <VideoList config={landingPageConfig} language={language} onEdit={editing('videos')} />,
    barangays: registryPreferences.showBarangayDirectory && (
      <section id="barangays-section" className="py-10 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        {/* Header Row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-serif font-bold text-2xl sm:text-3xl text-gov-ink tracking-tight mt-1">
              {t(landingPageConfig?.coverageTitle || 'All 15 Barangays of Silago')}
            </h2>
            <p className="text-xs text-gov-muted mt-1">
              {t('Explore the barangays by coastal or inland sector.')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Filter barangays by public sector')}>
            {(['all', 'coastal', 'inland'] as const).map((sector) => (
              <button type="button" key={sector} aria-pressed={barangayFilter === sector} onClick={() => setBarangayFilter(sector)}
                className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${barangayFilter === sector
                  ? 'border-gov-forest bg-gov-forest text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-gov-green hover:bg-emerald-50'}`}>
                {t(sector === 'all' ? landingPageConfig?.filterAllLabel?.trim() || `All (${liveBarangays.length})` : getPublicSectorLabel(sector, landingPageConfig))}
              </button>
            ))}
          </div>
        </div>

        {/* 15 Barangay Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {!filteredBarangays.length && <p className="text-sm text-slate-600 sm:col-span-2">{t('No barangays are assigned to this sector.')}</p>}
          {filteredBarangays.map((b) => {
            return (
              <article key={b.name}
                className="bg-white text-left border border-gov-line rounded p-4 flex flex-col justify-between space-y-3"
              >
                {/* Top: Name & Dynamic Ecosystem Status Dot */}
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-xs sm:text-sm text-gov-ink group-hover:text-gov-green transition">
                    {getBarangayLabel(b.name, barangayProfiles)}
                    <span className="mt-1 block text-xs font-medium text-gov-muted">{t(getBarangayZone(b.name, barangayProfiles))}</span>
                  </span>
                </span>

                {!!b.purokNames?.length && <details className="text-xs text-emerald-900">
                  <summary className="cursor-pointer font-semibold">{t('View purok names')} ({b.purokNames.length})</summary>
                  <ul className="mt-2 list-disc pl-4 space-y-1">{b.purokNames.map(n=><li className="break-words" key={n}>{n}</li>)}</ul>
                </details>}
                {/* Bottom: Puroks & Dynamic Ecosystem Pill Badge */}
                <span className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-gov-line/60">
                  <span className="text-gov-muted font-medium">
                    {b.puroks} {b.puroks === 1 || language === 'CEB' ? 'Purok' : 'Puroks'}
                  </span>
                  <span className="text-gov-muted">{t(b.terrain)}</span>
                </span>
              </article>
            );
          })}
        </div>
      </section>
      ),
    laws: registryPreferences.showLegalRepository && (
      <section id="legal-decrees-section" className="border-t border-slate-200/80 bg-white py-12 px-4 sm:px-6 w-full">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 uppercase tracking-wider">
                <Scale className="w-3.5 h-3.5" />
                <span>{t('OFFICIAL LAW & POLICY REGISTRY')}</span>
              </span>
              <h2 className="font-serif font-black text-2xl sm:text-3xl text-[#173b2c] tracking-tight mt-1">
                {t('Rice Legal Decrees & Ordinances')}
              </h2>
              <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                {t("Enacted municipal ordinances, executive orders, Sangguniang Bayan resolutions, and DA mandates governing Silago's rice farms, irrigation buffers, and certified seed programs.")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={decreeQuery}
                  onChange={(e) => setDecreeQuery(e.target.value)}
                  placeholder={t('Search ordinance or law...')}
                  className="pl-8 pr-3 py-2 w-56 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {DECREE_CATEGORIES.filter((c) => c !== 'Archive').map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setDecreeCategory(cat)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                  decreeCategory === cat
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-300'
                }`}
              >
                {t(cat)}
              </button>
            ))}
          </div>

          {/* Decrees Grid */}
          {filteredDecrees.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDecrees.map((decree) => (
                <article
                  key={decree.id}
                  onClick={() => setSelectedDecreeModal(decree)}
                  className="bg-[#f8faf7] hover:bg-white border border-slate-200/90 hover:border-emerald-400 rounded-2xl p-5 shadow-2xs hover:shadow-md transition cursor-pointer flex flex-col justify-between space-y-3 group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold">
                        {decree.number || decree.category}
                      </span>
                      {decree.dateEnacted && (
                        <span className="text-[10px] font-medium text-slate-400">
                          {decree.dateEnacted}
                        </span>
                      )}
                    </div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[#173b2c] group-hover:text-emerald-700 transition leading-snug">
                      {decree.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                      {decree.summary || decree.text}
                    </p>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-bold text-emerald-700">
                    <span>{t(decree.category)}</span>
                    <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                      {t('Read Provisions')} <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-xs text-slate-500">
              {t('No legal decrees match your current filter. Try selecting “All Documents” or clearing your search.')}
            </div>
          )}
        </div>
      </section>
      )
  };

  return (
    <div lang={language === 'CEB' ? 'ceb' : 'en'} className="public-home min-h-screen bg-gov-canvas text-gov-ink font-sans flex flex-col selection:bg-gov-forest selection:text-white">
      {/* Official Municipal Header Bar */}
      <header id="block-top" className="bg-white border-b border-gov-line sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          {/* Left: 3 Official Seals and Titles */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3.5">
            <LogoRow logos={logos} className="shrink-0 max-w-28 sm:max-w-none"/>
            <div>
              <h1 className="font-serif font-bold text-gov-ink text-sm sm:text-base leading-tight">
                {municipalBranding?.officeName ? `${municipalBranding.officeName} - ${municipalBranding.municipalityName.replace('Municipality of ', '')}` : 'Municipal Agriculture Office - Silago'}
              </h1>
              <p className="text-[11px] text-gov-muted leading-tight">
                {municipalBranding?.registryTitle || 'Rice Farm Registry'} and Georeferencing
              </p>
            </div>
          </div>

          {/* Right: Nav Links and Actions */}
          <div className="flex items-center gap-2 sm:gap-3 text-xs font-semibold">
            {/* Anchor Links */}
            <div className="hidden xl:flex items-center gap-5 text-gov-muted">
              {show('about') && <button
                type="button"
                onClick={() => scrollToSection('about-section')}
                className="hover:text-gov-green transition cursor-pointer"
              >
                {t('About Office')}
              </button>}
              {registryPreferences.showBarangayDirectory && (<button
                type="button"
                onClick={() => scrollToSection('barangays-section')}
                className="hover:text-gov-green transition cursor-pointer"
              >
                {t('15 Barangays')}
              </button>)}
              {registryPreferences.showLegalRepository && (<button
                type="button"
                onClick={() => scrollToSection('legal-decrees-section')}
                className="hover:text-gov-green transition cursor-pointer"
              >
                {t('Legal Decrees')}
              </button>)}
              <button
                type="button"
                onClick={() => scrollToSection('contact-section')}
                className="hover:text-gov-green transition cursor-pointer"
              >
                {t('Contact & Support')}
              </button>
            </div>

            {/* PWA Install Button */}
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            {/* EN / CEB Language Switcher */}
            <div className="hidden sm:flex items-center border border-gov-line rounded overflow-hidden bg-gov-canvas p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('EN')}
                className={`px-2 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer ${
                  language === 'EN'
                    ? 'bg-gov-forest text-white'
                    : 'text-gov-muted hover:text-gov-ink bg-transparent'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('CEB')}
                className={`px-2 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer ${
                  language === 'CEB'
                    ? 'bg-gov-forest text-white'
                    : 'text-gov-muted hover:text-gov-ink bg-transparent'
                }`}
              >
                CEB
              </button>
            </div>

            {/* Sign In / Return to Portal Button */}
            {currentUser ? (
              <div className="hidden sm:flex items-center gap-2">
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <div className="text-left leading-none">
                    <span className="text-[9px] font-black text-emerald-800 uppercase block">{t('Signed In')}</span>
                    <span className="text-[11px] font-bold text-slate-800 max-w-[130px] truncate block">{currentUser.name}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateToPortalTab(currentUser.role === 'Central Admin' ? 'dashboard' : 'map')}
                  className="bg-[#1d5639] hover:bg-[#17432f] text-white font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap text-xs"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{t('Return to Portal')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="bg-[#1d5639] hover:bg-[#17432f] text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap text-xs"
                >
                  <span>{t('Sign In')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Mobile Hamburger Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
              aria-label={t('Toggle Navigation Menu')}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Slide-down Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-3 animate-in slide-in-from-top duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                {t('Language Selection')}
              </span>
              <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setLanguage('EN')}
                  className={`px-3 py-1 text-xs font-bold rounded transition ${
                    language === 'EN'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  English (EN)
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('CEB')}
                  className={`px-3 py-1 text-xs font-bold rounded transition ${
                    language === 'CEB'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Cebuano (CEB)
                </button>
              </div>
            </div>

            <div className="flex flex-col space-y-2 text-sm font-semibold text-slate-700">
              {show('about') && <button
                type="button"
                onClick={() => scrollToSection('about-section')}
                className="text-left py-2 px-3 rounded-xl hover:bg-slate-100 transition"
              >
                {t('About Municipal Office')}
              </button>}
              {registryPreferences.showBarangayDirectory && (<button
                type="button"
                onClick={() => scrollToSection('barangays-section')}
                className="text-left py-2 px-3 rounded-xl hover:bg-slate-100 transition"
              >
                {t('15 Rice Barangays')}
              </button>)}
              {registryPreferences.showLegalRepository && (<button
                type="button"
                onClick={() => scrollToSection('legal-decrees-section')}
                className="text-left py-2 px-3 rounded-xl hover:bg-slate-100 transition"
              >
                {t('Legal Decrees & Ordinances')}
              </button>)}
              <button
                type="button"
                onClick={() => scrollToSection('contact-section')}
                className="text-left py-2 px-3 rounded-xl hover:bg-slate-100 transition"
              >
                {t('Contact & Support')}
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateToPortalTab(currentUser.role === 'Central Admin' ? 'dashboard' : 'map');
                  }}
                  className="w-full bg-[#1d5639] hover:bg-[#17432f] text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs"
                >
                  <Shield className="w-4 h-4" />
                  <span>{t('Return to Staff Portal')} ({currentUser.name})</span>
                </button>
              ) : (
                <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenLogin();
                    }}
                    className="w-full bg-[#1d5639] hover:bg-[#17432f] text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs"
                  >
                    <span>{t('Sign In with Credentials')}</span>
                    <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Rice registry hero */}
      <section
        id="block-headline"
        className="relative isolate overflow-hidden border-b border-emerald-950/20 py-12 text-white sm:py-16 transition-colors duration-300"
        style={{ backgroundColor: heroBgColor }}
      >
        {heroBgImageUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 scale-105 bg-cover bg-center bg-no-repeat transition-all duration-500"
            style={{
              backgroundImage: `url(${JSON.stringify(heroBgImageUrl)})`,
              opacity: Math.max(0, Math.min(1, heroBgOpacity / 100)),
              filter: heroBgBlur > 0 ? `blur(${heroBgBlur}px)` : undefined
            }}
          />
        )}
        {heroBgImageUrl && heroBgOverlayOpacity > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(115deg, rgba(6, 24, 17, ${Math.min(0.95, heroBgOverlayOpacity / 100)}) 0%, rgba(10, 35, 24, ${Math.min(0.85, (heroBgOverlayOpacity * 0.72) / 100)}) 55%, rgba(6, 24, 17, ${Math.min(0.9, (heroBgOverlayOpacity * 0.85) / 100)}) 100%)`
            }}
          />
        )}
        <div className="pointer-events-none absolute -right-24 -top-32 h-[28rem] w-[28rem] rounded-full border border-emerald-100/10" />
        <div className="pointer-events-none absolute -right-8 -top-16 h-[22rem] w-[22rem] rounded-full border border-emerald-100/10" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_12%_20%,rgba(16,185,129,0.18),transparent_45%)]" />
        <div className="relative z-10 mx-auto grid max-w-7xl px-4 sm:px-6 grid-cols-1 items-center gap-10 lg:grid-cols-12">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-4">
            {/* Big Headline */}
            <h1 className="max-w-4xl font-serif text-4xl font-bold leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-[54px]">
              {t(landingPageConfig?.heroHeadline || 'A clearer view of every rice farm in Silago.')}
            </h1>

            {/* Subtitle */}
            <p className="max-w-2xl text-base font-normal leading-relaxed text-white/80 sm:text-lg">
              {t(landingPageConfig?.heroDescription || 'The Municipal Agriculture Office registry brings farmer records, georeferenced parcels, and field services together in one place.')}
            </p>

            {/* Action Buttons */}
            <div className="pt-2">
              {currentUser ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigateToPortalTab(currentUser.role === 'Central Admin' ? 'dashboard' : 'map')}
                    className="inline-flex cursor-pointer items-center gap-2 rounded bg-white px-5 py-2.5 text-xs font-bold text-gov-forest shadow-sm transition hover:bg-gov-green-soft sm:text-sm"
                  >
                    <Shield className="w-4 h-4" />
                    <span>
                      {currentUser.role === 'Central Admin'
                        ? t(landingPageConfig?.heroReturnBtnText || 'Return to Executive Dashboard')
                        : t(landingPageConfig?.heroReturnLftBtnText || 'Return to LFT Field Portal')}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <span className="rounded border border-white/20 bg-black/20 px-3 py-2 text-xs font-medium text-white/85">
                    {t('Signed in as')} <strong className="text-white">{currentUser.name}</strong>
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => canEdit('headline')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                      title="Edit the landing page"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>{t('Customize Landing Page')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  {show('advice') && <button type="button" onClick={() => scrollToSection('advice')} className="cursor-pointer rounded-md bg-white px-5 py-3 text-base font-bold text-gov-forest hover:bg-gov-green-soft">{t('What does your rice need now?')}</button>}
                  {show('assistance') && <button type="button" onClick={() => scrollToSection('assistance')} className="cursor-pointer rounded-md border border-white/60 px-5 py-3 text-base font-bold text-white hover:bg-white/10">{t('How to get seed and fertilizer')}</button>}
                  {show('weather') && <button type="button" onClick={() => scrollToSection('weather')} className="cursor-pointer rounded-md border border-white/60 px-5 py-3 text-base font-bold text-white hover:bg-white/10">{t('See the weather')}</button>}
                  {show('harvest') && <button type="button" onClick={() => scrollToSection('harvest')} className="cursor-pointer rounded-md border border-white/60 px-5 py-3 text-base font-bold text-white hover:bg-white/10">{t('Estimate my harvest')}</button>}
                </div>
              )}
            </div>
          </div>

          {/* Right column: updates from the office */}
          <div id="block-updates" className="lg:col-span-5"><Bulletin notices={landingPageConfig.announcements} language={language} /></div>
        </div>
      </section>

      {blockOrder(landingPageConfig.sectionOrder).map((id) => blocks[id] && <div key={id} id={'block-' + id} className="w-full">{blocks[id]}</div>)}

      {/* Official Footer */}
      <footer id="contact-section" className="bg-gov-forest-dark text-white/75 pt-12 pb-8 px-4 sm:px-6 mt-auto border-t border-white/10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pb-8 border-b border-white/10 text-xs">
          {/* Column 1: Seals & Address */}
          <div className="space-y-3">
            <LogoRow logos={logos} className="shrink-0 max-w-28 sm:max-w-none"/>
            <div>
              <strong className="text-white text-sm font-bold block">
                {landingPageConfig?.footerOfficeName?.trim() || 'Silago DA Office'}
              </strong>
              <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-wider block">
                {landingPageConfig?.footerOfficeSubtitle?.trim() || 'MUNICIPAL AGRICULTURE'}
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              {landingPageConfig?.footerOfficeAddress?.trim() || 'Office of the Municipal Agriculturist, Silago Municipal Hall Complex, Southern Leyte, Philippines 6607.'}
            </p>
          </div>

          {/* Column 2: Quick Navigation */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-xs">
              {t(landingPageConfig?.footerNavTitle || 'QUICK NAVIGATION')}
            </h4>
            <ul className="space-y-2 text-slate-400">
              <li>
                {show('about') && <button
                  type="button"
                  onClick={() => scrollToSection('about-section')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t(landingPageConfig?.footerNavAbout || 'About the Office')}
                </button>}
              </li>
              <li>
                {registryPreferences.showBarangayDirectory && (<button
                  type="button"
                  onClick={() => scrollToSection('barangays-section')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t(landingPageConfig?.footerNavDirectory || '15 Barangays Directory')}
                </button>)}
              </li>
              <li>
                {registryPreferences.showLegalRepository && (<button
                  type="button"
                  onClick={() => scrollToSection('legal-decrees-section')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('Legal Decrees & Ordinances')}
                </button>)}
              </li>
            </ul>
          </div>

          {/* Column 3: Office Hours & Hotline (Dynamic Central Admin Link) */}
          {Object.values(officeContactInfo).some(Boolean) && (<div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-xs">
              {officeContactInfo.hotline || officeContactInfo.mobile ? t('OFFICE HOURS & HOTLINE') : t('OFFICE CONTACT')}
            </h4>
            <ul className="space-y-2.5 text-slate-400">
               {officeContactInfo.schedule && <li className="flex items-start gap-2"><Clock size={15}/>{officeContactInfo.schedule}</li>}
              {(['hotline','mobile'] as const).map(key=>officeContactInfo[key] && <li key={key} className="flex items-center gap-2">
                {key==='hotline'?<Phone size={15}/>:<Smartphone size={15}/>}
                <a className="hover:underline" href={'tel:'+officeContactInfo[key].replace(/[^+0-9]/g,'')}>{key==='hotline'?'Hotline':'Mobile'}: {officeContactInfo[key]}</a>
              </li>)}
              {officeContactInfo.email && <li className="flex gap-2"><Mail size={15}/><a className="break-all hover:underline" href={'mailto:'+officeContactInfo.email}>{officeContactInfo.email}</a></li>}
              {facebook && <li><a href={facebook} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-white hover:underline"><span className="rounded-full bg-blue-600 text-center w-5 h-5">f</span> Facebook Page &#8599;</a></li>}
            </ul>
          </div>)}

          {/* Column 4: Portal Access */}
          <div className="space-y-2.5">
            <h4 className="font-bold text-white uppercase tracking-wider text-xs">
              {t(landingPageConfig?.footerPortalAccessTitle || 'PORTAL ACCESS')}
            </h4>
            <p className="text-slate-400 leading-relaxed">
              {t(landingPageConfig?.footerPortalAccessDesc || 'Restricted to authorized Municipal Agriculture Office staff and designated Local Farm Technicians (LFT).')}
            </p>
            {currentUser ? (
              <button
                type="button"
                onClick={() => onNavigateToPortalTab(currentUser.role === 'Central Admin' ? 'dashboard' : 'map')}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white font-bold text-xs w-full py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs mt-2"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{t(landingPageConfig?.footerPortalAccessBtn || 'Return to Portal')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="bg-[#1d5639] hover:bg-[#17432f] text-white font-bold text-xs w-full py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs mt-2"
              >
                <span>{t('Staff sign in')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Bottom Copyright */}
        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500 gap-2">
          <span>{landingPageConfig?.footerCopyright?.trim() || '© 2026 Municipality of Silago · Office of the Municipal Agriculturist'}</span>
          <span>{municipalBranding?.officeName || 'Municipal Agriculture Office - Silago'} · {municipalBranding?.registryTitle || 'Rice Farm Registry'}</span>
        </div>
      </footer>

      {/* Floating Active User Session Banner */}
      {currentUser && (
        <div className="fixed bottom-5 right-5 z-40 bg-[#071728]/95 backdrop-blur-md text-white p-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <div className="text-left leading-tight">
              <span className="text-[9px] uppercase font-black text-emerald-400 tracking-wider block">
                {t('Session Active')} ({currentUser.role})
              </span>
              <span className="text-xs font-bold text-slate-200 block truncate max-w-[140px] sm:max-w-[200px]">
                {currentUser.name}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToPortalTab(currentUser.role === 'Central Admin' ? 'dashboard' : 'map')}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
          >
            <span>{t('Go to Portal')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modals */}
      {selectedDecreeModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedDecreeModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="bg-[#123b2b] text-white px-6 py-5 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  {selectedDecreeModal.number && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-800 border border-emerald-600/60 text-lime-200 text-[10px] font-bold">
                      {selectedDecreeModal.number}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-emerald-200">
                    {t(selectedDecreeModal.category)}
                  </span>
                  {selectedDecreeModal.dateEnacted && (
                    <span className="text-[11px] text-emerald-300/80">
                      · {t('Enacted')} {selectedDecreeModal.dateEnacted}
                    </span>
                  )}
                </div>
                <h3 className="font-serif font-bold text-lg text-white leading-snug">
                  {selectedDecreeModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDecreeModal(null)}
                className="p-1.5 rounded-xl text-emerald-200 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                aria-label={t('Close decree dialog')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {selectedDecreeModal.summary && (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 font-medium leading-relaxed">
                  {selectedDecreeModal.summary}
                </div>
              )}
              <div className="whitespace-pre-line text-xs sm:text-sm text-slate-700 leading-relaxed">
                {selectedDecreeModal.text}
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              
              <button
                type="button"
                onClick={() => setSelectedDecreeModal(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                {t('Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
