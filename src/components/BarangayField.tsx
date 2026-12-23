import type { CSSProperties } from 'react';

export interface FieldPlant { name: string; label: string; farms: number; area: number; ripe: number }

const GRAINS = [[30, 14], [34, 17], [38, 22], [41, 28], [43, 35], [27, 19], [32, 24], [37, 31], [40, 40]];

/** One rice plant for each barangay. Height is rice area and gold grain means a harvest is near. */
export function BarangayField({ plants, selected, onSelect }: { plants: FieldPlant[]; selected: string; onSelect: (name: string) => void }) {
  const most = Math.max(...plants.map((plant) => plant.area), 0.01);
  return <section aria-labelledby="field-title" className="rice-field overflow-hidden rounded-2xl border border-gov-line">
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 pt-4">
      <h2 id="field-title" className="text-base font-bold text-gov-ink">Silago rice fields today</h2>
      <p className="text-xs text-slate-700">Taller plants have more rice area. Gold grain means a harvest is near. Choose a barangay to see its figures.</p>
    </div>
    <ul className="grid grid-cols-5 px-2 pt-1 lg:grid-cols-[repeat(15,minmax(0,1fr))]">{plants.map((plant, index) => {
      const size = plant.farms ? 0.42 + 0.58 * Math.sqrt(plant.area / most) : 0.2;
      const grain = plant.ripe ? '#c8901c' : '#7fae5a';
      return <li key={plant.name}><button type="button" aria-pressed={selected === plant.name} onClick={() => onSelect(plant.name)}
        aria-label={`${plant.label}: ${plant.farms} ${plant.farms === 1 ? 'farm' : 'farms'}, ${plant.area.toFixed(2)} hectares, ${plant.ripe} near harvest`}
        className="rice-plant flex w-full cursor-pointer flex-col items-center rounded-lg px-0.5 pb-3 text-center" style={{ '--d': `${index * 55}ms` } as CSSProperties}>
        <svg viewBox="0 0 60 104" aria-hidden="true" className="h-24 w-full max-w-16 overflow-visible sm:h-28">
          <ellipse cx="30" cy="101" rx="19" ry="2.6" fill="#8fb7ae" />
          <g style={{ transform: `scale(${size})`, transformOrigin: '30px 101px' }}><g className="rice-grow"><g className="rice-sway" fill="none" strokeLinecap="round">
            <path d="M30 101C29 74 27 52 21 34M30 101C32 72 36 54 46 44M30 101C27 84 18 70 8 65M30 101C34 86 43 76 53 74" stroke="#3f8a4d" strokeWidth="3.4" />
            <path d="M30 101C30 66 26 34 29 12Q34 10 44 36" stroke="#2c6b41" strokeWidth="2.6" />
            {plant.farms > 0 && GRAINS.map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="2.2" ry="3.8" fill={grain} transform={`rotate(-28 ${x} ${y})`} />)}
          </g></g></g>
        </svg>
        <span className="mt-1.5 text-[11px] font-semibold leading-tight text-gov-ink">{plant.label}</span>
        <span className="text-[11px] tabular-nums text-slate-700">{plant.farms ? `${plant.area.toFixed(1)} ha` : 'No farms'}</span>
      </button></li>;
    })}</ul>
  </section>;
}
