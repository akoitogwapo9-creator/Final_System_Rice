import type { Day } from './outlook.ts';

export type RiskLevel = 'High' | 'Watch' | 'Low';
export const HEAVY_RAIN = 20, STRONG_WIND = 35, MATURE_DAYS = 5;
const long = (date: string) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** The same advice in Cebuano. Every branch below has one here. */
const bisaya = {
  none: 'Walay makuha nga panahon.', calm: (until: string, ripe: boolean) => `Walay kusog nga ulan o hangin nga gitagna hangtod ${until}. ${ripe ? 'Susiha ang lugas ug anihon kung 80 hangtod 85 sa 100 ka lugas ang dalag na.' : 'Ipadayon ang giplano nga adlaw sa pag-ani.'}`,
  sign: (rain: boolean, when: string) => `Gitagna ang ${rain ? 'kusog nga ulan' : 'kusog nga hangin'} sa ${when}.`,
  ripe: (before: string) => `Susiha ang lugas karong adlawa. Kung 80 hangtod 85 sa 100 ka lugas ang dalag na, anihon ${before ? `sa dili pa ang ${before}` : 'sa sunod nga adlaw nga walay ulan'} ug andama ang may atop nga bularan. Kung daghan pa ang lunhaw, ayaw una aniha. Hubsa lang ang tubig sa basakan.`,
  green: (left: number) => `Dili pa hinog ang humay, mga ${left} pa ka adlaw, busa ayaw aniha tungod lang sa ulan. Ablihi ang agianan sa tubig ug tan-awa kung adunay natumba nga humay.`
};

/**
 * Harvest advice from the forecast and the estimated harvest date. It never tells anyone to cut rice that is not ripe:
 * an early harvest is mentioned only inside the last days, and only after the grain itself is checked.
 */
export function harvestAdvice(daysLeft: number, days: Day[], language: 'EN' | 'CEB' = 'EN'): { level: RiskLevel; bad: string[]; text: string } {
  const storm = days.filter((day) => day.rain >= HEAVY_RAIN || day.wind >= STRONG_WIND), bad = storm.map((day) => day.date);
  const ceb = language === 'CEB', ripe = daysLeft <= MATURE_DAYS;
  if (!days.length) return { level: 'Low', bad, text: ceb ? bisaya.none : 'No forecast is available.' };
  if (!bad.length) return { level: 'Low', bad, text: ceb ? bisaya.calm(long(days[days.length - 1].date), ripe) : `No heavy rain or strong wind is forecast until ${long(days[days.length - 1].date)}. ${ripe ? 'Check the grain and harvest when 80 to 85 out of 100 grains are golden.' : 'Keep the planned harvest day.'}` };
  const when = bad.map(long).join(', '), rain = storm.some((day) => day.rain >= HEAVY_RAIN);
  if (ceb) return { level: ripe ? 'High' : 'Watch', bad, text: `${bisaya.sign(rain, when)} ${ripe ? bisaya.ripe(bad[0] > days[0].date ? long(bad[0]) : '') : bisaya.green(daysLeft)}` };
  const sign = `${rain ? 'Heavy rain' : 'Strong wind'} is forecast on ${when}.`;
  if (ripe) return { level: 'High', bad, text: `${sign} Check the grain today. If 80 to 85 out of 100 grains are golden, harvest ${bad[0] > days[0].date ? `before ${long(bad[0])}` : 'on the next dry day'} and prepare a covered place to dry it. If many grains are still green, do not harvest yet. Drain the field instead.` };
  return { level: 'Watch', bad, text: `${sign} The rice is not ripe yet, about ${daysLeft} days left, so do not harvest because of the rain. Open the drainage and check for rice that has fallen over.` };
}
/** The strongest wind of the week and the days with thunder. Facts of the forecast only, no advice to harvest. */
export function skyNote(days: Day[]) {
  const top = [...days].sort((a, b) => b.wind - a.wind)[0], thunder = days.filter((day) => day.thunder).map((day) => long(day.date));
  return [top?.from ? `Strongest wind: ${Math.round(top.wind)} km/h from the ${top.from.toLowerCase()} on ${long(top.date)}.` : '', thunder.length ? `Thunderstorm possible on ${thunder.join(', ')}. Stay off open fields.` : ''].filter(Boolean).join(' ');
}
/** Open-Meteo answers for an area several kilometres wide, so farms close together share one request. */
export const weatherCell = (lat: number, lng: number) => `${lat.toFixed(1)},${lng.toFixed(1)}`;

/** Expected harvests by month, for planning drying and hauling. */
export function harvestMonths(rows: { date: string; barangay: string; area: number }[]) {
  const months = new Map<string, { month: string; farms: number; area: number; places: Set<string> }>();
  for (const row of rows) if (/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
    const key = row.date.slice(0, 7), month = months.get(key) || { month: key, farms: 0, area: 0, places: new Set<string>() };
    month.farms++; month.area += row.area; month.places.add(row.barangay); months.set(key, month);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map((month) => ({ ...month, area: Math.round(month.area * 100) / 100, places: [...month.places].sort() }));
}
