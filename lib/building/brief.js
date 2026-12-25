// brief.js: from a sentence to what a house has to have: how many live there, floors, area, the rooms with
// their sizes, what must touch and what stays apart. What was not said is assumed, and said so.

import { COMPASS } from './model.js';

/**
 * What rooms are like. `least` and `good` are m2, `width` the least clear width in metres; `light`:
 * people stay in it, so it wants a window; `wet`: it has pipes; `open`: others may be reached through it.
 */
export const USES = {
    living: { name: 'Living room', least: 16, good: 27, width: 3.2, light: true, open: true, grow: 1.5, glass: 0.18 },
    dining: { name: 'Dining room', least: 8.5, good: 12, width: 2.6, light: true, open: true, grow: 1, glass: 0.15 },
    kitchen: { name: 'Kitchen', least: 7, good: 12, width: 2.1, light: true, wet: true, open: true, grow: 0.8, glass: 0.13 },
    bedroom: { name: 'Bedroom', least: 9, good: 12, width: 2.5, light: true, quiet: true, grow: 1, glass: 0.13 },
    'main bedroom': { name: 'Main bedroom', least: 12, good: 15.5, width: 2.8, light: true, quiet: true, grow: 1.1, glass: 0.13 },
    study: { name: 'Study', least: 6, good: 9, width: 2.1, light: true, quiet: true, grow: 0.8, glass: 0.14 },
    bath: { name: 'Bathroom', least: 4.2, good: 7, width: 1.7, wet: true, small: true, grow: 0.4, glass: 0.1 },
    ensuite: { name: 'Shower room', least: 3, good: 4.2, width: 1.4, wet: true, small: true, grow: 0.3, glass: 0.1 },
    wc: { name: 'WC', least: 1.5, good: 2.2, width: 0.9, wet: true, small: true, grow: 0.1, glass: 0.1 },
    utility: { name: 'Utility', least: 3, good: 5, width: 1.5, wet: true, small: true, grow: 0.4, glass: 0.08 },
    store: { name: 'Store', least: 1.5, good: 3, width: 0.9, small: true, grow: 0.3, glass: 0 },
    garage: { name: 'Garage', least: 15.5, good: 18, width: 2.8, grow: 0.2, glass: 0 },
    hall: { name: 'Hall', least: 4, good: 8, width: 1, open: true, grow: 0, glass: 0.06 },
    room: { name: 'Room', least: 8, good: 12, width: 2.4, light: true, grow: 1, glass: 0.13 },
};
const NUMBERS = { a: 1, an: 1, one: 1, single: 1, two: 2, both: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const count = (w) => (w === undefined ? NaN : /^\d+$/.test(w) ? Number(w) : NUMBERS[w] ?? NaN);
const NUMBER = '(\\d+|a|an|one|single|two|three|four|five|six|seven|eight)';
const MANY = '(\\d+|one|two|three|four|five|six|seven|eight)';
const CALLED = [['living', /living(?:[- ]room)?|lounge|sitting room/], ['kitchen', /kitchen/], ['dining', /dining(?:[- ]room)?/], ['main bedroom', /main bedroom|master bedroom|parents'? (?:bed)?room/], ['bedroom', /bedrooms?/], ['study', /study|studies|office|work ?room/], ['bath', /bath(?:room)?s?/], ['utility', /utility(?: room)?|laundry/], ['wc', /wc|toilet|cloakroom/], ['store', /store(?:[- ]?room)?|pantry|larder/], ['garage', /garage/]];
const SIDES = '(north-east|north-west|south-east|south-west|north|south|east|west)';

/** What a sentence says of a house: { people, floors, area, rooms, touch, apart, garden, ... }, only what is in it. */
export function readBrief(text) {
    const t = ` ${String(text).toLowerCase().replace(/m²/g, 'm2').replace(/[‐-–]/g, '-').replace(/\s+/g, ' ')} `, said = { text: String(text), rooms: [], touch: [], apart: [], to: {} };
    const find = (re) => re.exec(t);
    let m = find(new RegExp(`family of ${MANY}`)) || find(new RegExp(`${MANY} (?:people|persons?|residents)`)) || find(new RegExp(`for ${MANY}(?! (?:floors?|storeys?|stories|levels?|cars?|(?:\\w+ )?bedrooms?|m2|sq))(?=[ ,.;])`));
    if (m) said.people = count(m[1]);
    else if ((m = find(new RegExp(`${MANY} (?:kids|children|child|kid)`)) || find(/ (a) (?:child|kid|baby)/))) said.people = count(m[1]) + (find(/single (?:mother|father|parent)|for me and my (?:kids|children|\d)/) ? 1 : 2);
    else if (find(/couple|for (?:me|us) and my (?:wife|husband|partner)|for my (?:parents|grandparents)/)) said.people = 2;
    else if (find(/family/)) said.people = 4;
    m = find(new RegExp(`${NUMBER}[- ](?:floors?|storeys?|stories|story|levels?)`));
    if (m) said.floors = count(m[1]); else if (find(/bungalow|all on one level|(?:flat|apartment)(?! roof)/)) said.floors = 1;
    if ((m = find(/(\d+(?:[.,]\d+)?) ?(?:m2|sqm|sq\.? ?m|square met)/))) said.area = Number(m[1].replace(',', '.'));
    else if ((m = find(/(\d[\d,]*) ?(?:sq\.? ?f|square f)/))) said.area = Math.round(Number(m[1].replace(/,/g, '')) * 0.0929);
    if ((m = find(new RegExp(`${MANY} (?!guest|main|master)(?:\\w+ )?bedrooms?`)))) said.bedrooms = count(m[1]);
    if ((m = find(new RegExp(`${NUMBER} bath(?:room)?s?`)))) said.baths = count(m[1]);
    if ((m = find(/(\d+(?:[.,]\d+)?) ?m(?:etres?)? wide/))) said.width = Number(m[1].replace(',', '.'));

    const wanted = (re) => { const k = new RegExp(`(?:${NUMBER} )?(?:small |large |big |separate )?(?:${re})`).exec(t); return k && !new RegExp(`(?:no|without an?|without) (?:${re})`).test(t) ? count(k[1]) || 1 : 0; };
    for (const [use, re] of [['study', 'study|studies|(?:home )?office|work ?room'], ['utility', 'utility|laundry'], ['garage', 'garage'], ['dining', 'dining room'], ['store', 'store ?room|pantry|larder']]) for (let i = wanted(re); i > 0; i--) said.rooms.push({ use });
    if (wanted('guest (?:bed)?room')) said.rooms.push({ use: 'bedroom', name: 'Guest room' });
    if (/en-?suite/.test(t)) said.rooms.push({ use: 'ensuite' });

    for (const [use, re] of CALLED) {
        // Up to the next thing of the list.
        const k = new RegExp(`(?:${re.source})[^,.;]{0,30}?(?:to|onto|into|facing|towards?|overlooking|by|at|on) (?:the )?(garden|street)`).exec(t);
        if (k && said.to[use] === undefined) said.to[use] = k[1];
    }
    if ((m = new RegExp(`garden (?:is |lies |faces )?(?:to |on |in |at |towards? )?(?:the )?${SIDES}`).exec(t) || new RegExp(`${SIDES}(?:ern)?[- ](?:facing )?garden`).exec(t))) said.garden = m[1];
    if ((m = new RegExp(`(?:street|road|entrance) (?:is |lies )?(?:to |on |in |at |from )?(?:the )?${SIDES}`).exec(t))) said.street = m[1];
    const which = (s) => CALLED.filter(([, re]) => new RegExp(`^(?:the |an? )?(?:${re.source})`).test(s.trim()))[0]?.[0];
    const names = CALLED.map(([, re]) => re.source).join('|');
    for (const k of t.matchAll(new RegExp(`((?:${names}))[^,.;]{0,12}? (next to|beside|adjoining|away from|apart from|far from) (?:the |an? )?((?:${names}))`, 'g'))) {
        const a = which(k[1]), b = which(k[3]);
        if (a && b && a !== b) (/next|beside|adjoin/.test(k[2]) ? said.touch : said.apart).push([a, b]);
    }
    if (/wheelchair|accessible|step-free|barrier-free/.test(t)) said.wheelchair = true;
    if (/open[- ]plan|open kitchen/.test(t)) said.open = true;
    if (/closed kitchen|separate kitchen/.test(t)) said.open = false;
    if ((m = find(/(flat|gabled?|hip(?:ped)?|shed|mono-?pitch(?:ed)?)[- ]roof/))) said.roof = { kind: { fl: 'flat', ga: 'gable', hi: 'hip', sh: 'shed', mo: 'shed' }[m[1].slice(0, 2)] };
    return said;
}

/**
 * A whole brief from a sentence or an object with any of { text, people, floors, area, bedrooms, baths,
 * rooms: [{ use, name, area, floor }], touch, apart, to: { kitchen: 'garden' }, garden, open, wheelchair,
 * roof, place, width }. `area` is all that is within the exterior walls, on every floor; `rooms` are those
 * beyond the bedrooms that people or `bedrooms` come to, or the usual ones with a size of their own; `width`
 * is the most the house may be along the street, over all.
 * What it had to assume is in `assumed`.
 */
export function briefOf(given) {
    const said = typeof given === 'string' ? readBrief(given) : { ...(given.text ? readBrief(given.text) : {}), ...given }, assumed = [];
    const b = { rooms: [], touch: [], apart: [], to: {}, ...said, assumed };
    const take = (key, value, words) => { if (b[key] === undefined || b[key] === null) { b[key] = value; if (words) assumed.push(words); } };
    take('people', b.bedrooms ? b.bedrooms + 1 : 4, 'It is for four people.');
    if (said.bedrooms && said.people === undefined) assumed[assumed.length - 1] = `With ${said.bedrooms} bedrooms it is for ${b.people} people.`;
    const guest = b.rooms.filter((r) => r.use === 'bedroom').length;
    take('bedrooms', Math.max(1, b.people - 1), `${Math.max(1, b.people - 1) === 1 ? 'One bedroom does' : `${b.people - 1} bedrooms: one for two, and one for each of the others`}.`);
    const floors = b.area && b.area / Math.max(1, b.people) < 24 && b.bedrooms < 3 ? 1 : b.bedrooms > 2 && !b.wheelchair ? 2 : 1;
    take('floors', floors, `${floors > 1 ? 'Two floors were' : 'One floor was'} taken.`);
    if (!(b.floors >= 1 && b.floors <= 4)) throw new RangeError('building: a house is laid out on one to four floors');
    take('area', 45 + 20 * b.people + (b.floors > 1 ? 10 : 0) + 9 * b.rooms.length, `${45 + 20 * b.people + (b.floors > 1 ? 10 : 0) + 9 * b.rooms.length} m2 within the walls is enough for that.`);
    if (!(b.area >= 25)) throw new RangeError('building: a house is laid out from 25 m2 up');
    take('baths', 1 + (b.bedrooms + guest > 3 || b.people > 4 ? 1 : 0));
    take('garden', b.street && COMPASS[b.street] !== undefined ? Object.keys(COMPASS)[(COMPASS[b.street] / 45 + 4) % 8] : 'south', b.street ? null : 'The garden lies to the south and the street to the north.');
    if (COMPASS[b.garden] === undefined) throw new RangeError(`building: '${b.garden}' is no side for the garden: ${Object.keys(COMPASS).join(', ')}`);
    b.gardenBearing = COMPASS[b.garden];
    b.street = Object.keys(COMPASS)[(b.gardenBearing / 45 + 4) % 8];
    take('open', b.area / b.people < 40);
    b.to = { living: 'garden', ...b.to };
    b.asked = { ...said.to };
    b.roof = b.roof || { kind: 'gable' };
    if (b.roof.pitch === undefined && b.roof.kind !== 'flat') b.roof = { ...b.roof, pitch: { gable: 38, hip: 28, shed: 12 }[b.roof.kind] };
    return b;
}

/**
 * The rooms a brief comes to, floor by floor, each { id, use, name, target, least, width, ... }:
 * { floors: [{ rooms, inner }], stair, notes }.
 */
export function programOf(brief) {
    const { floors: n, notes = [] } = brief, floors = Array.from({ length: n }, () => ({ rooms: [], inner: brief.area / n })), names = new Map();
    const add = (use, floor, given = {}) => {
        const u = USES[use];
        if (!u) throw new RangeError(`building: '${use}' is not a use of a room: ${Object.keys(USES).join(', ')}`);
        const name = given.name || u.name, k = (names.get(name) || 0) + 1;
        names.set(name, k);
        const room = { ...u, use, name, id: k > 1 ? `${name} ${k}` : name, least: Math.min(u.least, given.area || Infinity), good: given.area || u.good, fixed: !!given.area, floor };
        floors[floor].rooms.push(room);
        return room;
    };
    const load = (f) => floors[f].rooms.reduce((s, r) => s + r.good, 0) / floors[f].inner, top = n - 1, low = 0;
    const lightest = (from, to) => { let best = from; for (let f = from; f <= to; f++) if (load(f) < load(best) - 1e-9) best = f; return best; };
    const own = brief.rooms.map((r) => ({ ...r })), given = (use) => { const i = own.findIndex((r) => r.use === use && r.floor === undefined); return i < 0 ? {} : own.splice(i, 1)[0]; };
    // Those whose floor was said.
    for (const r of own.filter((o) => o.floor !== undefined)) add(r.use, r.floor, r);
    const has = (use) => floors.some((f) => f.rooms.some((r) => r.use === use));
    const rest = own.filter((o) => o.floor === undefined);
    own.length = 0;
    own.push(...rest);

    if (!has('living')) add('living', low, given('living'));
    if (!has('kitchen')) add('kitchen', low, given('kitchen'));
    if (own.some((r) => r.use === 'dining') || (brief.area >= 150 && !has('dining'))) add('dining', low, given('dining'));
    if (own.some((r) => r.use === 'garage')) add('garage', low, given('garage'));
    if (own.some((r) => r.use === 'utility') || (brief.area >= 130 && !has('utility'))) add('utility', low, given('utility'));
    if (n > 1 && !has('wc')) add('wc', low, given('wc')); else if (n === 1 && brief.area > 95 && !has('wc')) add('wc', low, given('wc'));

    // Sleeping goes up, but for someone in a wheelchair, whose room and bath are on the ground floor.
    const first = n > 1 ? 1 : 0, down = brief.wheelchair && n > 1;
    add('main bedroom', down ? low : first, given('main bedroom'));
    if (down) add('bath', low, { area: 6 });
    for (let i = 1; i < brief.bedrooms; i++) add('bedroom', lightest(first, top));
    const nights = floors.map((_, f) => f).filter((f) => floors[f].rooms.some((r) => r.quiet && r.use !== 'study'));
    let baths = brief.baths - (down ? 1 : 0);
    for (const f of nights) if (!floors[f].rooms.some((r) => r.use === 'bath')) { add('bath', f, given('bath')); baths--; }
    if (own.some((r) => r.use === 'ensuite')) { add('ensuite', down ? low : first, given('ensuite')); baths--; }
    for (; baths > 0; baths--) add('ensuite', down ? low : first);
    // The others go where there is most room for them.
    for (const r of own) add(r.use, r.use === 'bedroom' || USES[r.use]?.quiet ? lightest(0, top) : low, r);

    const stairs = n > 1;
    floors.forEach((f, i) => {
        const hall = stairs ? Math.min(10.5, f.inner * 0.19) : Math.max(4, f.inner * 0.1), room = f.inner * 0.95 - hall, sum = (key) => f.rooms.reduce((s, r) => s + r[key], 0);
        const least = sum('least'), good = sum('good');
        if (room < least) {
            notes.push(`The ${n > 1 ? ['ground', 'first', 'second', 'third'][i] : 'one'} floor holds ${room.toFixed(0)} m2 of rooms, and its rooms need ${least.toFixed(0)}: they come out smaller than they should be. ${Math.ceil(((least + hall) / 0.95) * n)} m2 in all would do.`);
            for (const r of f.rooms) r.target = r.least * room / least;
        } else if (room < good) for (const r of f.rooms) r.target = r.least + (r.good - r.least) * (room - least) / (good - least);
        else {
            const grown = f.rooms.reduce((s, r) => s + (r.fixed ? 0 : r.good * r.grow), 0) || 1;
            for (const r of f.rooms) r.target = r.good + (r.fixed ? 0 : (room - good) * r.good * r.grow / grown);
        }
    });
    return { floors, stairs, notes };
}
