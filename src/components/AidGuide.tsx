type Page = 'aid_programs' | 'aid_stock' | 'aid_priority' | 'subsidies' | 'aid_history';

const GUIDES: Record<Page, { steps: string[]; fair: string }> = {
  aid_programs: {
    steps: ['Click Add program. Write what will be given, how much, for which season, and the day and place.', 'Set it to Open when farmers can receive. Only open programs appear in Give.', 'Click a program to see who has received and who has not. Click Prioritize to see who should receive first.', 'When the giving is done, click Mark as finished. For the next season, click Copy for a new season.'],
    fair: 'Turn on “Show on the landing page” so every farmer can see the item, amount, day and place. Names stay private.'
  },
  aid_stock: {
    steps: ['Add each delivery when it reaches the office, with its supplier, batch and expiry if you have them.', 'Check “Is the stock enough?” before you announce a release day.', 'Do not subtract by hand. Each saved release lowers the stock.', 'Click See in and out on an item to see its deliveries and who received it. A wrong delivery can be deleted there.'],
    fair: 'Every delivery and release is listed below with the staff who recorded it. Print the inventory and compare it with the actual count.'
  },
  aid_priority: {
    steps: ['Choose the program and click Prioritize. The list uses the stock on hand and gives each barangay a fair share.', 'Read “Give first”. Each line shows the amount and the reason.', 'Settle the names under “Check first”, such as a very large farm area.', 'Click Change only when the rules are not enough. Your name and reason are saved.', 'Approve the list at the bottom of the page, or return it with a note. Then save each release in Give.'],
    fair: 'Every farmer gets points from the same rules. Name, sex, age and barangay do not add points. Open “How is the order decided?” to show anyone the rules.'
  },
  subsidies: {
    steps: ['Answer the waiting requests first, if there are any.', 'Choose what you are giving.', 'Scan the farmer card or find the name, then click Give. Read the warning if one appears.', 'Have the farmer sign the receipt, then type its number and save. Click Next to open the following farmer.'],
    fair: 'A farmer who already received from the program is blocked. The same input in the same season needs approval from the Central Admin. If one person has two records, what either record received counts for both.'
  },
  aid_history: {
    steps: ['Look at the possible duplicates first and compare them with the signed receipts.', 'Filter by date, barangay or type, then print the report.', 'Click a farmer to see everything that farmer has received.', 'Delete a wrong record and write why. The stock is corrected and the farmer can receive again.', 'Use Add past release only for assistance given before this system was used.'],
    fair: 'Each record shows the date, receipt number and staff who recorded it. Records without a receipt number are counted so they can be completed.'
  }
};

/** The same pages once each item is counted on its own. */
const COUNTED: Record<Page, { steps: string[]; fair: string }> = {
  aid_programs: { steps: ['Click Add program. Add each item with the rate the MAO approved. It starts as a draft.', 'Click the program. The green box says what to do next: choose the farmers and amounts, send for review, approve, then start giving.', 'While it is a plan, no stock is taken and nothing is given.', 'Open Waiting list and reservations to see who is next, or to reserve the stock by name.', 'If the stock runs out, the farmers stay on the list for the next delivery.'], fair: 'Each farmer has one approved amount for each item. When it is fully received, nobody can give it again in the same program and cycle, even the Central Admin.' },
  aid_stock: { steps: ['Add each delivery when it reaches the office, with its batch and expiry.', 'Check the FPA details of every pesticide. It cannot be given until it is verified.', 'Do not subtract by hand. Each saved release lowers the stock.', 'Use Correct on a batch for a wrong count, damage, quarantine or recall, and write why.'], fair: 'Available means what is in the office, minus what cannot be given, minus what is reserved by name.' },
  aid_priority: { steps: ['Choose the item.', 'If there is stock, choose the last day to claim and click Approve and reserve.', 'Use Change only when the MAO approved a different order, and write why.', 'Cancel a reservation if the farmer cannot come. The farmer stays on the list.'], fair: 'Farmers with nothing yet always come before farmers who already received a part. Open “How is the order decided?” to show anyone the rules.' },
  subsidies: { steps: ['Choose the program.', 'Scan the farmer card or type the name.', 'Click Give beside the item. If the button is off, the reason is written there.', 'Have the farmer sign the receipt, then type its number.', 'Check the amount on the next screen, then save. Give a part now and the rest later if needed.'], fair: 'Seed, fertilizer and pesticide are counted separately. An item already fully received is blocked, but the farmer can still receive the other items still owed.' },
  aid_history: { steps: ['Look at the possible duplicates first and compare them with the signed receipts.', 'Filter by date, barangay or type, then print or export the report.', 'Click a farmer to see everything that farmer has received.', 'Reverse a wrong release and write why. The record stays, marked as reversed.', 'Open Blocked claims and changes to see refused claims, reservations and stock corrections.'], fair: 'Each record shows the date, receipt number and staff who recorded it. The log cannot be edited or deleted.' }
};

/** Short instructions for one assistance page. Closed until someone needs it. */
export function AidGuide({ page, isAdmin, managed }: { page: Page; isAdmin: boolean; managed?: boolean }) {
  const guide = (managed ? COUNTED : GUIDES)[page];
  const steps = isAdmin ? guide.steps : page === 'aid_stock' ? ['Check that the item is still in stock before you visit farmers.', 'If it is running low, tell the MAO. Only the Central Admin adds deliveries.'] : guide.steps;
  return <details className="!mt-3 text-sm open:rounded-lg open:border open:border-gov-line open:bg-white">
    <summary className="w-fit cursor-pointer py-2 font-semibold text-gov-green [details[open]>&]:px-4">How to use this page</summary>
    <div className="grid gap-6 border-t border-gov-line p-4 sm:p-5 lg:grid-cols-[3fr_2fr]">
      <ul className="list-disc space-y-2 pl-5 leading-relaxed">{steps.map((step) => <li key={step}>{step}</li>)}</ul>
      <div><p className="font-semibold">How it stays fair and open</p><p className="mt-1 leading-relaxed">{guide.fair}</p></div>
    </div>
  </details>;
}
