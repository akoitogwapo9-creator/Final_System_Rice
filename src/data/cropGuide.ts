import type { Language } from '../types';

/*
 * General advice for farmers and staff. Sources:
 * - Fertilizer: PhilRice Rice Technology Bulletin, rice straw-based nutrient management (full rate, bags/ha).
 * - Varieties: PhilRice "Choose wisely!", "Recommended varieties, technologies for the rainy season", PhilRice Negros 2020 highlights.
 * - Pests: PhilRice/IRRI field guide on harmful and useful organisms. Diseases: PhilRice "Major diseases of the rice plant".
 * - Climate: PAGASA Type II for Silago, with the most rain from November to February.
 */

/** English first, then Cebuano. */
export type Text = readonly [string, string];
export const say = (language: Language, text: Text) => text[language === 'CEB' ? 1 : 0];

export type Weather = 'dry' | 'wet';
export type Field = 'irrigated' | 'rainfed' | 'flood';
export type Stage = 'plan' | 'young' | 'tillering' | 'panicle' | 'heading' | 'ripening';

export const WEATHERS: [Weather, Text][] = [['dry', ['Sunny months', 'Ting-init']], ['wet', ['Rainy months', 'Ting-uwan']]];
export const FIELDS: [Field, Text][] = [['irrigated', ['Has irrigation', 'Naay irigasyon']], ['rainfed', ['Depends on rain', 'Nagsalig sa ulan']], ['flood', ['Often floods', 'Dali bahaan']]];
export const STAGES: [Stage, Text][] = [['plan', ['Not planted yet', 'Wala pa makatanom']], ['young', ['Newly planted, up to 3 weeks', 'Bag-ong tanom, hangtod 3 ka semana']],
  ['tillering', ['Growing leaves and tillers', 'Nanaha ug nanalingsing']], ['panicle', ['Starting to form panicles', 'Nagsugod na og buswak']],
  ['heading', ['Panicles are out, flowering', 'Migawas na ang uhay, namulak']], ['ripening', ['Grain is ripening', 'Nagkahinog na']]];

/** Silago has rain all year, with the most from November to February. */
export function weatherNow(now = new Date()): Weather {
  const month = new Date(now.getTime() + 8 * 3600000).getUTCMonth() + 1;
  return month >= 11 || month <= 2 ? 'wet' : 'dry';
}

export const fieldType = (ecosystem = ''): Field => /rainfed|upland/i.test(ecosystem) ? 'rainfed' : 'irrigated';

export function cropStage(growth: { stage: string; dap: number; vegetativeNet: number; reproductiveDas: number; maturityDays: number }): Stage {
  if (growth.stage === 'N/A' || growth.stage === 'Scheduled' || growth.dap > growth.maturityDays + 30) return 'plan';
  if (growth.dap <= 21) return 'young';
  if (growth.dap < growth.vegetativeNet - 7) return 'tillering';
  if (growth.dap <= growth.vegetativeNet + 14) return 'panicle';
  return growth.dap <= growth.reproductiveDas ? 'heading' : 'ripening';
}

export interface SeedAdvice { name: string; why: Text; caution?: Text }

const wind: Text = ['Short with a strong stem, so it stands up to wind and rain', 'Mubo ug lig-on og punoan, busa dili dali matumba sa hangin ug ulan'];
const thirsty: Text = ['Copes better when water is short', 'Mas makaagwanta kon kulang ang tubig'];
const rainBred: Text = ['Recommended for fields that depend on rain', 'Girekomenda sa uma nga nagsalig sa ulan'];
const tungroRisk: Text = ['Weak against tungro. Avoid it where tungro has appeared.', 'Huyang sa tungro. Likayi kon naay tungro kaniadto sa lugar.'];
const RC222: SeedAdvice = { name: 'NSIC Rc 222', why: wind };

const SEEDS: Record<Field, Record<Weather, SeedAdvice[]>> = {
  irrigated: {
    wet: [RC222, { name: 'NSIC Rc 216', why: ['An irrigated variety that farmers often plant in the rainy season', 'Para sa may irigasyon ug kasagaran itanom sa ting-uwan'], caution: tungroRisk },
      { name: 'PSB Rc 14', why: wind }],
    dry: [{ name: 'NSIC Rc 222', why: ['A common choice for sunny months, and it copes better when water is short', 'Kasagarang pilion sa ting-init, ug makaagwanta kon kulang ang tubig'] },
      { name: 'NSIC Rc 358', why: ['Gave the highest sunny-season harvest in PhilRice Negros records for 2020', 'Pinakataas og ani sa ting-init sa rekord sa PhilRice Negros niadtong 2020'] },
      { name: 'Hybrid', why: ['Hybrids can yield more with strong sun, enough water and enough fertilizer', 'Mas daghan og ani ang hybrid kon init, igo ang tubig ug igo ang abono'], caution: ['Buy new seed every planting. Do not replant the harvest.', 'Palit og bag-ong binhi matag tanom. Ayaw itanom pag-usab ang ani.'] }]
  },
  rainfed: {
    wet: [{ name: 'PSB Rc 68', why: ['Handles both flooding and dry spells', 'Makaagwanta sa baha ug sa hulaw'] }, { name: 'NSIC Rc 280', why: rainBred }, RC222],
    dry: [{ name: 'PSB Rc 10', why: ['Ready in less than 110 days and copes with little water', 'Maani sulod sa 110 ka adlaw ug makaagwanta sa gamay nga tubig'] },
      { name: 'NSIC Rc 192', why: thirsty }, { name: 'NSIC Rc 222', why: thirsty }]
  },
  flood: {
    wet: [{ name: 'NSIC Rc 194', why: ['Survives 10 to 14 days under water', 'Mabuhi bisan 10 ngadto sa 14 ka adlaw nga nalubog'], caution: ['Its yield is low, so use it only where floods last long.', 'Gamay ang ani niini, busa gamita lang kon dugay ang baha.'] },
      { name: 'PSB Rc 18', why: ['Survives 5 to 7 days under water', 'Mabuhi bisan 5 ngadto sa 7 ka adlaw nga nalubog'] }, { name: 'PSB Rc 68', why: ['Handles both flooding and dry spells', 'Makaagwanta sa baha ug sa hulaw'] }],
    dry: [{ name: 'PSB Rc 18', why: ['Survives 5 to 7 days under water if a sudden flood comes', 'Mabuhi og 5 ngadto sa 7 ka adlaw nga nalubog kon kalit mobaha'] }, { name: 'PSB Rc 68', why: ['Handles both flooding and dry spells', 'Makaagwanta sa baha ug sa hulaw'] }]
  }
};
export const seedAdvice = (weather: Weather, field: Field) => SEEDS[field][weather];

const varietyNumber = (name: string) => name.match(/(?:rc\s*|^\D*)(\d{1,3})(?!\d)/i)?.[1];
/** Matches "222", "RC222" and "NSIC Rc 222". "Hybrid" matches any item labelled hybrid. */
export function inStock(name: string, items: string[]) {
  if (name === 'Hybrid') return items.some((item) => /hybrid|\bh\b|\d+h\b/i.test(item));
  const number = varietyNumber(name);
  if (!number) return !!name.trim() && items.some((item) => item.toLowerCase().includes(name.trim().toLowerCase()));
  return items.some((item) => varietyNumber(item) === number && !/\d-\d/.test(item));
}

export interface FertilizerStep { id: 'basal' | 'tillering' | 'panicle' | 'heading'; when: Text; what: string; kg: number; bags: number }

const FERTILIZER: { id: FertilizerStep['id']; when: Text; what: string; bags: Record<Weather, number> }[] = [
  { id: 'basal', when: ['One day before transplanting', 'Usa ka adlaw sa dili pa ang pagbalhin og tanom'], what: '14-14-14 (Complete)', bags: { dry: 6, wet: 4 } },
  { id: 'tillering', when: ['About 30 days after transplanting', 'Mga 30 ka adlaw human sa pagbalhin'], what: '46-0-0 (Urea)', bags: { dry: 1, wet: 1 } },
  { id: 'panicle', when: ['When panicles start to form', 'Sa pagsugod og buswak'], what: '46-0-0 (Urea)', bags: { dry: 1.5, wet: 1 } },
  { id: 'heading', when: ['When panicles come out', 'Sa paggawas sa uhay'], what: '46-0-0 (Urea)', bags: { dry: 1, wet: 0 } }
];

/** A starting guide for irrigated inbred rice. A soil test or the leaf color chart takes priority. */
export function fertilizerPlan(weather: Weather, areaHa: number): FertilizerStep[] {
  const area = Number.isFinite(areaHa) && areaHa > 0 ? areaHa : 0;
  return FERTILIZER.filter((step) => step.bags[weather] > 0).map((step) => {
    const kg = Math.round(step.bags[weather] * area * 50);
    return { id: step.id, when: step.when, what: step.what, kg, bags: Math.round(kg / 5) / 10 };
  });
}
export const currentStep = (stage: Stage) => stage === 'plan' ? 'basal' : stage;

export function fertilizerNote(weather: Weather, stage: Stage, heavyRain = false): Text {
  if (stage === 'ripening') return ['Stop fertilizer now. The grain can no longer use it.', 'Hunong na sa pag-abono. Dili na kini magamit sa lugas.'];
  if (heavyRain) return ['Heavy rain is forecast this week. Wait, or the rain will wash the fertilizer away.', 'Gilauman ang kusog nga ulan karong semanaha. Paabota una, kay maanod lang ang abono.'];
  return weather === 'wet' ?
    ['Use less in rainy months. Too much makes plants fall over and invites pests.', 'Kunhori sa ting-uwan. Ang sobra makapatumba sa tanom ug makadani og peste.'] :
    ['Plants use more fertilizer in sunny months. Keep water in the field when applying it.', 'Mas daghan ang magamit nga abono sa ting-init. Siguroha nga naay tubig sa basakan inig abono.'];
}

export const SYMPTOMS = {
  missing: ['Young plants are cut or missing', 'Giputol o nawala ang batan-ong tanom'],
  eggs: ['Pink egg clusters on stems or dikes', 'Naay rosas nga itlog sa punoan o pilapil'],
  center: ['The middle shoot is dry and pulls out easily', 'Uga ang tunga nga udlot ug daling maibot'],
  whitehead: ['Panicles are white and empty', 'Puti ug walay unod ang uhay'],
  orange: ['Yellow to orange leaves on short plants', 'Dalag ngadto sa orange ang dahon ug mubo ang tanom'],
  burn: ['Patches of the field look burnt', 'Naay bahin sa uma nga murag nasunog'],
  hoppers: ['Small brown insects at the base, just above the water', 'Gagmayng brown nga insekto sa punoan, ibabaw sa tubig'],
  black: ['Black bugs at the base of the plant', 'Itom nga insekto sa punoan sa tanom'],
  folded: ['Leaves are rolled, with a worm inside', 'Naligid ang dahon ug naay ulod sa sulod'],
  cases: ['Cut pieces of leaf float on the water', 'Naglutaw sa tubig ang pinutol nga dahon'],
  spots: ['Long spots, gray in the middle with brown edges', 'Taas-taas nga lama, abohon ang tunga ug brown ang kilid'],
  neck: ['The base of the panicle turns dark and breaks', 'Mangitom ang liog sa uhay ug mabali'],
  sheath: ['Gray-green oval spots on the stem near the water', 'Abohon-berde nga lama sa punoan duol sa tubig'],
  edges: ['Yellow to white stripes along the leaf edges', 'Dalag ngadto sa puti nga linya sa kilid sa dahon'],
  grains: ['Shriveled or stained grains, with smelly insects', 'Kupos o naay mansa ang lugas, ug naay bahong insekto'],
  slant: ['Stems cut at a slant, with footprints or burrows', 'Giputol nga pahilig ang punoan, ug naay tunob o lungag'],
  eaten: ['Leaves eaten overnight, with caterpillars on the soil', 'Nakaon ang dahon sa gabii, ug naay ulod sa yuta'],
  pale: ['The whole field is evenly pale or yellow', 'Parehas nga luspad o dalag ang tibuok uma']
} as const satisfies Record<string, Text>;
export type Symptom = keyof typeof SYMPTOMS;

export interface Pest { id: string; name: Text; signs: Partial<Record<Symptom, number>>; stages: Stage[]; now: Text; prevent: Text }

/** A sign worth 3 points is typical of the pest. Weaker signs are shared with others. */
export const PESTS: Pest[] = [
  { id: 'snail', name: ['Golden kuhol', 'Kuhol'], signs: { eggs: 3, missing: 2 }, stages: ['young'],
    now: ['Pick snails and crush the pink eggs in the morning and afternoon. Keep the water 2 to 3 cm deep.', 'Puniton ang kuhol ug dugmoka ang rosas nga itlog buntag ug hapon. Ipabilin ang tubig sa 2 ngadto sa 3 cm.'],
    prevent: ['Put a screen where water enters. Let ducks into the field before planting and after harvest.', 'Butangi og pukot ang agianan sa tubig. Pasudla ang itik sa dili pa ang tanom ug human sa ani.'] },
  { id: 'stem-borer', name: ['Stem borer', 'Ulod sa punoan (stem borer)'], signs: { center: 3, whitehead: 3 }, stages: ['young', 'tillering', 'panicle', 'heading'],
    now: ['Pull a damaged shoot and split the stem. A worm inside confirms it. Remove egg masses from the leaves.', 'Ibta ang nadaot nga udlot ug pikasa ang punoan. Kon naay ulod sa sulod, kini na. Kuhaa ang mga itlog sa dahon.'],
    prevent: ['Avoid too much nitrogen. Cut the rice close to the ground at harvest and plow the stubble under.', 'Likayi ang sobra nga urea. Galaba duol sa yuta inig ani ug darohon ang tuod.'] },
  { id: 'planthopper', name: ['Brown planthopper', 'Brown planthopper (hanip)'], signs: { hoppers: 3, burn: 2 }, stages: ['tillering', 'panicle', 'heading'],
    now: ['Part the plants and check the base. Drain the field for 3 to 4 days. Do not spray early, it kills the insects that eat planthoppers.', 'Gansangi ang tanom ug tan-awa ang punoan. Hubsi ang basakan og 3 ngadto sa 4 ka adlaw. Ayaw og spray dayon, kay mamatay ang mga insekto nga mokaon sa hanip.'],
    prevent: ['Split urea into three applications and do not plant too close.', 'Bahina ang urea sa tulo ka higayon ug ayaw paghuota ang tanom.'] },
  { id: 'black-bug', name: ['Rice black bug', 'Itom nga atangya (black bug)'], signs: { black: 3, burn: 1, center: 1, whitehead: 1 }, stages: ['tillering', 'panicle', 'heading'],
    now: ['Flood the base for 24 hours to kill the eggs. Let ducks into the field where possible.', 'Lunopi ang punoan og 24 oras aron mamatay ang itlog. Pasudla ang itik kon mahimo.'],
    prevent: ['Clear weeds and plow right after harvest.', 'Limpyohi ang sagbot ug daroha dayon human sa ani.'] },
  { id: 'leaffolder', name: ['Leaffolder', 'Ulod nga moligid sa dahon (leaffolder)'], signs: { folded: 3, burn: 1 }, stages: ['tillering', 'panicle', 'heading'],
    now: ['Most plants recover without spraying. Keep checking, and hold the next urea if damage grows.', 'Kasagaran maulian ang tanom bisan walay spray. Padayon og bantay, ug langana ang sunod nga urea kon mosamot.'],
    prevent: ['Split the urea and remove weeds and shade around the field.', 'Bahina ang urea ug kuhaa ang sagbot ug landong sa palibot.'] },
  { id: 'caseworm', name: ['Caseworm', 'Ulod nga naay putos (caseworm)'], signs: { cases: 3 }, stages: ['young', 'tillering'],
    now: ['Drain the field for several days. The worms cannot live without standing water.', 'Hubsi ang basakan og pipila ka adlaw. Dili mabuhi ang ulod kon walay tubig.'],
    prevent: ['Transplant older seedlings and do not plant too close.', 'Ibalhin ang mas gulang nga semilya ug ayaw paghuota.'] },
  { id: 'armyworm', name: ['Armyworm', 'Harabas (armyworm)'], signs: { eaten: 3, missing: 1 }, stages: ['young', 'tillering', 'panicle', 'heading', 'ripening'],
    now: ['Check at night, when they feed. Collect the caterpillars and tell neighbors and the LFT at once, because they move in groups.', 'Susiha sa gabii, kay mao na ang ilang pagkaon. Puniton ang ulod ug pahibaloa dayon ang silingan ug LFT, kay magpundok kini.'],
    prevent: ['Clear weeds on the dikes. Be alert when rain follows a long dry spell.', 'Limpyohi ang sagbot sa pilapil. Pagbantay kon moulan human sa taas nga hulaw.'] },
  { id: 'rice-bug', name: ['Rice bug', 'Tayangaw (rice bug)'], signs: { grains: 3 }, stages: ['heading', 'ripening'],
    now: ['Catch them with a net early in the morning, or draw them with a smelly bait and remove them.', 'Dakpa gamit ang pukot sayo sa buntag, o dania gamit ang bahong paon ug kuhaa.'],
    prevent: ['Clear grass around the field and plant at the same time as your neighbors.', 'Limpyohi ang sagbot sa palibot ug dungan og tanom sa silingan.'] },
  { id: 'rat', name: ['Rats', 'Ilaga'], signs: { slant: 3, missing: 1 }, stages: ['young', 'tillering', 'panicle', 'heading', 'ripening'],
    now: ['Look for burrows along the dikes. Dig or flood them and set cage traps together with your neighbors.', 'Pangitaa ang lungag sa pilapil. Kalota o lunopi kini, ug pagbutang og bitik uban sa silingan.'],
    prevent: ['Keep dikes narrow and clean, and plant at the same time as your neighbors.', 'Ipabiling gamay ug limpyo ang pilapil, ug dungan og tanom sa silingan.'] },
  { id: 'tungro', name: ['Tungro', 'Tungro'], signs: { orange: 3 }, stages: ['young', 'tillering'],
    now: ['There is no cure. Pull and bury sick plants early, and call the LFT to confirm it.', 'Walay tambal niini. Ibta ug ilubong dayon ang masakiton nga tanom, ug tawga ang LFT aron makumpirma.'],
    prevent: ['Use a resistant variety, plant with your neighbors, and rest the field for a month.', 'Gamit og lig-on nga klase, dungan og tanom sa silingan, ug pahulaya ang uma og usa ka bulan.'] },
  { id: 'blast', name: ['Rice blast', 'Mata-mata (rice blast)'], signs: { spots: 3, neck: 3 }, stages: ['young', 'tillering', 'panicle', 'heading'],
    now: ['Stop adding urea and keep water in the field. Ask the LFT whether a fungicide is needed.', 'Hunong una sa urea ug ipabilin ang tubig sa basakan. Pangutan-a ang LFT kon kinahanglan ba og fungicide.'],
    prevent: ['Use a resistant variety, do not plant too close, and remove infected straw.', 'Gamit og lig-on nga klase, ayaw paghuota ang tanom, ug kuhaa ang dagami nga naay sakit.'] },
  { id: 'sheath-blight', name: ['Sheath blight', 'Labhag sa pal-ak (sheath blight)'], signs: { sheath: 3 }, stages: ['tillering', 'panicle', 'heading'],
    now: ['Drain the field for a few days and hold the urea. Ask the LFT whether a fungicide is needed.', 'Hubsi ang basakan og pipila ka adlaw ug langana ang urea. Pangutan-a ang LFT kon kinahanglan ba og fungicide.'],
    prevent: ['Plant farther apart, use less nitrogen, and plow the stubble under deeply.', 'Lat-angi ang tanom, kunhori ang urea, ug lawmi pagdaro ang tuod.'] },
  { id: 'bacterial-blight', name: ['Bacterial blight', 'Nauga nga dahon (bacterial blight)'], signs: { edges: 3 }, stages: ['tillering', 'panicle', 'heading'],
    now: ['Keep the water at 2 to 3 cm, hold the urea, and avoid walking through wet plants.', 'Ipabilin ang tubig sa 2 ngadto sa 3 cm, langana ang urea, ug likayi ang pag-agi sa basa nga tanom.'],
    prevent: ['Use clean seed and a resistant variety. Let the field dry after harvest.', 'Gamit og limpyo nga binhi ug lig-on nga klase. Paugahi ang uma human sa ani.'] },
  { id: 'nutrient', name: ['Lack of nutrients', 'Kulang sa sustansya'], signs: { pale: 3 }, stages: ['young', 'tillering', 'panicle'],
    now: ['This is often not a pest. Ask the LFT to check with the leaf color chart before adding urea.', 'Kasagaran dili kini peste. Paluasa sa LFT gamit ang leaf color chart sa dili pa modugang og urea.'],
    prevent: ['Have the soil tested, and return the rice straw to the field.', 'Ipasusi ang yuta, ug ibalik ang dagami sa basakan.'] }
];

export interface PestMatch { pest: Pest; level: 'Likely' | 'Possible'; signs: Symptom[] }

/** Ranks pests by the signs seen. A pest is likely only when a typical sign was seen at a stage it attacks. */
export function matchPests(symptoms: Symptom[], stage?: Stage): PestMatch[] {
  return PESTS.flatMap((pest) => {
    const signs = symptoms.filter((symptom) => pest.signs[symptom]);
    if (!signs.length) return [];
    const fits = !stage || stage === 'plan' || pest.stages.includes(stage);
    const typical = signs.some((symptom) => pest.signs[symptom] === 3);
    const score = signs.reduce((sum, symptom) => sum + pest.signs[symptom]!, 0) - (fits ? 0 : 1.5);
    return [{ pest, signs, score, level: typical && fits ? 'Likely' as const : 'Possible' as const }];
  }).sort((a, b) => Number(b.level === 'Likely') - Number(a.level === 'Likely') || b.score - a.score)
    .slice(0, 3).map(({ score: _score, ...match }) => match);
}
