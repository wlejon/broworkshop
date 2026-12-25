// lib/place/kinds.js: what the things of a place are, by OpenStreetMap's tags.

const of = (key, values) => { const set = new Set(values.split(' ')); return (p) => set.has(p[key]); };
const any = (...tests) => (p) => tests.some((t) => t(p));

/** Kinds of things: `one` and `many` as they are said, `word` as they are asked for, `is` by their tags. */
export const KINDS = {
    food: { one: 'a grocer', many: 'grocers', word: /\b(grocer(y|ies|s)?|supermarkets?|food shops?|shops?)\b/, is: of('shop', 'supermarket convenience grocery greengrocer general department_store') },
    bakery: { one: 'a bakery', many: 'bakeries', word: /\bbaker(y|ies)\b/, is: of('shop', 'bakery pastry') },
    kindergarten: { one: 'a kindergarten', many: 'kindergartens', word: /\b(kindergartens?|nurser(y|ies)|childcare)\b/, is: of('amenity', 'kindergarten childcare') },
    school: { one: 'a school', many: 'schools', word: /\bschools?\b/, is: of('amenity', 'school college') },
    doctor: { one: 'a doctor', many: 'doctors', word: /\b(doctors?|clinics?|hospitals?)\b/, is: any(of('amenity', 'doctors clinic hospital'), of('healthcare', 'doctor clinic hospital')) },
    pharmacy: { one: 'a pharmacy', many: 'pharmacies', word: /\b(pharmac(y|ies)|chemists?)\b/, is: of('amenity', 'pharmacy') },
    playground: { one: 'a playground', many: 'playgrounds', word: /\bplaygrounds?\b/, is: of('leisure', 'playground') },
    park: { one: 'a park', many: 'parks', word: /\b(parks?|gardens?|greens?)\b/, is: of('leisure', 'park garden nature_reserve common') },
    stop: { one: 'a bus stop or station', many: 'stops', word: /\b((bus |tram )?stops?|stations?|buses|public transport)\b/, is: any(of('highway', 'bus_stop'), of('railway', 'station halt tram_stop'), of('public_transport', 'platform station')) },
    cafe: { one: 'a café or restaurant', many: 'cafés and restaurants', word: /\bcaf[eé]s?(?!\w)|\b(restaurants?|pubs?)\b/, is: of('amenity', 'cafe restaurant pub bar biergarten ice_cream fast_food') },
    library: { one: 'a library or hall', many: 'libraries and halls', word: /\b(librar(y|ies)|community cent(re|er)s?|theat(re|er)s?|cinemas?)\b/, is: of('amenity', 'library community_centre theatre cinema arts_centre') },
    sport: { one: 'a sports ground', many: 'sports grounds', word: /\b(sports?( grounds?)?|pitch(es)?|swimming)\b/, is: of('leisure', 'sports_centre pitch swimming_pool stadium') },
    post: { one: 'a post office or bank', many: 'post offices and banks', word: /\b(post offices?|banks?)\b/, is: of('amenity', 'post_office bank') },
    bench: { one: 'a bench', many: 'benches', word: /\bbench(es)?\b/, is: any(of('amenity', 'bench'), (p) => p.bench === 'yes') },
    crossing: { one: 'a crossing', many: 'crossings', word: /\bcrossings?\b/, is: (p) => p.highway === 'crossing' && p.crossing !== 'no' && p.crossing !== 'unmarked' || p.highway === 'traffic_signals' },
    water: { one: 'water', many: 'waters', word: /\b(water|lakes?|ponds?|rivers?)\b/, is: any(of('natural', 'water'), of('waterway', 'riverbank dock')) },
};
/** What a home is to have near it. */
export const DAILY = ['food', 'school', 'kindergarten', 'doctor', 'pharmacy', 'park', 'stop', 'cafe'];
/** What people walk to on most days, which tells the ways that are much used. */
export const ERRANDS = ['food', 'bakery', 'school', 'kindergarten', 'doctor', 'pharmacy', 'stop'];

export const kindsOf = (p) => Object.keys(KINDS).filter((k) => KINDS[k].is(p));
/** The kind that a word asks for, or null. */
export const kindNamed = (text) => { const s = String(text).toLowerCase(); return KINDS[s] ? s : Object.keys(KINDS).find((k) => KINDS[k].word.test(s)) || null; };

const NOT_HOMES = /^(garages?|shed|hut|carport|kiosk|service|roof|church|cathedral|chapel|temple|mosque|synagogue|shrine|industrial|warehouse|retail|supermarket|hangar|commercial|manufacture|sports_hall|train_station|farm_auxiliary|barn|office|hotel|school|kindergarten|hospital|university|public|civic|government|greenhouse|ruins|construction|transportation|parking|stable|cowshed|sty|tower|bunker)$/;
/** How many homes a building has, by its tags, its ground area and its storeys. */
export function homesIn(p, area, storeys) {
    const flats = Number(p['building:flats']);
    if (flats > 0) return flats;
    const type = String(p.building || '');
    if (NOT_HOMES.test(type) || p.amenity || p.shop || p.office || area < 35) return 0;
    if (type === 'apartments' || type === 'dormitory' || type === 'residential' && area > 250) return Math.max(2, Math.round(area * storeys / 95));
    // A plain 'yes' that is large is seldom one home.
    return type === 'yes' && area > 600 ? 0 : 1;
}
