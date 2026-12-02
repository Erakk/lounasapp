/**
 * Lunch discounts (students, pensioners, children, …) gathered 2.12.2026 from each restaurant's own website,
 * the chains' price pages and lounaat.info offer lines. `npm run data` merges them into places.json:
 *   - student / pensioner: exact price (€) → price.student / price.pensioner (overrides older values)
 *   - lunch: normal price, only when the place has none yet
 *   - text: shown on the place page as "Alennukset: …"
 * Places whose existing notes already describe their discounts are not repeated here.
 * Chain rules (Ståhlberg, Linkosuo, Juvenes, Zarillo) were confirmed on several of the chain's own pages.
 */
import type { DiscountKind } from '../src/domain/schema';

export interface DiscountInfo {
  student?: number;
  pensioner?: number;
  lunch?: number;
  /** Shown as "Alennukset: …". Leave out when the place's own notes already say it. */
  text?: string;
  /** Who gets a discount (for the filters). Derived from text and prices when left out. */
  kinds?: DiscountKind[];
  src: 'oma sivu' | 'ketjun sivu' | 'lounaat.info' | 'kauppahallin sivu' | 'haku' | 'aiempi tutkimus';
}

const STAHLBERG = 'Opiskelijat −10 %, eläkeläishinta klo 13–15, lapset 1–12 v. 1 €/ikävuosi';
const LINKOSUO = 'Opiskelijat ja eläkeläiset −10 % lounaasta, lapset 1–4 v. 1 €/ikävuosi';
const KELA = 'Kela-tuettu opiskelijahinta 3,10 € opiskelijakortilla (korkeakouluopiskelijat)';
const ZARILLO = 'Opiskelijakortilla Klassikkoburgerateria 8,20 €';
const NINAN_KIDS = 'Lapset 4–7 v. 6,90 €, 8–12 v. 9,90 €, alle 3 v. maksutta';
const KAUPPAHALLI = 'Opiskelija-alennus opiskelijakorttia näyttämällä';

export const discounts: Record<string, DiscountInfo> = {
  // Ståhlberg
  'stahlberg-nasilinnankatu': { student: 12.4, pensioner: 12.4, text: 'Eläkeläiset ja opiskelijat −10 % (12,40 €), lapset 1–12 v. 1 €/ikävuosi', src: 'oma sivu' },
  'stahlberg-tulli': { text: STAHLBERG, src: 'ketjun sivu' },
  'stahlberg-tampella': { text: 'Eläkeläishinta klo 13–15', kinds: ['student', 'pensioner', 'kids'], src: 'oma sivu' },
  'stahlberg-viinikka': { student: 12.2, pensioner: 12.2, text: 'Eläkeläiset ja opiskelijat 12,20 € (−10 %), lapset 1–12 v. 1 €/ikävuosi', src: 'oma sivu' },
  'stahlberg-lielahti': { text: 'Opiskelijat ja eläkeläiset −10 %, lapset 1–12 v. 1 €/ikävuosi', src: 'oma sivu' },

  // Linkosuo
  'aleksis-technopolis': { text: LINKOSUO, src: 'oma sivu' },
  'linkosuo-kalevanpaasi': { text: LINKOSUO, src: 'oma sivu' },
  'linkosuo-orvokki': { text: LINKOSUO, src: 'oma sivu' },
  'linkosuo-hertta': { text: LINKOSUO, src: 'oma sivu' },
  'linkosuo-min-asemakeskus': { text: LINKOSUO, src: 'ketjun sivu' },
  'cafe-linkosuo-ratina': { text: 'Opiskelijat −10 %', src: 'oma sivu' },

  // University and college restaurants (Kela student meal subsidy)
  'juvenes-arvo': { student: 3.1, text: KELA, src: 'oma sivu' },
  'juvenes-newton': { student: 3.1, text: KELA, src: 'oma sivu' },
  'juvenes-rata': { text: 'Opiskelijaravintola – opiskelijahinta opiskelijakortilla', src: 'oma sivu' },
  'juvenes-ratamo': { text: 'Opiskelijaravintola – opiskelijahinta opiskelijakortilla', src: 'lounaat.info' },
  'juvenes-saarni': { text: 'Eläkeläiset 11,00 € klo 12 alkaen (eläkeläiskortilla)', src: 'oma sivu' },
  'juvenes-dynamo': { text: 'Eläkeläiset 11,00 € klo 12 alkaen (eläkeläiskortilla)', src: 'oma sivu' },
  'sodexo-linna': { student: 3.1, text: 'Hinnat järjestyksessä: opiskelija (Kela) / henkilökunta / ulkopuoliset', src: 'oma sivu' },
  'sodexo-hertsi': { student: 3.1, text: KELA, src: 'oma sivu' },
  reaktori: { student: 3.1, lunch: 9.5, text: `${KELA}; henkilökunta 6,62 €, vieras 9,50 €`, src: 'oma sivu' },
  'food-co-minerva': { student: 3.1, text: `${KELA}; henkilökunta 7,35 €`, src: 'oma sivu' },
  campusravita: { text: 'Kela-tuettu opiskelijalounas opiskelijakortilla', src: 'oma sivu' },
  'pikante-pulssi': { text: 'Kelan tukema opiskelijalounas', src: 'oma sivu' },

  // Zarillo
  'zarillo-otavalankatu': { text: ZARILLO, src: 'ketjun sivu' },
  'zarillo-puutarhakatu': { text: ZARILLO, src: 'ketjun sivu' },
  'zarillo-duo': { text: ZARILLO, src: 'oma sivu' },
  'zarillo-tesoma': { text: ZARILLO, src: 'oma sivu' },

  // Ninan Keittiö
  'ravintola-maukas-go21': { text: `Opiskelijat ja eläkeläiset −10 % lounasbuffetista (voimassa 31.12.2026 asti); ${NINAN_KIDS.toLowerCase()}`, src: 'lounaat.info' },
  'ninan-keittio-lielahti': { text: NINAN_KIDS, src: 'oma sivu' },
  'ninan-keittio-kaapeli': { text: NINAN_KIDS, src: 'oma sivu' },
  'kahvila-hetki': { text: NINAN_KIDS, src: 'oma sivu' },

  // Kauppahalli stalls (the market hall's page for each stall)
  natsu: { text: KAUPPAHALLI, src: 'kauppahallin sivu' },
  'ohana-grille': { text: KAUPPAHALLI, src: 'kauppahallin sivu' },
  'ranger-kauppahalli': { text: KAUPPAHALLI, src: 'kauppahallin sivu' },
  pyorykkabaari: { text: KAUPPAHALLI, src: 'kauppahallin sivu' },
  'sushibar-umami': { text: KAUPPAHALLI, src: 'kauppahallin sivu' },

  // Single places: students / pensioners
  'papu-ja-pata-sammonkatu': { text: 'Opiskelijat ja eläkeläiset −1 €, lasten annos −50 %', src: 'oma sivu' },
  'classic-pizza-ratina': { text: 'Opiskelijat ja eläkeläiset −10 % normaalihintaisista ruoista', src: 'oma sivu' },
  'classic-pizza-lapinniemi': { text: 'Opiskelijat ja eläkeläiset −10 % kaikista ruoista', src: 'oma sivu' },
  'funky-woo': { text: 'Opiskelijat −15 %', src: 'lounaat.info' },
  'talvipuutarha-sommer': { text: 'Opiskelijakortilla −10 %', src: 'lounaat.info' },
  'yuki-house': { text: 'Opiskelijat −10 %', src: 'oma sivu' },
  evas: { student: 10, pensioner: 10, lunch: 11.5, text: 'Eläkeläiset ja opiskelijat 10,00 € (norm. 11,50 €), lapset 1–12 v. 1 €/ikävuosi', src: 'oma sivu' },
  'nekalan-hovi': { text: 'Eläkeläiset ja opiskelijat −10 %, lapsille omat hinnat', src: 'oma sivu' },
  'ravintola-uuniperuna': { student: 10.5, pensioner: 10.5, text: 'Opiskelija- ja eläkeläislounas 10,50 €', src: 'oma sivu' },
  salho: { pensioner: 12, text: 'Eläkeläiskortilla 12,00 € (norm. 13,70 €), opiskelijat −10 %, lapset 4–12 v. 1 €/ikävuosi', src: 'oma sivu' },
  'antell-hermian-farmi': { text: 'Eläkeläiset −10 % lounaan normaalihinnasta', src: 'oma sivu' },
  'pancho-villa-kaukajarvi': { text: 'Eläkeläiset −10 %', src: 'oma sivu' },
  'pancho-villa-ratina': { text: 'Opiskelijoille hanalimu veloituksetta pääruoan kanssa', src: 'oma sivu' },
  kokkipoika: { text: 'Eläkeläisetu eläkeläiskorttia näyttämällä', src: 'oma sivu' },
  'rax-koskikeskus': { text: 'Opiskelija- ja eläkeläisetuja – kysy kassalta; Tradekan jäsenille −20 %; alle 3 v. maksutta', src: 'haku' },
  suoma: { text: 'Lapset 1–10 v. 1 €/ikävuosi', kinds: ['student', 'pensioner', 'kids'], src: 'oma sivu' },

  // Children
  'faasai-hatanpaa': { text: 'Lapset 1–13 v. 1 €/ikävuosi', src: 'oma sivu' },
  'helmisimpukka-lahdenperankatu': { text: 'Alle 12-vuotiaat 1 €/ikävuosi', src: 'oma sivu' },
  'helmisimpukka-sammon-valtatie': { text: 'Alle 12-vuotiaat 1 €/ikävuosi', src: 'ketjun sivu' },
  'huili-teiskontie': { text: 'Lapset 3–12 v. 7,90 €, alle 3 v. maksutta', src: 'oma sivu' },
  'pure-bite': { text: 'Lapset saavat annokset puolikkaina', src: 'oma sivu' },
  'restaurant-madame': { text: 'Lapset 0–2 v. maksutta, 3–14 v. 1 €/ikävuosi', src: 'oma sivu' },
  'toor-shahzada': { text: 'Lapset alle 10 v. 9 €', src: 'oma sivu' },
  'nanda-devi': { text: 'Lapset alle 10 v. 9,00 €', src: 'oma sivu' },
  'pella-s': { text: 'Lapset 1–5 v. 5 €, 6–10 v. 10 €', src: 'oma sivu' },
  'caffitella-ratina': { text: 'Alle 8-vuotiaat 2 € aikuisen seurassa', src: 'oma sivu' },
  'luckiefun-s-hameenkatu': { text: 'Lapsille omat hinnat', src: 'oma sivu' },
  'itsuyaki-ratina': { text: 'Lapsille omat hinnat', src: 'oma sivu' },

  // Discounts already described in the places' own notes (central survey 21–22.11.2026): only the types here.
  'stahlberg-keskustori': { kinds: ['student', 'pensioner', 'kids'], src: 'aiempi tutkimus' },
  'kauppahallin-kotilounas': { kinds: ['student'], src: 'aiempi tutkimus' },
  'roberts-coffee-ratina': { kinds: ['student', 'pensioner'], src: 'aiempi tutkimus' },
  maira: { kinds: ['kids'], src: 'aiempi tutkimus' },
  kyra: { kinds: ['student', 'pensioner'], src: 'aiempi tutkimus' },
  'burgers-wine': { kinds: ['pensioner'], src: 'aiempi tutkimus' },
  'daiwo-sushi': { kinds: ['student', 'pensioner', 'kids'], src: 'aiempi tutkimus' },
  eflatun: { kinds: ['kids'], src: 'aiempi tutkimus' },
  'frenckell-piha': { kinds: ['student', 'kids'], src: 'aiempi tutkimus' },
  'onni-leo': { kinds: ['student'], src: 'aiempi tutkimus' },
  'huili-hatanpaa': { kinds: ['kids'], src: 'aiempi tutkimus' },
  myllarit: { kinds: ['student', 'pensioner'], src: 'aiempi tutkimus' },
  valssi: { kinds: ['kids'], src: 'aiempi tutkimus' },
  'vallaton-kahvila': { kinds: ['pensioner'], src: 'aiempi tutkimus' },
  'amurin-helmi': { kinds: ['kids'], src: 'aiempi tutkimus' },
  'faasai-kaleva': { kinds: ['student', 'pensioner', 'kids'], src: 'aiempi tutkimus' },
  'noodle-lab': { kinds: ['kids'], src: 'aiempi tutkimus' },
  'sisu-buffet-hervanta': { kinds: ['student', 'pensioner'], src: 'aiempi tutkimus' },
  'caffitella-duo': { kinds: ['kids'], src: 'aiempi tutkimus' },
  plevna: { kinds: [], src: 'aiempi tutkimus' }, // "opiskelija-/eläkeläisalennukset eivät koske lounasta"
};

/** Discount types for one entry: given explicitly, or read from its text and prices. */
export function discountKinds(d: DiscountInfo): DiscountKind[] {
  if (d.kinds) return d.kinds;
  const t = d.text ?? '';
  const out: DiscountKind[] = [];
  if (d.student !== undefined || /opiskelij|kela/i.test(t)) out.push('student');
  if (d.pensioner !== undefined || /eläkeläi/i.test(t)) out.push('pensioner');
  if (/lapse|lasten|ikävuosi|alle \d+[- ]?v|-vuotiaat/i.test(t)) out.push('kids');
  return out;
}
