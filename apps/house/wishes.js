// apps/house/wishes.js: what is wished of a house before one knows its forms: "a 3 bedroom house", "add a garage", "make it bigger",
// "more light in the kitchen"; and what cannot be had, with what can be instead. words.js reads the plain forms.

import { compassName, extend, pullWall, USES } from '/lib/building/index.js';
import { metric, numbered } from '/lib/kit/plainly.js';

const SIDE = '(north-east|north-west|south-east|south-west|north|south|east|west)', listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || ''), error = (says) => new Error(says);
const HOUSE = '(?:house|home|bungalow|cottage|cabin|flat|apartment|villa|chalet|mansion|holiday home|summer house|tiny house|family home|granny flat|studio flat)';
/** Words that may stand between "a" and "house" and say something of it, or nothing. */
const OF_IT = '(?:\\d[\\d.,]*|one|two|three|four|five|six|seven|eight|single|double|small|little|tiny|big|bigger|large|huge|new|modern|nice|cosy|cozy|simple|cheap|beautiful|family|detached|starter|eco|wooden|timber|brick|holiday|summer|dream|bed(?:room)?s?|bath(?:room)?s?|person|people|storey|story|storeys|stories|floors?|level|levels|room|rooms|m2|sqm|square|met(?:re|er)s?|feet|foot|sq|ft|and|with|accessible|wheelchair|passive)';
/** Whether a sentence asks for a house, and not for a change of one: "a 3-bedroom house with a garage". */
export const NEW = new RegExp(`^(?:(?:design|draw|plan|build|make|create|show|find|need|i want|i would like|we want|we need|new)(?: me| us)? )?(?:(?:a|an|my|our|another) )?(?:${OF_IT}[ ,-]+){0,9}${HOUSE}\\b(?!['’]|(?: is| has)?(?: now)? (?:a (?:bit|little) )?(?:much )?(?:longer|wider|deeper|shorter|narrower|bigger|larger|smaller|office|called|\\d+(?:[.,]\\d+)? ?(?:m|cm|metres?) (?:longer|wider|deeper|shorter|narrower)))`, 'i');

/** A sentence with its numbers as figures and its feet as metres. */
export const readied = (text) => metric(numbered(text).replace(/(\d)-(?=bed|bath|room|store|storey|story|floor|level|person)/gi, '$1 ').replace(/\b(\d+) (?:beds?|br|bdrm)\b(?!room)/gi, '$1 bedrooms').replace(/\b(\d+) baths?\b(?!room)/gi, '$1 bathrooms'), { of: ['length', 'area'] }).replace(/\b(?:square met(?:re|er)s?|sq\.? ?m(?:et(?:re|er)s?)?|sqm|m²|m\^2)(?![a-z])/gi, 'm2').replace(/(\d) ?(?:qm)\b/gi, '$1 m2');

// ---- What a house has none of here ----

const FURNITURE = /\b(?:(?:double|single|king size|bunk) beds?|beds? (?:in|to|into) (?:the )?[\w ]*(?:room|study|office)|sofa|couch|table|desk|chairs?|wardrobe|shelf|shelves|tv|television|kitchen island|island|bathtub|tub|shower|sink|fridge|oven|cupboards?|carpet|rug|lamps?|curtains?)\b/i;
const CANNOT = [
    [/\b(?:pool|pond|hot tub|jacuzzi|sauna)\b/i, 'There are no pools, ponds or saunas here. In the garden there can be a terrace, trees, beds and hedges'],
    [/\b(?:basement|cellar)\b/i, 'Houses here have no floor under the ground. A store room can be built onto a house of one storey: “add a store room”'],
    [/\b(?:balcony|balconies|roof terrace|veranda|porch|conservatory|winter garden|carport)\b/i, 'That is not among its parts. A terrace can be had: “a terrace of 20 m2 to the south”'],
    [/\b(?:fireplace|chimney|stove|dormers?|skylights?|roof windows?|attic|loft|elevator|lift|solar(?: panels?)?|heat pump)\b/i, 'That is not among its parts; it has walls, doors, windows, stairs, a roof and furniture'],
    [/\b(?:paint|colou?rs?|wallpaper|tiles?|flooring|(?:red|blue|green|white|yellow|grey|black) (?:walls?|roof|house))\b/i, 'Colours are not chosen here. The outer walls can be of brick, timber or render: “brick walls”'],
    [/\b(?:another|second|third|extra|one more|add an?|upper) (?:floor|storey|story|level)\b|\bupstairs\b.*\badd\b/i, null],
];
/** What a sentence wishes that cannot be had: the reason, or ''. */
export function cannot(text, building) {
    for (const [re, says] of CANNOT) if (re.test(text)) return says || `A floor is not put on a house that stands. A new plan can have it: “${asBrief(building, null, building.storeys.length + 1)}”`;
    if (FURNITURE.test(text) && /^(?:add|put|place|a|an|another|i|move|give|with)\b/i.test(text)) return 'Furniture is put in by itself, and dragged on the plan; “furnish it anew” sets it all once more';
    return '';
}

/** The house as it is in one sentence, with one room more or other floors: what one says for new plans. */
export function asBrief(b, use = null, floors = b.storeys.length) {
    const rooms = b.rooms.filter((r) => r.use), n = rooms.filter((r) => /bedroom/.test(r.use)).length + (use === 'bedroom' ? 1 : 0), more = [...new Set(rooms.map((r) => r.use).filter((u) => ['study', 'garage', 'utility', 'dining'].includes(u)).concat(use && use !== 'bedroom' ? [use] : []))].map((u) => ({ study: 'a study', garage: 'a garage', utility: 'a utility', dining: 'a dining room', store: 'a store room', ensuite: 'an ensuite' })[u]).filter(Boolean), baths = rooms.filter((r) => ['bath', 'ensuite'].includes(r.use)).length + (use === 'bath' ? 1 : 0);
    const area = Math.ceil((b.gross * (floors > b.storeys.length ? 1.4 : 1) + (use ? (USES[use]?.good || 10) * 1.2 : 0)) / 5) * 5;
    return `a house with ${n || 1} bedroom${n > 1 ? 's' : ''} on ${floors} floor${floors > 1 ? 's' : ''}, ${area} m2${use === 'bath' ? `, ${baths} bathrooms` : ''}${more.length ? `, ${more.join(', ')}` : ''}`;
}

// ---- Forms: like those of words.js, over a copy of the house. `h` are its helpers. ----

/** `h`: { roomOf, useOf, glassOf, outerOf, freeOn, doorBetween, named, sized }. */
export const wishes = (h) => {
    // The outer wall that brings most of what is wished, by at most `by` metres, and the shortest way there.
    const lengthened = (b, by, area) => {
        const tried = new Map();
        for (const e of b.plan(0).net.edges) if (e.exterior && !tried.has(e.wall.id)) { const p = pullWall(b, e.wall.id).to(by * (e.outside > 0 ? 1 : -1)); tried.set(e.wall.id, { p, by: Math.abs(p.by), gain: p.building.gross - b.gross, side: compassName(b.bearing(b.outward(e))) }); }
        const want = area === null ? null : Math.sign(by) * area, best = [...tried.values()].filter((t) => t.gain * by > 0.5).sort((x, y) => (want === null ? Math.abs(y.gain) - Math.abs(x.gain) : Math.abs(x.gain - want) - Math.abs(y.gain - want)))[0];
        if (!best) throw error(`No outer wall can be moved ${by > 0 ? 'out' : 'in'}: ${[...tried.values()].map((t) => t.p.stopped).find(Boolean) || 'something is in the way of each'}`);
        return { building: best.p.building, said: `the wall to the ${best.side} is moved ${by > 0 ? 'out' : 'in'} by ${best.by.toFixed(2)} m, over all floors: ${Math.abs(best.gain).toFixed(0)} m² ${by > 0 ? 'more' : 'less'}` };
    };
    const widest = (r, by) => { const [o] = h.glassOf(r); return o ? { o, width: Math.max(0.5, Math.round((o.width + by) * 20) / 20) } : null; };
    const lighter = (b, r) => {
        const w = widest(r, 0.6);
        // Wider while its wall has room for it, else another one.
        if (w) for (const by of [0.6, 0.4, 0.2]) { const x = widest(r, by), { edge } = x.o; if (x.width <= edge.length - 0.5 && !edge.wall.openings.some((p) => p.id !== x.o.id && Math.abs(p.at - x.o.at) < (p.width + x.width) / 2 + 0.1) && x.o.at - x.width / 2 > edge.s0 + 0.15 && x.o.at + x.width / 2 < edge.s1 - 0.15) { b.set(x.o.id, { width: x.width }); return `the window of the ${r.name} is ${x.width.toFixed(2)} m wide`; } }
        for (const e of h.outerOf(b, r)) for (const width of [1.4, 1, 0.7]) { const at = h.freeOn(b, e, width); if (at !== null) { b.open(e.wall.id, { kind: 'window', at, width }); return `the ${r.name} has another window, to the ${compassName(b.bearing(b.outward(e)))}`; } }
        throw error(h.outerOf(b, r).length ? `There is no room for more window in the ${r.name}` : `The ${r.name} has no outer wall to put a window in`);
    };
    return [
        [`(?:make )?(?:the (?:whole )?house|the whole (?:thing|building)|the building)(?: (?:a (?:bit|little)|much))? (bigger|larger|smaller)(?: by (\\d+(?:\\.\\d+)?) ?m2)?`, (b, [, how, area]) => {
            const { lo, hi } = boxed(b), by = area ? Number(area) / b.storeys.length / Math.max(hi[1] - lo[1], hi[0] - lo[0]) : 1;
            return lengthened(b, (how === 'smaller' ? -1 : 1) * Math.max(0.1, by), area ? Number(area) : null);
        }],
        [`(?:add|build(?: on)?|put(?: on)?|attach|make|give (?:it|me|us)|with|we need|i need|also)? ?(?:an? |another |one more |an? (?:extra|additional|new|second|third|fourth|small|big|large) |1 more )(.+?)(?: of (\\d+(?:\\.\\d+)?) ?m2)?(?: (?:to|on|in|at) (?:the )?${SIDE}(?: side)?)?(?: (?:to|onto|on|in) (?:the |my )?(?:house|home|bungalow|it))?`, (b, [, what, area, side], options) => {
            const use = h.useOf(what);
            if (!use || use === 'hall' || use === 'living' || use === 'kitchen') return null;
            const name = use === 'bedroom' && /guest|child/i.test(what) ? `${what[0].toUpperCase()}${what.slice(1)}` : USES[use].name;
            if (b.storeys.length > 1) { const e = error(`Rooms are built onto houses of one storey only. New plans can have it: say “yes” for “${asBrief(b, use)}”`); e.offer = asBrief(b, use); throw e; }
            const { room, beside, shut } = extend(b, { use, name: h.named(b, name), ...(area ? { area: Number(area) } : {}), side: side ? side.toLowerCase() : null }), r = b.rooms.find((k) => k.id === room), near = beside && b.rooms.find((k) => k.id === beside);
            let door = '';
            if (near) try { h.doorBetween(b, r, near); door = `, with a door from the ${near.name}`; } catch { door = ''; }
            return `a ${r.name.toLowerCase()} of ${r.area.toFixed(0)} m² is built on${door}${shut ? `; ${shut} window${shut > 1 ? 's' : ''} had to go for it` : ''}`;
        }],
        [`(?:more|let (?:in )?more|give me more) (?:light|sun|sunlight|daylight)(?: (?:in|into|to|for) (?:the )?(.+))?|(?:make )?(?:the )?(.+?) (?:is too dark|brighter|lighter|sunnier)`, (b, [, p, q]) => { const name = p || q; if (!name || /^(?:it|the house|house)$/i.test(name)) throw error('Say which room: “more light in the kitchen”'); return lighter(b, h.roomOf(b, name)); }],
        [`(?:make )?(?:all )?(?:the )?windows (bigger|larger|wider|smaller|narrower)|(?:give (?:it|me) )?(bigger|larger|wider|smaller|narrower) windows`, (b, [, p, q]) => {
            const less = /small|narrow/i.test(p || q); let n = 0;
            for (const r of b.rooms) { if (!h.glassOf(r).length) continue; if (!less) { try { if (/wide$/.test(lighter(b, r))) n++; } catch { /* that one stays */ } } else { const w = widest(r, -0.3); if (w.width < w.o.width) { b.set(w.o.id, { width: w.width }); n++; } } b.touch(); }
            if (!n) throw error('No window has room to grow');
            return `${n} windows are ${less ? 'narrower' : 'wider'}`;
        }],
        [`(?:add |put(?: in)? )?(?:an? |another |one more |more )windows?`, () => { throw error('Say in which room: “a window in the kitchen”'); }],
        [`(?:make )?(?:the )?(.+?) (?:is |to be |of |to |has )?(\\d+(?:\\.\\d+)?) ?(m|cm)? ?(?:x|by) ?(\\d+(?:\\.\\d+)?) ?(m|cm)`, (b, [, name, p, u, q, v]) => { if (/\bhouse\b|\bplot\b|garden/i.test(name)) return null; const k = (n, unit) => Number(n) * (unit === 'cm' ? 0.01 : 1), area = k(p, u || v) * k(q, v), done = h.sized(b, name, () => area); return { ...done, said: `${done.said}; ${area.toFixed(1)} m² was taken, its shape follows its walls` }; }],
        [`(?:make (?:it )?)?(?:an? )?open[- ](?:plan|kitchen)(?: living)?|(?:make )?(?:the )?kitchen open`, (b) => { const [x, y] = [h.roomOf(b, 'kitchen'), h.roomOf(b, 'living room')]; return h.opened(b, x, y); }],
        [`(?:take (?:out|away)|remove|delete|no|drop|get rid of|without) (?:the |an? )?(?!.*\\b(?:door|window|wall|opening|insulation|wheelchair|recovery|unit)\\b)(.+)`, (b, [, name]) => { const r = h.roomOf(b, name), other = b.rooms.filter((k) => k !== r && k.storey === r.storey && k.sides.some((s) => r.sides.some((t) => t.edge.wall === s.edge.wall)))[0]; throw error(`The space of the ${r.name} would stay. Join it to another room, “take out the wall between the ${r.name} and the ${other ? other.name : 'hall'}”, or use it otherwise: “the ${r.name} is a ${r.use === 'study' ? 'store room' : 'study'}”`); }],
        [`(?:move|put|bring) (?:the )?(.+?) (?:up|down)stairs`, (b, [, name]) => { const r = h.roomOf(b, name); throw error(`A room keeps its floor; two can change places: “swap the ${r.name} and …”`); }],
        [`(?:add |put(?: in)? )?(?:an? |another )door (?:in|to|for) (?:the )?(.+)`, (b, [, name]) => { const r = h.roomOf(b, name); throw error(`Say where it is to lead: “a door from the ${r.name} to the garden”`); }],
    ].map(([form, act]) => [new RegExp(`^${form}$`, 'i'), act]);
};
function boxed(b) { const ring = b.plan(0).outline, xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); return { lo: [Math.min(...xs), Math.min(...ys)], hi: [Math.max(...xs), Math.max(...ys)] }; }

// ---- Questions of the whole ----

/** An answer to what is counted or measured of the house, or null. */
export function counted(b, q) {
    const many = /^how many (.+?)(?: (?:are|does|do|is|has|have)(?: there| it| we)?(?: have| has)?)?(?: in (?:it|the house))?$/.exec(q), rooms = b.rooms.filter((r) => r.name);
    if (many) {
        const what = many[1].replace(/^(?:different )/, ''), of = (test) => rooms.filter(test), say = (list, one) => `${list.length} ${one}${list.length === 1 ? '' : 's'}${list.length ? `: ${listed(list.map((r) => r.name))}` : ''}.`;
        if (/^bedrooms?$/.test(what)) return say(of((r) => /bedroom/.test(r.use)), 'bedroom');
        if (/^(?:bath|shower) ?rooms?$|^baths?$/.test(what)) return say(of((r) => ['bath', 'ensuite'].includes(r.use)), 'bathroom');
        if (/^toilets?$|^wcs?$/.test(what)) return say(of((r) => ['bath', 'ensuite', 'wc'].includes(r.use)), 'room with a toilet').replace('toilets', 'toilet').replace(/^(\d+) room /, (_, n) => `${n} room${n === '1' ? '' : 's'} `);
        if (/^rooms?$/.test(what)) return say(rooms, 'room');
        if (/^(?:floors?|storeys?|stories|levels?)$/.test(what)) return `${b.storeys.length} floor${b.storeys.length > 1 ? 's' : ''}.`;
        if (/^doors?$/.test(what)) return `${new Set(rooms.flatMap((r) => r.openings.filter((o) => o.way).map((o) => o.id))).size} doors and openings.`;
        if (!/^windows?$|^(?:people|persons|square|m2|kwh|steps?|stairs?)/.test(what)) return null;
    }
    if (/^how (?:long|wide|deep) is (?:it|the house)|(?:size|dimensions|measurements) of the house|^how big is the plan/.test(q)) { const { lo, hi } = boxed(b); return `${(hi[0] - lo[0]).toFixed(1)} m long and ${(hi[1] - lo[1]).toFixed(1)} m deep, over its outer walls.`; }
    if (/^how (?:high|tall) (?:is|are) (?:it|the house|the rooms|the ceilings?)$/.test(q)) return `Rooms are ${b.plan(0).clear.toFixed(2)} m high; the walls go up to ${b.level(b.storeys.length).toFixed(1)} m, and the roof lies on them.`;
    return null;
}
