import { ReportMarks } from './PrintLogos';
import React from 'react';
import { useApp } from '../context/AppContext';
import { DaLogo, SilagoSeal, SouthernLeyteSeal } from './Seals';
import { ReportLogoType } from './ReportLogoEditorModal';
import { Camera } from 'lucide-react';

interface StandardReportHeaderProps {
  republicHeader?: string;
  provinceHeader?: string;
  municipalityHeader?: string;
  officeHeader?: string;
  subtitle?: string;
  isEditable?: boolean;
  onEditLogo?: (logoType: ReportLogoType) => void;
  onHeaderChange?: (field: 'republicHeader' | 'provinceHeader' | 'municipalityHeader' | 'officeHeader', value: string) => void;
  className?: string;
}

/**
 * StandardReportHeader
 * Standardized across all 4 reports (Letter, Irrigators Directory, MPCSRS Report, Masterlist Registry)
 * Layout matches top-left app branding:
 * [Logo 1: Department of Agriculture] [Logo 2: Municipality of Silago Seal] [Logo 3: Province of Southern Leyte Seal]
 * All sized h-14 w-14 object-contain center-aligned above:
 * Republic of the Philippines
 * Province of Southern Leyte
 * MUNICIPALITY OF SILAGO
 * MUNICIPAL AGRICULTURE OFFICE
 */
export const StandardReportHeader: React.FC<StandardReportHeaderProps> = ({
  republicHeader: customRepublicHeader,
  provinceHeader: customProvinceHeader,
  municipalityHeader: customMunicipalityHeader,
  officeHeader: customOfficeHeader,
  subtitle,
  isEditable = false,
  onEditLogo,
  onHeaderChange,
  className = ''
}) => {
  const { daLogoUrl, silagoLogoUrl, southernLeyteLogoUrl, municipalBranding } = useApp();
  const republicHeader = customRepublicHeader || municipalBranding.republicText || 'Republic of the Philippines';
  const provinceHeader = customProvinceHeader || municipalBranding.provinceText || 'Province of Southern Leyte';
  const municipalityHeader = customMunicipalityHeader || municipalBranding.municipalityName;
  const officeHeader = customOfficeHeader || municipalBranding.officeName;

  return (
    <div className={`flex flex-col items-center justify-center pb-3 border-b-2 border-black text-center select-none ${className}`}>
      <ReportMarks/>
      {/* Official Hierarchy Text */}
      <div className="text-center w-full max-w-xl mx-auto space-y-0.5">
        {isEditable && onHeaderChange ? (
          <div className="space-y-0.5">
            <input
              type="text"
              value={republicHeader}
              onChange={(e) => onHeaderChange('republicHeader', e.target.value)}
              className="text-center font-sans tracking-wide text-black text-xs sm:text-[13px] font-normal w-full border border-transparent hover:border-slate-300 focus:border-amber-500 focus:bg-amber-50/40 rounded-xs outline-hidden print:border-none print:bg-transparent"
            />
            <input
              type="text"
              value={provinceHeader}
              onChange={(e) => onHeaderChange('provinceHeader', e.target.value)}
              className="text-center font-sans tracking-wide text-black text-xs sm:text-[13px] font-normal w-full border border-transparent hover:border-slate-300 focus:border-amber-500 focus:bg-amber-50/40 rounded-xs outline-hidden print:border-none print:bg-transparent"
            />
            <input
              type="text"
              value={municipalityHeader}
              onChange={(e) => onHeaderChange('municipalityHeader', e.target.value)}
              className="text-center text-sm sm:text-base font-serif font-black tracking-wider text-black uppercase leading-tight w-full border border-transparent hover:border-slate-300 focus:border-amber-500 focus:bg-amber-50/40 rounded-xs outline-hidden print:border-none print:bg-transparent"
            />
            <input
              type="text"
              value={officeHeader}
              onChange={(e) => onHeaderChange('officeHeader', e.target.value)}
              className="text-center font-sans font-black tracking-wide text-black uppercase text-xs sm:text-[13px] leading-tight w-full border border-transparent hover:border-slate-300 focus:border-amber-500 focus:bg-amber-50/40 rounded-xs outline-hidden print:border-none print:bg-transparent"
            />
          </div>
        ) : (
          <>
            <p className="text-xs sm:text-[13px] font-sans tracking-wide text-black font-normal leading-tight">
              {republicHeader}
            </p>
            <p className="text-xs sm:text-[13px] font-sans tracking-wide text-black font-normal leading-tight">
              {provinceHeader}
            </p>
            <h1 className="text-sm sm:text-base font-serif font-black tracking-wider text-black uppercase leading-tight mt-0.5">
              {municipalityHeader}
            </h1>
            <h2 className="text-xs sm:text-[13px] font-sans font-black tracking-wide text-black uppercase leading-tight mt-0.5">
              {officeHeader}
            </h2>
          </>
        )}
        {subtitle && (
          <p className="text-[11px] font-sans font-bold text-slate-800 uppercase tracking-wider pt-0.5">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
