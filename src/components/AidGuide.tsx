import type { PortalTab } from '../types';

type Page = 'aid_programs' | 'aid_stock' | 'aid_priority' | 'subsidies' | 'aid_history';
const NAMES: Record<Page, string> = { aid_programs: 'Assistance Programs', aid_stock: 'Seed & Fertilizer Stock', aid_priority: 'Who to Prioritize', subsidies: 'Give Seed & Fertilizer', aid_history: 'Assistance History' };

const GUIDES: Record<Page, { steps: string[]; fair: string; next: Page[] }> = {
  aid_programs: {
    steps: ['Click Add program. Write what will be given, how much, for which season, and the day and place.', 'Set it to Open when farmers can receive. Only open programs appear in Give Seed & Fertilizer.', 'Click a program to see who has received and who has not. Click Prioritize to see who should receive first.', 'When the giving is done, click Mark as finished. For the next season, click Copy for a new season.'],
    fair: 'Turn on “Show on the landing page” so every farmer can see the item, amount, day and place. Names stay private.', next: ['aid_stock', 'aid_priority']
  },
  aid_stock: {
    steps: ['Add each delivery when it reaches the office.', 'Check “Is the stock enough?” before you announce a release day.', 'Do not subtract by hand. Each saved release lowers the stock.', 'Click See in and out on an item to see its deliveries and who received it. A wrong delivery can be deleted there.'],
    fair: 'Every delivery and release is listed below with the staff who recorded it. Print the inventory and compare it with the actual count.', next: ['aid_priority', 'subsidies']
  },
  aid_priority: {
    steps: ['Choose the program, type how many farmers can be served, then click Prioritize.', 'Read “Give first”. The reason is written beside each name.', 'Look into the names under “Check first” before giving.', 'Print the list and have the MAO sign it.'],
    fair: 'Every farmer gets points from the same rules. Name, sex, age and barangay do not add points. Open “How is the order decided?” to show anyone the rules.', next: ['subsidies']
  },
  subsidies: {
    steps: ['Answer the waiting requests first, if there are any.', 'Choose what you are giving.', 'Find the farmer and click Give. Read the warning if one appears.', 'Have the farmer sign the receipt, then type its number and save. Click Next to open the following farmer.'],
    fair: 'A farmer who already received from the program is blocked. The same input in the same season needs approval from the Central Admin. If one person has two records, what either record received counts for both.', next: ['aid_history']
  },
  aid_history: {
    steps: ['Look at the possible duplicates first and compare them with the signed receipts.', 'Filter by date, barangay or type, then print the report.', 'Click a farmer to see everything that farmer has received.', 'Delete a wrong record and write why. The stock is corrected and the farmer can receive again.', 'Use Add past release only for assistance given before this system was used.'],
    fair: 'Each record shows the date, receipt number and staff who recorded it. Records without a receipt number are counted so they can be completed.', next: ['aid_programs']
  }
};

/** Short instructions for one assistance page. Closed until someone needs it. */
export function AidGuide({ page, isAdmin, onOpen }: { page: Page; isAdmin: boolean; onOpen: (tab: PortalTab) => void }) {
  const guide = GUIDES[page];
  const steps = isAdmin ? guide.steps : page === 'aid_stock' ? ['Check that the item is still in stock before you visit farmers.', 'If it is running low, tell the MAO. Only the Central Admin adds deliveries.'] : guide.steps;
  const next = guide.next.filter((item) => isAdmin || item === 'subsidies' || item === 'aid_stock');
  return <details className="rounded-lg border border-gov-line bg-white text-sm">
    <summary className="cursor-pointer px-4 py-3 font-semibold text-gov-green">How to use this page</summary>
    <div className="grid gap-6 border-t border-gov-line p-4 sm:p-5 lg:grid-cols-[3fr_2fr]">
      <ul className="list-disc space-y-2 pl-5 leading-relaxed">{steps.map((step) => <li key={step}>{step}</li>)}</ul>
      <div><p className="font-semibold">How it stays fair and open</p><p className="mt-1 leading-relaxed">{guide.fair}</p>
        {next.length > 0 && <p className="mt-4 flex flex-wrap items-center gap-2">After this, open {next.map((item) => <button key={item} type="button" className="gov-btn gov-btn-secondary" onClick={() => onOpen(item)}>{NAMES[item]}</button>)}</p>}</div>
    </div>
  </details>;
}
