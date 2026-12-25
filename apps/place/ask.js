// ask.js: a sentence as a question to lib/place, or as a change to the place. What is not
// understood throws, with what is.

import { kindNamed } from '/lib/place/index.js';
import { onFoot } from '/lib/place/walk.js';
import { MONTHS } from '/lib/sky/time.js';
import { oneOf, stretch, TAGS } from './changes.js';

export const EXAMPLES = [
    'Where can a wheelchair not go?', 'The coolest way to the school at 3 pm in July', 'Where would a bench be used most?', 'Which streets are in shade at 5 pm in August?', 'How loud is it?',
    'What is within 15 minutes of the town centre?', 'The best place for a playground: quiet, shady, near a school', 'Where does the water go after 50 mm of rain?', 'Who sees the church?', 'Where can one walk?',
];
export const CHANGES = ['Close Church Street to cars', 'Plant trees along South Street', 'Build a tower of 40 m at the market', 'A path from Upper Row to North Street', 'Put a bench here'];

const pad = (n) => String(n).padStart(2, '0');
const WHEELS = /\b(wheel ?chairs?|on wheels|step-free|prams?|pushchairs?|strollers?|bugg(y|ies)|barrier-free)\b/;

// ---- when -----------------------------------------------------------------------------------

const SEASONS = { spring: '03-21', summer: '07-21', autumn: '10-21', winter: '12-21' }, TURNED = { spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' };
const MONTH = MONTHS.map((m) => m.toLowerCase()).join('|'), NOW = { noon: 12, midday: 12, midnight: 0, morning: 9, afternoon: 15, evening: 19 };
const plus = (day, n) => new Date(Date.parse(`${day}T12:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** The hour and the day that a sentence names, and the sentence without them: { hour, day, rest }, null where it names none. */
export function whenIn(text, { today = new Date().toISOString().slice(0, 10), south = false } = {}) {
    let rest = ` ${text} `, hour = null, day = null;
    const take = (re, f) => {
        const m = re.exec(rest);
        if (!m || f(m) === false) return false;
        rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
        return true;
    };
    const year = Number(today.slice(0, 4)), date = (m, d, y = year) => {
        if (!(d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate())) throw new RangeError(`There is no ${d} ${MONTHS[m - 1]}`);
        day = `${y}-${pad(m)}-${pad(d)}`;
    }, month = (s) => MONTHS.findIndex((m) => m.toLowerCase() === s) + 1;
    take(/\b(?:on )?(\d{4})-(\d\d)-(\d\d)\b/, (m) => date(Number(m[2]), Number(m[3]), Number(m[1])))
        || take(new RegExp(`\\b(?:on |in )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b(?: (\\d{4}))?`), (m) => date(month(m[2]), Number(m[1]), m[3] ? Number(m[3]) : year))
        || take(new RegExp(`\\b(?:on |in |of )(${MONTH})(?: (\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]| ?[ap]m))?\\b`), (m) => date(month(m[1]), m[2] ? Number(m[2]) : 21))
        || take(/\b(?:in |on |at )?(?:a |the )?(?:hot |cold |sunny )?(spring|summer|autumn|winter)(?:'s)?(?: day)?\b/, (m) => { day = `${year}-${SEASONS[south ? TURNED[m[1]] : m[1]]}`; })
        || take(/\btomorrow\b/, () => { day = plus(today, 1); }) || take(/\btoday\b/, () => { day = today; });
    const at = (h, m = 0) => { if (h > 24 || m > 59) return false; hour = (h + m / 60) % 24; return true; };
    take(/\b(?:at |around |about |by )?(\d{1,2})(?:[:.](\d\d))?\s*([ap])\.?m\b\.?/, (m) => Number(m[1]) <= 12 && at(Number(m[1]) % 12 + (m[3] === 'p' ? 12 : 0), Number(m[2] || 0)))
        || take(/\b(?:at |around |about |by )?(\d{1,2}):(\d\d)\b/, (m) => at(Number(m[1]), Number(m[2])))
        || take(/\b(?:at |around |about )(\d{1,2})(?: o'?clock)?(?=\s*$|\s+(?:in|on|to|from|when)\b)/, (m) => at(Number(m[1])))
        || take(/\b(?:at |in the |this |on an? )?(noon|midday|midnight|morning|afternoon|evening)\b/, (m) => at(NOW[m[1]]));
    return { hour, day, rest: rest.replace(/\s+/g, ' ').trim() };
}

// ---- where ------------------------------------------------------------------------------------

const bare = (s) => s.toLowerCase().replace(/[?!.,;]+/g, ' ').replace(/^\s*(?:(?:an?|the|my|our|this|that|new|next|nearest)\s+)+/, '').replace(/\s+/g, ' ').trim();
const gone = (words, here) => {
    const names = [...here.things, ...here.buildings].map((t) => t.name).filter(Boolean).slice(0, 5), streets = here.byStreet(here.ways.pieces).map((e) => e.name).slice(0, 4);
    return new RangeError(`"${words}" is not found here. There are ${[...names, ...streets].join(', ') || 'no names on this map'}; "here" is the mark A, which a click on the map sets`);
};

/** A place by its words: { at, name, note }. `near`: the point the nearest of several is taken to. Throws when there is none. */
export function placeIn(words, { here, marks = {}, near }) {
    const s = bare(words), from = near || marks.a || here.middle, away = (t) => bro.geo.distance(from, t.at);
    if (/^(a|here|me|start|mark a|point a|place)$/.test(s)) { if (marks.a) return { at: marks.a, name: 'here' }; throw new RangeError('"Here" is not set yet: click the map where it is'); }
    if (/^(b|there|mark b|point b)$/.test(s)) { if (marks.b) return { at: marks.b, name: 'there' }; throw new RangeError('B is not set yet: click the map and choose "To here"'); }
    if (/^((town|city|village) )?(cent(re|er)|middle)( of (the )?(town|city|village|map))?$/.test(s)) return { at: here.middle, name: 'the middle of the map' };
    const told = /^(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)$/.exec(words.trim());
    if (told) return { at: [Number(told[2]), Number(told[1])], name: words.trim() };

    // By name: the same, then one within the other, the longest first.
    const named = [...here.things, ...here.buildings].filter((t) => t.name && t.at), is = (t) => bare(t.name), whole = (a, b) => ` ${a} `.includes(` ${b} `);
    const pick = (list) => list.sort((p, q) => is(q).length - is(p).length || away(p) - away(q))[0];
    const streets = here.byStreet(here.ways.pieces), corner = streets.filter((e) => whole(s, bare(e.name)));
    const exact = pick(named.filter((t) => is(t) === s));
    if (exact) return { at: exact.at, name: exact.name };
    if (corner.length > 1) {
        const [p, q] = corner, ends = new Set(p.pieces.flatMap((e) => [e.a, e.b])), n = q.pieces.flatMap((e) => [e.a, e.b]).find((k) => ends.has(k));
        if (n !== undefined) { const { x, y } = here.ways.nodes[n]; return { at: here.surface.place(x, y), name: `${p.name} by ${q.name}` }; }
    }
    const thing = pick(named.filter((t) => is(t).length > 3 && whole(s, is(t)))) || pick(named.filter((t) => s.length > 3 && whole(is(t), s)));
    if (thing) return { at: thing.at, name: thing.name, note: is(thing) === s ? '' : `"${bare(words)}" is taken as ${thing.name}.` };
    const street = corner[0] || streets.find((e) => s.length > 3 && whole(bare(e.name), s));
    if (street) {
        const mid = [0, 1].map((k) => street.pieces.reduce((n, e) => n + (k ? e.y : e.x), 0) / street.pieces.length), p = street.pieces.reduce((a, b) => (Math.hypot(b.x - mid[0], b.y - mid[1]) < Math.hypot(a.x - mid[0], a.y - mid[1]) ? b : a));
        return { at: here.surface.place(p.x, p.y), name: street.name, street: street.name };
    }
    if (/\b(church|chapel|mosque|synagogue|temple|tower|town hall|hospital|station)\b/.test(s)) {
        const word = s.split(' ').pop(), one = here.buildings.filter((b) => b.at && (String(b.p.building) === word || String(b.p.amenity || '') === word)).sort((a, b) => away(a) - away(b))[0];
        if (one) return { at: one.at, name: one.name || `the ${word}` };
    }
    const kind = kindNamed(s), of = kind ? here.of(kind).sort((a, b) => away(a) - away(b)) : [];
    if (of.length) return { at: of[0].at, name: of[0].name || oneOf(kind).replace(/^an? /, 'the '), note: of.length > 1 || of[0].name ? `"${bare(words)}" is taken as ${of[0].name || 'the nearest one'}${of.length > 1 ? `, the nearest of ${of.length}` : ''}.` : '' };
    throw gone(words.trim(), here);
}

// Without a start: a home that is further from there than three in four are.
function startFor(here, to) {
    const goal = here.surface.xy(to), list = here.homes.filter((h) => h.on && h.on.piece.walk.grade !== 'no').map((h) => [Math.hypot(h.x - goal[0], h.y - goal[1]), h]).sort((a, b) => a[0] - b[0]);
    if (list.length) {
        const found = here.ways.search([here.onto(to, 'the end')], onFoot(), { back: true });
        for (let k = Math.floor(list.length * 0.75); k >= 0; k--) {
            const h = list[k][1];
            if (here.ways.valueAt(found, h.on).value < Infinity) return { at: h.at, name: `the house at ${here.spot(h.x, h.y)}`, note: `No start was given: it is the house at ${here.spot(h.x, h.y)}, as three in four homes are nearer. Click the map for another.` };
        }
    }
    return { at: here.middle, name: 'the middle of the map', note: 'No start was given: it is the middle of the map. Click the map for another.' };
}

// ---- changes ------------------------------------------------------------------------------------------

function changeIn(t, ctx) {
    const { here, parts } = ctx, shut = /^(?:please )?(?:close|shut|pedestriani[sz]e|make) (.+)$/.exec(t);
    if (shut && (!/^make/.test(t) || /car-?free|pedestrian/.test(t))) {
        const all = /\b(to|for) (all|everyone|everybody)|completely|entirely\b/.test(shut[1]) && !/^pedestrian/.test(t), words = shut[1].replace(/\b(?:to|for) (?:all|everyone|everybody|cars|traffic|motor traffic).*$|\b(?:completely|entirely)\b|\b(?:car-?free|pedestrian|a pedestrian street)\b/g, '').trim(), place = placeIn(words, ctx);
        const run = stretch(parts.streets, place.at, place.street);
        if (!run) throw new RangeError(`There is no street within 25 m of ${place.name}`);
        return { kind: 'close', to: all ? 'all' : 'cars', ...run };
    }
    const path = /^(?:please )?(?:add |build |draw |make |lay )?(?:an? |the )?(?:new )?(?:footpath|path|footway|shortcut) (?:from|between) (.+?) (?:to|and) (.+)$/.exec(t);
    if (path) {
        const a = placeIn(path[1], ctx), b = placeIn(path[2], { ...ctx, near: a.at }), foot = (p) => here.onto(p.at, p.name), from = foot(a);
        // From where the two streets are nearest to each other, or from the points themselves.
        const [p, q] = nearestEnds(here, a, b) || [from, foot(b)];
        return { kind: 'path', line: [here.surface.place(p.x, p.y), here.surface.place(q.x, q.y)], name: '' };
    }
    const trees = /^(?:please )?(?:plant|add|put) (?:an? )?(?:row of |avenue of |some |new )*trees? (?:along|in|on|beside|at) (.+)$/.exec(t);
    if (trees) {
        const place = placeIn(trees[1], ctx);
        if (!place.street) return { kind: 'trees', line: [place.at, bro.geo.destination(place.at, 90, 40)] };
        // Its longest run, on both sides.
        const [i] = here.base.named ? here.base.named.indices((p) => bare(p.name) === bare(place.street)) : [];
        if (i === undefined) throw gone(place.street, here);
        return { kind: 'trees', line: here.base.named.geometry(i).coordinates, aside: 5.5 };
    }
    const build = /^(?:please )?(?:build|put up|add|put|place(?! (?:for|to)\b)) (?:an? |the |new )*(.+?)(?:\s+(?:at|by|near|beside|on|in)\s+(.+)|\s+(here|there))$/.exec(t);
    if (build) {
        const [, what, near, spot] = build, place = placeIn(spot || near, ctx), high = /(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)\b/.exec(what), kind = kindNamed(what);
        if (kind && TAGS[kind] && !/\b(tower|building|block|house)\b/.test(what)) return { kind: 'thing', what: kind, at: place.at };
        if (/\b(tower|high-?rise|building|block|house|hall|chimney)\b/.test(what)) return building({ at: place.at, high: high ? Number(high[1]) : /tower|high-?rise|chimney/.test(what) ? 40 : 9, name: `the new ${/\b(tower|high-?rise|building|block|house|hall|chimney)\b/.exec(what)[1]}` }, here);
        throw new RangeError(`What "${what}" is, is not known here. One can put ${Object.keys(TAGS).map(oneOf).join(', ')}, or a tower, block or house of so many metres`);
    }
    return null;
}
// The points of two streets that are nearest to each other, unless they meet already.
function nearestEnds(here, a, b) {
    if (!a.street || !b.street) return null;
    const of = (name) => here.ways.pieces.filter((s) => s.name === name).flatMap((s) => [s.xy[0], s.xy[s.xy.length - 1]]).map(([x, y]) => ({ x, y }));
    let best = null;
    for (const p of of(a.street)) for (const q of of(b.street)) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > 1 && (!best || d < best[2])) best = [p, q, d]; }
    return best;
}
/** A new building beside a place that is on a street or in a house: turned as the street there runs. */
export function building({ at, high, name, wide = 18, deep = 18 }, here) {
    const [x0, y0] = here.surface.xy(at), s = here.ways.near(x0, y0, { within: 200 }), turn = s ? Math.atan2(s.piece.dx, s.piece.dy) * 180 / Math.PI : 90, clear = (x, y) => {
        for (let dx = -wide / 2; dx <= wide / 2; dx += 3) for (let dy = -deep / 2; dy <= deep / 2; dy += 3) if (!here.surface.within(x + dx, y + dy) || here.surface.building[here.surface.at(x + dx, y + dy)] >= 0) return false;
        const road = here.ways.near(x, y, { within: 60 });
        return !road || road.metres > deep / 2 + 4;
    };
    let spot = [x0, y0];
    find: for (let r = 0; r <= 90; r += 4) for (let k = 0; k < 16; k++) { const x = x0 + Math.sin(k * Math.PI / 8) * r, y = y0 + Math.cos(k * Math.PI / 8) * r; if (clear(x, y)) { spot = [x, y]; break find; } }
    return { kind: 'building', at: here.surface.place(...spot), wide, deep, high, turn, name: name || 'the new building' };
}

// ---- questions -----------------------------------------------------------------------------------------

const NOISE = /\b(nois[ey]|noisiest|loud(er|est)?|quiet(er|est)?|traffic|decibels?|db|sleep)\b/, WATER = /\b(rain(fall|water)?|flood(s|ed|ing)?|puddles?|cloudburst|downpour|water (go|goes|run|runs|stand|stands|collects?))\b/;
const SITE = /\b(?:place|spot|site|location)s? (?:for|to (?:put|build|place|plant))\b|\bwhere (?:should|could|can|shall|to) (?:(?:we|one|i|they|you) )?(?:put|build|place)\b|\bwhere (?:should|could|would|can) .+ (?:go|stand|be (?:put|built|placed))\b/;
const MISSING = /\b(missing|missed|lack(s|ing)?|needed|used (the )?most|most used|help most)\b/, SHADE = /\b(shad(e|y|ed|ier|iest)|shadows?|sun(ny|nier|niest|light|shine)?)\b/, COOL = /\b(cool(er|est)?|shad(y|ier|iest)|least sun|out of the sun)\b/;
const SIGHT = /\b(see|sees|seen|sight|visible|view|views|hidden|hides?)\b/, WAY = /\b(way|route|walk|get|go|path|how (far|long))\b/;

const clean = (s) => s.replace(/\b(?:in|with|by|for) an? (?:wheel ?chair|pram|pushchair|stroller|buggy)\b|\bon (?:foot|wheels)\b|\bplease\b|\bstep-free\b/g, ' ').replace(/\s+/g, ' ').trim();
/** The ends of a way in a sentence, as words: [from, to], '' where there is none. */
function endsIn(t) {
    const s = clean(t);
    let m = /\bbetween (.+?) and (.+)$/.exec(s) || /\bfrom (.+?) to (.+)$/.exec(s);
    if (m) return [m[1], m[2]];
    m = /\bto (?:get to |go to |reach )?((?:(?! to ).)+?) from (.+)$/.exec(s);
    if (m) return [m[2], m[1]];
    m = /^.*\bto (.+)$/.exec(s);
    if (m && !/^(get|go|walk|see|be)\b/.test(m[1])) return ['', m[1]];
    m = /\bfrom (.+)$/.exec(s);
    return [m ? m[1] : '', ''];
}

/**
 * What a sentence asks: { act: 'ask', kind, options, notes, day, hour, run(here), draw } where
 * `run` asks a Place and `draw` goes to its `map` or `drawing`; { act: 'change', change }; or
 * { act: 'undo' | 'redo' | 'before' | '3d' }. `ctx` is { here, parts, marks, day, hour }.
 */
export function understand(sentence, ctx) {
    const { here } = ctx, t0 = String(sentence).toLowerCase().replace(/[’`]/g, '\'').replace(/[?!]+/g, ' ').replace(/\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t0) throw new RangeError('Say what you want to know');
    if (/^(undo|redo)\b/.test(t0)) return { act: t0.slice(0, 4) };
    if (/^(compare\b|before and after|(show )?what (has )?changed)/.test(t0)) return { act: 'before' };
    if (/^(show (it|this) )?(in )?3 ?d$/.test(t0)) return { act: '3d' };
    const change = changeIn(t0, ctx);
    if (change) return { act: 'change', change };

    const when = whenIn(t0, { south: here.sky.lat < 0 }), t = when.rest, day = when.day || ctx.day, hour = when.hour ?? ctx.hour, notes = [], night = /\bnight\b/.test(t) || when.hour !== null && (hour >= 22 || hour < 6);
    const place = (words, near) => { const p = placeIn(words, { ...ctx, near }); if (p.note) notes.push(p.note); return p; };
    const ends = (words) => { const to = place(words[1], words[0] ? undefined : ctx.marks && ctx.marks.a), from = words[0] ? place(words[0]) : ctx.marks && ctx.marks.a ? { at: ctx.marks.a, name: 'here' } : startFor(here, to.at); if (!words[0] && from.note) notes.push(from.note); return { from: from.at, to: to.at }; };
    const ask = (kind, options, run, more = {}) => ({ act: 'ask', kind, options, notes, day, hour, run, draw: {}, ...more });
    const minutes = /(\d+)[ -]?min/.exec(t), n = minutes ? Number(minutes[1]) : 15, wheels = WHEELS.test(t), site = SITE.test(t) && !(wheels && /\bwhere (can|could)\b/.test(t));

    // Missing: a bench, a stop, a crossing; or where one would be used.
    const what = [['bench', /\bbench(es)?\b/], ['stop', /\b(bus |tram )?stops?\b/], ['crossing', /\b(crossings?|zebras?)\b/]].filter(([, r]) => r.test(t)).map(([k]) => k);
    if (MISSING.test(t) && (what.length || !kindNamed(t)) || what.length && /\bwhere (would|is|are)\b.*\b(used|need|help|no)\b/.test(t)) return ask('missing', { what: what.length ? what : undefined }, (p) => p.missing(what.length ? { what } : {}));

    if (site || /^(?:an? |the )?[a-zé ]+: ./.test(t) && kindNamed(t.split(':')[0])) {
        const words = t.replace(/^.*?\b(?:place|spot|site|location)s? (?:for|to (?:put|build|place|plant))\s+/, '').replace(/^.*?\bwhere (?:should|could|would|can|shall|to) (?:(?:we|one|i|they|you) )?(?:put |build |place )?/, '').replace(/\s+(?:go|stand|be (?:put|built|placed))\b/, ' ');
        const [name, wishes = ''] = words.split(/\s*[:,]\s*(.*)|\s+(?:that is|which is|that has|with|and) (.*)|\s+(?=(?:near|away|within|not|far|must) )(.*)/).filter((v) => v !== undefined && v.trim() !== '').map((v) => v.trim());
        const said = wishes ? `${name}: ${wishes.replace(/\b(?:it|that|and is|which) (?=must|is)/g, '')}` : name;
        return ask('site', { what: said }, (p) => p.siteFor(said));
    }
    const words = endsIn(t);
    if (wheels) {
        if (minutes || /\b(within|near(by)?|reach)\b/.test(t) && /\b(what|how far)\b/.test(t)) { const from = around(t, ctx, place); return ask('within', { from, minutes: n, wheels: true }, (p) => p.within(from, { minutes: n, wheels: true, speed: 4 })); }
        if (words[1]) { const way = ends(words); return ask('wheels', way, (p) => p.wheels(way)); }
        return ask('wheels', {}, (p) => p.wheels());
    }
    if (COOL.test(t) && (WAY.test(t) || words[1]) && !/\b(streets?|where)\b/.test(t)) {
        if (!words[1]) throw new RangeError('Say where the way is to go, as in "the coolest way to the school at 3 pm in July"');
        const way = { ...ends(words), day, hour };
        return ask('coolWay', way, (p) => p.coolWay(way));
    }
    if (WATER.test(t)) { const mm = /(\d+(?:\.\d+)?) ?(?:mm|millimet)/.exec(t), rain = mm ? Number(mm[1]) : 50; return ask('water', { rain }, (p) => p.water({ rain })); }
    if (SIGHT.test(t)) return sightIn(t, ask, place, ctx);
    if (NOISE.test(t)) { const street = streetIn(t, here); return ask('noise', { night }, (p) => { const a = p.noise({ night }), e = street && a.loudest.find((l) => l.name === street); if (e) a.sentences.unshift(`${street} has ${Math.round(e.level)} dB(A) 25 m beside it, number ${a.loudest.indexOf(e) + 1} of ${a.loudest.length} streets.`); return a; }); }
    if (SHADE.test(t)) {
        const street = streetIn(t, here);
        return ask('shade', { day }, (p) => {
            const a = p.shade({ day }), pieces = street ? p.ways.pieces.filter((s) => s.name === street) : [], sum = pieces.reduce((m, s) => m + s.metres, 0);
            if (sum) a.sentences.unshift(`${street} has about ${(pieces.reduce((m, s) => m + s.metres * a.sun(s), 0) / sum).toFixed(1)} hours of sun from 8 to 20 o'clock.`);
            return a;
        }, { draw: { hour } });
    }
    const homes = /\b(homes?|houses|everybody|everyone|people)\b/.test(t);
    if (words[1] && WAY.test(t) && !minutes) { const way = { ...ends(words), day, hour }; return ask('coolWay', way, (p) => p.coolWay(way)); }
    if (minutes || homes || /\b(within|near(est|by)?|reach|around|close)\b/.test(t)) {
        const from = homes && !/\b(of|from|to|near|around) (here|the|[a-z]+ )/.test(t.replace(/\b(of|to|from) (the )?(homes?|people|houses)\b/g, '')) ? null : around(t, ctx, place, homes);
        return ask('within', { from, minutes: n }, (p) => (from ? p.within(from, { minutes: n }) : p.within({ minutes: n })));
    }
    if (/\b(walk(ed|able|ing)?|pavements?|sidewalks?|foot|pedestrians?)\b/.test(t)) return ask('walkable', {}, (p) => p.walkable());
    throw new RangeError(`That is not understood. One can ask, for example: "${EXAMPLES.slice(0, 5).join('", "')}"; or change the place: "${CHANGES.slice(0, 3).join('", "')}"`);
}

const streetIn = (t, here) => { const e = here.byStreet(here.ways.pieces).filter((s) => t.includes(s.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0]; return e ? e.name : ''; };
// The place that something is to be near to; the mark, or the middle of the map when none is named. For all homes, null.
function around(t, ctx, place, homes) {
    const m = /\b(?:of|from|to|near|around|at) (.+)$/.exec(clean(t));
    if (m) return place(m[1].replace(/\b(?:within|in) \d+[ -]?min\w*/g, '').trim()).at;
    if (homes) return null;
    return ctx.marks && ctx.marks.a ? ctx.marks.a : place('the middle').at;
}

function sightIn(t, ask, place, ctx) {
    const tall = (at) => ctx.here.surface.building[ctx.here.surface.at(...ctx.here.surface.xy(at))] >= 0, name = (words) => words.replace(/\b(from|to) *$/, '').trim();
    let m = /\b(?:see|sees|sight of) (.+?) from (.+)$/.exec(t) || /\b(?:is|are|be) (.+?) (?:visible|seen|in sight|in view|hidden) from (.+)$/.exec(t);
    if (m && !/^(what|where|who)/.test(m[1])) { const to = place(name(m[1])).at, from = place(name(m[2])).at; return ask('sight', { from, to }, (p) => p.sight({ from, to }), { of: to }); }
    m = /\b(?:seen|see|visible|sees?|view|sight) (?:is )?from (.+)$/.exec(t);
    if (m && /\bwhat\b|\bview\b|\bhow (far|much)\b/.test(t)) { const from = place(name(m[1])).at; return ask('sight', { from }, (p) => p.sight({ from })); }
    m = /\b(?:who|what|where|which .+?|one|we|you) (?:can |could |will |would |does |do )?(?:one |we |you |i )?sees? (.+)$/.exec(t) || /\b(?:is|are|can|will|would) (.+?) (?:be )?(?:visible|seen|in sight|hidden)\b/.exec(t) || /\b(?:sees?|sight of|view of|views of|hides?) (.+)$/.exec(t);
    if (m && !/^from here$|^from$/.test(m[1].trim())) {
        const words = name(m[1].replace(/ from (where|which.*)$/, ''));
        if (/^here$/.test(words) && /\bwhat\b/.test(t)) { const from = place('here').at; return ask('sight', { from }, (p) => p.sight({ from })); }
        const to = place(words).at;
        return ask('sight', { to }, (p) => p.sight({ to, ...(tall(to) ? {} : { target: 2 }) }), { of: to });
    }
    const from = around(t, ctx, place);
    return ask('sight', { from }, (p) => p.sight({ from }));
}
