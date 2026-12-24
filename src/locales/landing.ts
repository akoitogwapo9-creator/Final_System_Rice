import type { Language } from '../types';

// Keyed by the English text, so wording the office customizes is shown as written.
export const CEBUANO: Record<string, string> = {
  // Navigation
  'About Office': 'Bahin sa Opisina',
  'About Municipal Office': 'Bahin sa Opisina sa Munisipyo',
  'About the Office': 'Bahin sa Opisina',
  '15 Barangays': '15 ka Barangay',
  '15 Rice Barangays': '15 ka Barangay nga Humayan',
  '15 Barangays Directory': 'Direktoryo sa 15 ka Barangay',
  'Legal Decrees': 'Mga Balaod',
  'Legal Decrees & Ordinances': 'Mga Balaod ug Ordinansa',
  'Contact & Support': 'Kontak ug Tabang',
  'Language Selection': 'Pagpili sa Pinulongan',
  'Toggle Navigation Menu': 'Ablihi o sirad-i ang menu',
  'QUICK NAVIGATION': 'DALI NGA PAG-ADTO',

  // Sign in
  'Sign In': 'Sulod',
  'Staff sign in': 'Pagsulod sa kawani',
  'Sign In with Credentials': 'Sulod gamit ang account',
  'Sign In as Central Admin': 'Sulod isip Central Admin',
  'Sign In to System': 'Sulod sa Sistema',
  'Sign In to Staff Portal →': 'Sulod sa Portal sa Kawani →',
  'Signed In': 'Nakasulod',
  'Signed in as': 'Nakasulod isip',
  'Return to Portal': 'Balik sa Portal',
  'Return to Staff Portal': 'Balik sa Portal sa Kawani',
  'Return to Executive Dashboard': 'Balik sa Executive Dashboard',
  'Return to LFT Field Portal': 'Balik sa LFT Field Portal',
  'Go to Portal': 'Adto sa Portal',
  'Customize Landing Page': 'Usba ang Landing Page',
  'Session Active': 'Aktibo ang Sesyon',
  'PORTAL ACCESS': 'PAGSULOD SA PORTAL',
  'Restricted to authorized Municipal Agriculture Office staff and designated Local Farm Technicians (LFT).':
    'Alang lamang sa awtorisadong kawani sa Municipal Agriculture Office ug gitudlo nga Local Farm Technicians (LFT).',

  // Hero
  'OFFICIAL MUNICIPAL RICE FARM REGISTRY · SILAGO': 'OPISYAL NGA REHISTRO SA HUMAYAN SA MUNISIPYO · SILAGO',
  '100% Offline PWA Field Access Ready': 'Magamit sa uma bisan walay internet',
  'A clearer view of every rice farm in Silago.': 'Mas klaro nga pagtan-aw sa matag humayan sa Silago.',
  'The Municipal Agriculture Office registry brings farmer records, georeferenced parcels, and field services together in one place.':
    'Gitigom sa rehistro sa Municipal Agriculture Office ang rekord sa mga mag-uuma, namapa nga mga luna, ug serbisyo sa uma sa usa ka lugar.',

  // Updates and assistance
  'Updates for farmers': 'Pahibalo alang sa mga mag-uuma',
  'Assistance': 'Ayuda',
  'Meeting': 'Miting',
  'Weather': 'Panahon',
  'Heavy rain is expected': 'Gilauman ang kusog nga ulan',
  'Strong wind is expected': 'Gilauman ang kusog nga hangin',
  'No heavy rain expected this week': 'Walay kusog nga ulan nga gilauman karong semanaha',
  'Clear the drainage and wait before applying fertilizer.': 'Limpyohi ang kanal ug ayaw una pag-abono.',
  'Check the crop and delay spraying.': 'Susiha ang tanom ug ayaw una pag-spray.',
  'A good week for fieldwork. Check the daily forecast for your barangay.': 'Maayong semana sa pagtrabaho sa uma. Tan-awa ang adlaw-adlaw nga panahon sa inyong barangay.',
  'Seed, fertilizer and meeting schedules from the Municipal Agriculture Office will be posted here.':
    'Dinhi ipaskil sa Municipal Agriculture Office ang iskedyul sa binhi, abono ug miting.',
  'How to get seed and fertilizer': 'Unsaon pagkuha og binhi ug abono',
  'See the weather': 'Tan-awa ang panahon',
  'Estimate my harvest': 'Banabanaa ang akong ani',
  'Supplies are limited. The office reviews every registered farmer with the same rules, so please keep your record up to date.':
    'Limitado ang suplay. Parehas nga lagda ang gigamit sa opisina sa tanang rehistradong mag-uuma, busa siguroha nga husto ang inyong rekord.',
  'Check your registration': 'Susiha ang imong rehistro',
  'Ask your LFT if your name, farm lots and area are correct in the rice registry.': 'Pangutan-a ang inyong LFT kon husto ang imong ngalan, mga luna ug gidak-on sa uma sa rehistro.',
  'Watch for the schedule': 'Paabota ang iskedyul',
  'Dates and places are posted under Updates for farmers and by your barangay.': 'Ipaskil ang petsa ug lugar sa Pahibalo alang sa mga mag-uuma ug sa inyong barangay.',
  'Claim and sign': 'Kuhaa ug pirmahi',
  'Bring a valid ID and your RSBSA number. Sign the receipt only after you get your items.': 'Dad-a ang valid ID ug ang imong RSBSA number. Pirmahi lang ang resibo human nimo madawat ang imong ayuda.',
  'Who goes first?': 'Kinsa ang unahon?',
  'Farmers who have not received the same help, who have small farms, or who recently lost a crop are considered first. Those already served wait so others get a turn. The Municipal Agriculture Office makes the final decision.':
    'Unahon ang mga mag-uuma nga wala pa makadawat sa samang ayuda, gamay og uma, o bag-o lang nadaotan og tanom. Ang nakadawat na maghulat aron makadawat usab ang uban. Ang Municipal Agriculture Office ang mohukom sa kataposan.',

  // Distribution progress
  'How many farmers have received?': 'Pila na ka mag-uuma ang nakadawat?',
  'Each new release needs a signed receipt. A farmer cannot receive twice from the same program.': 'Ang matag bag-ong paghatag kinahanglan og pinirmahan nga resibo. Dili makadawat og kaduha ang mag-uuma sa samang programa.',
  'Program': 'Programa',
  'farmers have received': 'ka mag-uuma ang nakadawat',
  'This program is finished.': 'Human na kini nga programa.',
  'Names are not shown here to protect the farmers. If you think your record is wrong, ask your LFT or visit the Municipal Agriculture Office.': 'Dili ipakita dinhi ang mga ngalan aron mapanalipdan ang mga mag-uuma. Kon sayop ang imong rekord, pangutan-a ang LFT o duawa ang Municipal Agriculture Office.',

  // Crop advice
  'Most planted rice varieties': 'Mga barayti sa humay nga pinakadaghan og nagtanom',
  'Counted from the farm records of Silago farmers.': 'Giihap gikan sa mga rekord sa uma sa mga mag-uuma sa Silago.',
  'The most planted is not always the best for your field. Ask your LFT before you choose a seed.':
    'Ang pinakadaghan og nagtanom dili kanunay ang pinakamaayo sa imong uma. Pangutan-a una ang inyong LFT sa dili pa mopili og binhi.',
  'farmer planted this': 'ka mag-uuma ang nagtanom niini',
  'farmers planted this': 'ka mag-uuma ang nagtanom niini',
  'Received this seed from the office:': 'Nakadawat niini nga binhi gikan sa opisina:',
  'Average harvest in tons per hectare:': 'Kasagarang ani sa tonelada matag ektarya:',
  'What does your rice need now?': 'Unsay kinahanglan sa imong humay karon?',
  'In rainy months, choose rice that will not fall over and use less fertilizer.': 'Sa ting-uwan, pilia ang humay nga dili dali matumba ug kunhori ang abono.',
  'In sunny months, rice makes better use of fertilizer. Make sure there is enough water.': 'Sa ting-init, mas magamit sa humay ang abono. Siguroha nga igo ang tubig.',
  'Weather when you plant': 'Panahon inig tanom',
  'Your field': 'Imong basakan',
  'How old is the crop?': 'Unsa na ka gulang ang tanom?',
  'Farm size in hectares': 'Gidak-on sa uma sa ektarya',
  'What do you want to know?': 'Unsay gusto nimong mahibaloan?',
  'Which seed?': 'Unsang binhi?',
  'How much fertilizer?': 'Pila ka abono?',
  'What is damaging my rice?': 'Unsay nagdaot sa akong humay?',
  'Available at the office': 'Naa sa opisina',
  'This is your next step': 'Kini ang imong sunod nga buhaton',
  'bags': 'ka sako',
  'Enter the size of the farm to see the amount.': 'Isulat ang gidak-on sa uma aron makita ang gidaghanon.',
  'A general guide for irrigated inbred rice. The amount can change with your soil, so check with your LFT before buying.': 'Kinatibuk-ang giya kini para sa inbred nga humay nga may irigasyon. Mausab ang gidaghanon depende sa yuta, busa pangutan-a ang LFT sa dili pa mopalit.',
  'Fertilizer available at the office': 'Abono nga naa sa opisina',
  'Ask your LFT if you can receive it.': 'Pangutan-a ang LFT kon makadawat ka ba.',
  'Tick everything you see in the field': 'I-tsek ang tanan nimong nakita sa basakan',
  'Most likely': 'Kini ang lagmit',
  'Possible': 'Posible',
  'Do this now': 'Buhata karon',
  'Next planting': 'Sa sunod nga tanom',
  'This is a first guess from the signs you ticked. Show the plant to your LFT before you spray anything.': 'Unang tag-an pa lang kini base sa imong gi-tsek. Ipakita ang tanom sa LFT sa dili pa ka mag-spray.',
  'Buy certified seed. Ask your LFT which of these grows well in your barangay.': 'Palita ang sertipikadong binhi. Pangutan-a ang LFT kon asa niini ang maayo sa inyong barangay.',
  'Based on guides from PhilRice.': 'Base sa mga giya sa PhilRice.',

  // Crop advisor page for staff
  'Crop Advisor': 'Tambag sa Tanom',
  'Seed and fertilizer advice for the weather, and help naming a pest. Every saved check stays in the history.': 'Tambag sa binhi ug abono base sa panahon, ug tabang sa pag-ila sa peste. Magpabilin sa history ang tanang gi-save.',
  'Seed and fertilizer': 'Binhi ug abono',
  'Identify a pest': 'Ilha ang peste',
  'History': 'History',
  'Which farm?': 'Kang kinsang uma?',
  'Choosing a farm fills in its size, field and crop stage. You can also leave it blank.': 'Mapuno ang gidak-on, klase sa basakan ug gulang sa tanom kon mopili og uma. Puwede usab nga blangko.',
  'Change': 'Usba',
  'Type the farmer’s name': 'Isulat ang ngalan sa mag-uuma',
  'No farm matches this name.': 'Walay uma nga mitugma niini nga ngalan.',
  'Seed that fits': 'Binhi nga angay',
  'What harvested best in Silago': 'Pinakamaayo og ani sa Silago',
  'Fertilizer for this farm': 'Abono para niini nga uma',
  'Saving…': 'Gi-save…',
  'Save this advice': 'I-save kini nga tambag',
  'Save this check': 'I-save kini nga pagsusi',
  'Check a photo with AI': 'Ipasusi ang litrato sa AI',
  'The AI photo check is not set up yet. Use the list of signs below. The office can turn it on by adding a Gemini API key in Vercel.': 'Wala pa ma-set up ang AI nga mosusi sa litrato. Gamita una ang lista sa mga timailhan sa ubos. Ma-on kini sa opisina pinaagi sa pagbutang og Gemini API key sa Vercel.',
  'Take a close, clear photo of the damaged part. The photo is sent to Google Gemini for checking and is not kept here.': 'Kuhai og duol ug klaro nga litrato ang nadaot nga bahin. Ipadala ang litrato sa Google Gemini aron masusi ug dili kini tipigan dinhi.',
  'Checking the photo…': 'Gisusi ang litrato…',
  'Choose a photo': 'Pilia ang litrato',
  'The photo you chose': 'Ang litrato nga imong gipili',
  'The AI found no clear pest or disease. Try a closer photo or use the list of signs.': 'Walay klaro nga peste o sakit nga nakita ang AI. Sulayi ang mas duol nga litrato o gamita ang lista sa mga timailhan.',
  'Check by signs': 'Susiha pinaagi sa mga timailhan',
  'Search the history': 'Pangitaa sa history',
  'Loading history…': 'Gikuha ang history…',
  'Nothing matches this search.': 'Walay mitugma sa gipangita.',
  'Nothing saved yet. Save an advice or a pest check to start the history.': 'Wala pay na-save. I-save ang tambag o pagsusi sa peste aron magsugod ang history.',
  'Pest': 'Peste',
  'On this device only': 'Dinhi ra niini nga device',
  'Checked in the field?': 'Nasusi na sa uma?',
  'Not checked': 'Wala pa masusi',
  'Confirmed': 'Kumpirmado',
  'Ruled out': 'Dili mao',

  // Farmer board
  'Our rice fields': 'Ang atong mga basakan',
  'Farmers': 'Mga mag-uuma',
  'Farm lots': 'Mga luna',
  'Hectares': 'Ektarya',
  'Active registry · Last farm update': 'Aktibo nga rehistro · Kataposang update sa uma',
  'Registry totals unavailable': 'Dili makuha ang kinatibuk-an sa rehistro',
  'Illustration of rice paddies and hills at sunrise': 'Hulagway sa basakan ug kabungtoran sa pagsubang sa adlaw',
  'Farm weather': 'Panahon sa uma',
  '7-day outlook · Rainfall, high temperature and maximum wind':
    'Tan-aw sa 7 ka adlaw · Ulan, kinatas-ang temperatura ug kinakusgang hangin',
  'Retrieved': 'Nakuha',
  'Barangay estimate. Planning flags at 20 mm rain, 35°C or 35 km/h. Check PAGASA for official warnings.':
    'Banabana sa barangay. Adunay pahimangno sa 20 mm nga ulan, 35°C o 35 km/h. Susiha ang PAGASA alang sa opisyal nga pasidaan.',
  'Forecast unavailable.': 'Dili makuha ang taho sa panahon.',
  'Retry': 'Sulayi pag-usab',
  'Loading forecast…': 'Gikuha ang taho sa panahon…',
  'Rain · check drainage': 'Ulan · susiha ang kanal',
  'Heat · check water supply': 'Init · susiha ang tubig',
  'Wind · inspect standing crop': 'Hangin · susiha ang tanom',
  'Who can receive seed and fertilizer?': 'Kinsa ang makadawat sa binhi ug abono?',
  'Ask your LFT or the MAO about active programs in your barangay. If supplies are short, have your need, planting date and earlier assistance checked against the program rules. Registration is not a guarantee. Ask for a receipt, and have the MAO check any record that is wrong.':
    'Pangutana sa LFT o MAO bahin sa aktibong programa sa inyong barangay. Kung kulang ang suplay, ipasusi ang panginahanglan, petsa sa pagtanom ug naunang nadawat base sa lagda sa programa. Dili garantiya ang pagparehistro. Pangayo ug resibo ug ipasusi sa MAO kung sayop ang rekord.',
  'When is the harvest?': 'Kanus-a ang ani?',
  'Rice variety': 'Klase sa humay',
  'Choose your variety': 'Pilia ang klase sa humay',
  'Planting date': 'Petsa sa pagtanom',
  'Weather flags overlap your growing window. Check field conditions with your LFT before scheduling fieldwork.':
    'Adunay pahimangno sa panahon samtang nagtubo ang tanom. Susiha ang kahimtang sa uma uban sa inyong LFT sa dili pa mag-iskedyul sa trabaho.',
  'Newly Planted': 'Bag-ong Gitanom',
  'Vegetative Stage': 'Yugto sa Pagtubo',
  'Reproductive Stage': 'Yugto sa Pagpamuswak',
  'Ripening / Maturity Stage': 'Yugto sa Pagkahinog',
  'Harvest Ready / Post-Harvest': 'Andam na Anihon / Human sa Ani',
  'Estimated harvest': 'Banabana nga ani',
  'days from planting. Confirm in the field.': 'ka adlaw gikan sa pagtanom. Susiha sa uma.',
  'Select a variety and planting date for an estimate. Your entries stay on this device.':
    'Pilia ang klase sa humay ug petsa sa pagtanom aron makita ang banabana. Magpabilin niini nga device ang imong gisulat.',

  // Barangays
  'FULL MUNICIPALITY COVERAGE': 'TIBUOK MUNISIPYO',
  'All 15 Barangays of Silago': 'Ang 15 ka Barangay sa Silago',
  'Explore the barangays by coastal or inland sector.': 'Tan-awa ang mga barangay sa baybayon o sa sulod nga bahin.',
  'Filter barangays by public sector': 'Pilia ang mga barangay sumala sa sektor',
  'All (15)': 'Tanan (15)',
  'Coastal Sectors': 'Sa Baybayon',
  'Inland & Irrigated': 'Sulod ug may Irigasyon',
  'No barangays are assigned to this sector.': 'Walay barangay nga nahimutang niini nga sektor.',
  'View purok names': 'Tan-awa ang ngalan sa mga purok',
  'Coastal': 'Baybayon',
  'Upland': 'Kabukiran',
  'Unclassified': 'Wala pa maklasipika',

  // Field technicians
  'LGU SILAGO FIELD OPERATIONS': 'OPERASYON SA UMA SA LGU SILAGO',
  'Are you an assigned Local Farm Technician (LFT)?': 'Ikaw ba ang gitudlo nga Local Farm Technician (LFT)?',
  "Log in to record today's parcel registrations, check irrigation buffers, and print your barangay rice reports.":
    'Sulod aron irekord ang mga luna karong adlawa, susihon ang irigasyon, ug i-print ang taho sa humay sa inyong barangay.',

  // Mandate cards
  'MUNICIPAL MANDATE': 'MANDATO SA MUNISIPYO',
  'Rice Production & Sustainable Farm Security': 'Produksyon sa Humay ug Malungtarong Pag-uma',
  "Silago's rice industry is governed under modern agricultural initiatives, providing farm mechanization, certified inbred/hybrid palay seed distribution, and continuous field crop health audits.":
    'Gidumala ang industriya sa humay sa Silago pinaagi sa modernong programa sa agrikultura: makinarya sa uma, pag-apod-apod sa sertipikadong inbred ug hybrid nga binhi, ug padayon nga pagsusi sa tanom.',
  'ACADEMIC PARTNERSHIPS': 'KAUBAN NGA TULUNGHAAN',
  'Developed in coordination with Southern Leyte State University Agricultural Extension, this GIS geospatial registry empowers LFT technicians and barangay coordinators with real-time field mapping.':
    'Gihimo uban sa Southern Leyte State University Agricultural Extension, kini nga rehistro nga GIS makatabang sa mga LFT ug koordinetor sa barangay sa pagmapa sa uma.',
  'SURVEILLANCE ZONING': 'PAGBANTAY SA SONA',
  'Silago maintains continuous agricultural monitoring, NIA communal irrigation management, and field assistance checkpoints ensuring food security and high palay yields for all residents.':
    'Padayon ang Silago sa pagbantay sa agrikultura, pagdumala sa komunal nga irigasyon sa NIA, ug pagtabang sa uma aron adunay igong pagkaon ug taas nga ani sa humay ang tanan.',

  // Legal documents. Titles and provisions stay in their official language.
  'OFFICIAL LAW & POLICY REGISTRY': 'OPISYAL NGA REHISTRO SA BALAOD UG POLISIYA',
  'Rice Legal Decrees & Ordinances': 'Mga Balaod ug Ordinansa sa Humay',
  "Enacted municipal ordinances, executive orders, Sangguniang Bayan resolutions, and DA mandates governing Silago's rice farms, irrigation buffers, and certified seed programs.":
    'Mga ordinansa sa munisipyo, executive order, resolusyon sa Sangguniang Bayan, ug mando sa DA alang sa humayan, irigasyon, ug programa sa sertipikadong binhi sa Silago.',
  'Search ordinance or law...': 'Pangitaa ang ordinansa o balaod...',
  'All Documents': 'Tanang Dokumento',
  'Municipal Ordinances': 'Mga Ordinansa sa Munisipyo',
  'Resolutions': 'Mga Resolusyon',
  'Executive Orders': 'Mga Executive Order',
  'DA Memorandum Orders': 'Mga Memorandum Order sa DA',
  'National Laws & References': 'Mga Nasudnong Balaod ug Reperensya',
  'Read Provisions': 'Basaha ang Balaod',
  'No legal decrees match your current filter. Try selecting “All Documents” or clearing your search.':
    'Walay balaod nga mitugma. Pilia ang “Tanang Dokumento” o papasa ang gipangita.',
  'Enacted': 'Gipasa',
  'Close': 'Sirad-i',
  'Close decree dialog': 'Sirad-i ang dokumento',

  // Contact
  'OFFICE HOURS & HOTLINE': 'ORAS SA OPISINA UG HOTLINE',
  'OFFICE CONTACT': 'KONTAK SA OPISINA',

  // About, photos and videos
  'About the Silago Rice Farm Registry': 'Mahitungod sa Rehistro sa Humayan sa Silago',
  'The registry keeps one record for every rice farmer and farm lot in Silago. The Municipal Agriculture Office uses it to plan seed and fertilizer, follow the crop in each barangay, and make sure help is shared fairly.':
    'Ang rehistro adunay usa ka rekord sa matag mag-uuma sa humay ug luna sa Silago. Gigamit kini sa Municipal Agriculture Office sa pagplano sa binhi ug abono, pagsubay sa tanom sa matag barangay, ug pagsiguro nga patas ang pagpanghatag sa tabang.',
  'Photos from the field': 'Mga hulagway gikan sa uma',
  'Farm visits, trainings and releases in the barangays of Silago.': 'Mga pagbisita sa uma, pagbansay ug pagpanghatag sa mga barangay sa Silago.',
  'Rice farming videos': 'Mga video sa pagpananom og humay',
  'Guides chosen by the Municipal Agriculture Office.': 'Mga giya nga gipili sa Municipal Agriculture Office.',
  'Rice fields and communities of Silago': 'Mga humayan ug komunidad sa Silago',
  'View larger photo': 'Tan-awa ang mas dako nga hulagway',
  'Photo': 'Hulagway',
  'Photos': 'Mga hulagway',
  'Previous photo': 'Miaging hulagway',
  'Next photo': 'Sunod nga hulagway',
  'Rice farming video': 'Video sa pagpananom og humay',
  'Play video': 'Ipadagan ang video',
  'Watch on Facebook': 'Tan-awa sa Facebook',

  // Published assistance programs
  'Seed and fertilizer programs': 'Mga programa sa binhi ug abono',
  'Open now': 'Bukas na karon',
  'Coming soon': 'Umaabot na',
  'Release day': 'Adlaw sa paghatag',
  'Release started': 'Nagsugod ang paghatag',
  'Ask your LFT for the date': 'Pangutan-a ang inyong LFT sa petsa',
  'Where': 'Asa',
  'Municipal Agriculture Office': 'Municipal Agriculture Office',
  'For': 'Alang sa',
  'Farmers in all barangays': 'Mga mag-uuma sa tanang barangay',
  'How much': 'Pila',
  'What to bring': 'Unsay dad-on',
  'A valid ID and your RSBSA number': 'Balido nga ID ug ang inyong RSBSA number',
  'Supplies are limited. Ask your LFT if you are on the approved list before you travel.':
    'Limitado ang suplay. Pangutan-a una ang inyong LFT kung naa ka sa aprobadong listahan sa dili pa ka mobiyahe.',
};

export function landingText(language: Language, text: string): string {
  return language === 'CEB' && Object.hasOwn(CEBUANO, text) ? CEBUANO[text] : text;
}
