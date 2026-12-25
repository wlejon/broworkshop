// words.js: a garden changed by a sentence: "a terrace of 20 m2 to the south, a hedge along the street". Each part of it
// is about one thing; what is known of it is taken out, and a word that is left over is refused, not passed over.

import { areaOf, boxOf, centroidOf, dist, edgesOf, left, sub, unit } from '../plane.js';
import { COMPASS } from '../model.js';
import { flowering, harmful, MONTHS, shopping } from './buy.js';
import { FENCES, Grounds, layGarden, nameOf } from './grounds.js';
import { windowShade } from './light.js';
import { FLOWERS, HEDGES, plantOf, TREES } from './plants.js';

export const GARDEN_EXAMPLES = ['a garden', 'a terrace of 20 m2 to the south', 'a hedge along the street', 'an apple tree', 'a path from the front door to the street', 'a bed along the terrace with lavender', 'a rain garden', 'a fence round the garden', 'the ground falls 3 % to the south', 'the plot is 18 by 30 m', 'take out the hedge', 'the terrace bigger'];
const SIDE = '(north-east|north-west|south-east|south-west|north|south|east|west|street|garden|back|front|neighbou?rs?)', NUM = String.raw`(\d+(?:[.,]\d+)?)`, num = (t) => Number(t.replace(',', '.')), words = (o) => Object.keys(o).map((k) => k.toLowerCase()).sort((a, b) => b.length - a.length).join('|');
const TREE = new RegExp(`\\b(${words(TREES)}|amelanchier|linden|maple)\\b`, 'i'), NOUNS = [
    ['rain', /\b(?:rain[- ]?garden|swale|soakaway)s?\b/i], ['terrace', /\b(?:terrace|patio|deck)\b/i], ['drive', /\bdrive(?:way)?\b/i], ['hedge', /\bhedges?\b/i], ['fence', /\bfences?\b/i],
    ['bed', /\b(?:flower[- ]?)?(?:beds?|borders?)\b|\bflowers\b|\bperennials\b/i], ['path', /\b(?:foot)?paths?\b/i], ['plot', /\bplot\b/i], ['slope', /\b(?:ground|land|garden|plot|site)\b.*\b(?:slopes?|falls?|level|flat)\b|^(?:a )?slope\b/i], ['soil', /\b(?:sandy?|loamy?|clay) (?:soil|ground)\b|\bsoil\b/i], ['tree', /\btrees?\b/i],
];
const HOUSE = /\b(?:windows?|walls?|roof|stairs?)\b|\bdoor between\b|^(?:open|join|divide|split|swap|move the wall)\b/i, WHOLE = /^(?:please )?(?:plan|lay out|lay|design|make|plant|add|give (?:it|us|me))? ?(?:me |us )?(?:a|the)? ?(?:whole )?garden(?: round (?:the house|it))?$/i;
const COUNT = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const error = (says) => new Error(says), upper = (s) => s[0].toUpperCase() + s.slice(1);

/** What a part of a sentence is about, or null when it is not of the garden. */
function aboutOf(part) {
    if (WHOLE.test(part)) return 'whole';
    if (HOUSE.test(part) && !NOUNS[0][1].test(part)) return null;
    // "A bed along the terrace" is about the bed: what is named after "along", "from" and the like only says where.
    const head = part.replace(/\b(?:along|by|beside|before|near|next to|from|round|around|behind|with|to|at|in front of|between)\b.*$/i, '');
    for (const text of [part, head]) if (/\b(?:slopes?|falls?)\b|\blevel\b/i.test(text) && NOUNS[8][1].test(text)) return 'slope';
    const found = NOUNS.find(([, re]) => re.test(head)) || (TREE.test(head) && !/\bhedge\b/i.test(head) ? ['tree'] : null);
    return found ? found[0] : null;
}
/** Whether a sentence is about the garden. */
export const ofGarden = (sentence) => { const [first] = partsOf(sentence); return !!first && aboutOf(first) !== null; };
function partsOf(sentence) { return String(sentence).trim().replace(/[.!]+$/, '').split(/\s*(?:;|,(?!\d))\s*(?:and )?|\s+and (?=(?:an?|the|one|two|three|four|five|six|no|take|remove|plant|put|add|move)\s)/i).filter(Boolean); }

/** Takes what it knows out of a text and says what is left. */
class Part {
    constructor(text) { this.rest = ` ${text.replace(/m²|sqm/gi, 'm2')} `; }
    take(re) { const m = re.exec(this.rest); if (m) this.rest = `${this.rest.slice(0, m.index)} ${this.rest.slice(m.index + m[0].length)}`; return m; }
    side() { const m = this.take(/\b(?:all )?(?:a)?round(?: (?:the )?(?:plot|garden|house|it))?\b/i) || this.take(new RegExp(`\\b(?:(?:to|on|in|at|along|towards?|facing|off) )?(?:the )?${SIDE}(?: side)?(?: of the (?:house|plot|garden))?\\b`, 'i')); if (!m) return null; const w = (m[1] || 'around').toLowerCase(); return { back: 'garden', front: 'street' }[w] || (/^neighb/.test(w) ? 'neighbours' : w); }
    area() { const m = this.take(new RegExp(`\\b(?:of |with )?${NUM} ?m2\\b`, 'i')); return m ? num(m[1]) : undefined; }
    long(word) { const m = this.take(new RegExp(`\\b(?:of |to |by )?${NUM} ?(m|cm)\\b(?: ${word})?`, 'i')); return m ? num(m[1]) * (m[2].toLowerCase() === 'cm' ? 0.01 : 1) : undefined; }
    check() { const left_ = this.rest.replace(/\b(?:an?|the|of|and|with|in|to|on|at|by|for|some|please|it|is|are|make|put|plant|add|give|i|we|want|me|us|there|be|has|have|new|another|one|more|along|high|tall|wide|garden|house|that)\b|[-'"]/gi, ' ').trim(); if (left_) throw error(`I do not know what "${left_.replace(/\s+/g, ' ')}" is to mean in the garden. What can be said: ${GARDEN_EXAMPLES.slice(1, 8).map((e) => `"${e}"`).join(', ')}`); }
}
const madeOf = (p) => { const m = p.take(/\b(?:of )?(stone|slabs?|paving|brick|gravel|wooden|wood|timber|decking)\b/i); return m ? { stone: 'slabs', slab: 'slabs', slabs: 'slabs', paving: 'slabs', brick: 'brick', gravel: 'gravel' }[m[1].toLowerCase()] || 'deck' : undefined; };
function plantsIn(p) { const out = []; for (const n of Object.keys(FLOWERS)) { const w = n.toLowerCase().replace(/’/g, "['’]?"); if (p.take(new RegExp(`\\b${w}(?:e?s)?\\b`, 'i'))) out.push(n); } for (const w of ['fern', 'grasse', 'geranium', 'salvia', 'iris', 'hellebore', 'anemone']) if (p.take(new RegExp(`\\b${w}(?:e?s)?\\b`, 'i'))) { const q = plantOf(w === 'grasse' ? 'grass' : w, 'flower'); if (q) out.push(q.name); } return out; }

const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
// The things somebody means by a noun and what stands with it.
function meant(g, kind, p) {
    const make = kind === 'tree' ? p.take(TREE) : kind === 'hedge' ? p.take(new RegExp(`\\b(${words(HEDGES).replace(/ hedge/g, '')})\\b`, 'i')) : null, every = p.take(/\ball\b/i), side = p.side(), of = { drive: 'path' }[kind] || kind;
    let list = g.of(of);
    if (make) list = list.filter((t) => t.plant.toLowerCase().startsWith((plantOf(make[1], kind) || { name: make[1] }).name.toLowerCase()));
    if (kind === 'drive') list = list.filter((t) => t.width > 2.2);
    if (side && list.some((t) => t.side !== undefined)) { const on = g.sides(side); list = list.filter((t) => on.includes(t.side)); } else if (side && COMPASS[side] !== undefined && list.length > 1) { const d = g.towards(side), c = boxOf(g.plot).middle, far = (t) => { const q = sub(t.at || centroidOf(t.ring || t.line), c); return q[0] * d[0] + q[1] * d[1]; }; list = [list.reduce((a, b) => (far(b) > far(a) ? b : a))]; }
    if (!list.length) throw error(`There is no ${kind === 'rain' ? 'rain garden' : make ? make[1] : kind} there`);
    return { list, every };
}

// What each part does, giving words for it.
function act(building, part, options) {
    const about = aboutOf(part), g = new Grounds(building), p = new Part(part);
    if (about === 'whole') { const { lost } = layGarden(building); return `a garden is laid out${lost.length ? `; there was no room for ${lost.join('; ')}` : ''}`; }
    if (!about) throw error(`"${part}" is not about the garden`);
    const gone = p.take(/^ *(?:take (?:out|away)|remove|no|without|cut down)\b/i), shift = p.take(/^ *(?:move|shift)\b/i), again = /\breplant|plant .*\banew\b/i.test(part), more = p.take(/\b(bigger|larger|wider|smaller|narrower|higher|taller|lower)\b/i);
    if (about === 'slope') {
        p.take(/\b(?:slopes?|falls?|sloping|down)\b/i); p.take(/\bdown\b/i); p.take(/\b(?:ground|land|garden|plot|site)\b/i);
        if (p.take(/\b(?:level|flat)\b/i)) { p.check(); g.slope(0); return 'the ground is level'; }
        const share = p.take(new RegExp(`\\b(?:by )?${NUM} ?(?:%|percent|per cent)`, 'i')), drop = share ? undefined : p.long('x?'), to = p.side() || 'garden', deep = boxOf(g.plot).size[1], by = share ? num(share[1]) / 100 : drop !== undefined ? drop / deep : 0.04;
        p.check();
        if (by > 0.35) throw error('Ground that falls by more than 35 cm to a metre wants an engineer, not this');
        g.slope(by, to);
        // What has a level of its own follows the land.
        for (const t of g.of('rain')) g.set(t.id, { level: Math.round((Math.min(...t.ring.map((q) => g.natural(q))) - t.depth) * 100) / 100 });
        const { cut, fill } = g.earth;
        return `the ground falls by ${(by * 100).toFixed(0)} cm to a metre ${to === 'garden' ? 'away from the street' : `to the ${to}`}; ${Math.round(cut)} m³ of earth are dug away about the house and ${Math.round(fill)} put`;
    }
    if (about === 'plot') {
        const m = p.take(new RegExp(`\\b(?:of )?${NUM} ?m? ?(?:by|x|×) ?${NUM} ?m?\\b`, 'i'));
        if (!m) throw error('Say how large the plot is: "the plot is 18 by 30 m"');
        p.take(/\bplot\b/i); p.check();
        const [w, d] = [num(m[1]), num(m[2])], { lo, hi, middle, size } = boxOf(g.houses[0]);
        if (w < size[0] + 1 || d < size[1] + 3) throw error(`The house is ${size[0].toFixed(1)} by ${size[1].toFixed(1)} m: it does not fit on ${w} by ${d} m`);
        const front = Math.min(5, (d - size[1]) / 3), up = g.data.street === 2, y0 = up ? hi[1] + front - d : lo[1] - front, x0 = middle[0] - w / 2;
        g.data.plot = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + d], [x0, y0 + d]].map((q) => q.map((v) => Math.round(v * 100) / 100));
        g.changed();
        // Hedges and fences go along the new edge.
        for (const t of g.things.filter((o) => o.side !== undefined)) { const [a, b] = edgesOf(g.plot)[t.side], u = unit(sub(b, a)), n = left(u), off = t.kind === 'hedge' ? 0.45 : 0.05; t.line = [[a, 1], [b, -1]].map(([q, k]) => q.map((v, i) => Math.round((v + u[i] * off * k + n[i] * off) * 100) / 100)); }
        const out = g.things.filter((t) => t.kind !== 'path' && t.side === undefined && g.clash(t.id) === 'the edge of the plot').map(nameOf);
        return `the plot is ${w} by ${d} m${out.length ? `; the ${listed(out)} now lie${out.length > 1 ? '' : 's'} over its edge` : ''}`;
    }
    if (about === 'soil') { const m = p.take(/\b(sand|loam|clay)y?\b/i); if (!m) throw error('Say what the soil is: sandy, loamy or clay soil'); p.take(/\b(?:soil|ground)\b/i); p.check(); g.data.soil = m[1].toLowerCase(); for (const t of g.of('rain')) { g.remove(t.id); g.rainGarden({ depth: t.depth }); } return `the soil is ${g.data.soil}${g.of('rain').length ? '; the rain garden is made as large as that wants' : ''}`; }
    if (again) { const beds = [...g.of('bed'), ...g.of('rain')]; if (!beds.length) throw error('There is no bed yet'); for (const t of beds) g.replant(t.id); return 'the beds are planted anew, for the light they have'; }

    const noun = NOUNS.find(([k]) => k === about);
    if (gone || shift || more) {
        const by = shift ? p.long('x?') ?? 1 : 0, to = shift ? p.side() : null;
        if (noun) p.take(noun[1]);
        const area = more ? p.area() : undefined, high = more ? p.long('x?') : undefined, { list, every } = meant(g, about, p), some = gone && (every || /s\b/.test((noun && noun[1].exec(part) || [''])[0]) || about === 'hedge' || about === 'fence') ? list : [list[list.length - 1]], [t] = some;
        p.take(/\btrees?\b/i); p.check();
        if (gone) { for (const o of some) g.remove(o.id); return `${some.length > 1 ? `${some.length} of them are` : `the ${nameOf(t)} is`} taken out`; }
        if (shift) { if (!to) throw error(`Say where to: "move the ${nameOf(t)} 2 m to the west"`); const d = g.towards(to); g.shift(t.id, d.map((v) => v * by)); const word = g.clash(t.id); if (word) throw error(`The ${nameOf(t)} would lie on ${word}`); if (t.kind === 'rain') g.set(t.id, { level: Math.round((Math.min(...t.ring.map((q) => g.natural(q))) - t.depth) * 100) / 100 }); return `the ${nameOf(t)} is moved ${by} m to the ${to}`; }
        const up = /bigg|larg|wider|high|tall/i.test(more[1]);
        if (t.height !== undefined) { const h = high !== undefined ? t.height + (up ? high : -high) : t.height * (up ? 1.25 : 0.8), [lo, hi] = t.kind === 'hedge' ? HEDGES[t.plant].heights : [0.6, 2.4], to_ = Math.round(Math.max(lo, Math.min(hi, h)) * 10) / 10; for (const o of list) g.set(o.id, { height: to_ }); return `the ${nameOf(t)} is ${to_.toFixed(1)} m high`; }
        if (t.kind === 'path') { const w = Math.max(0.6, Math.round((t.width + (up ? 0.3 : -0.3)) * 10) / 10); g.set(t.id, { width: w }); return `the path is ${w.toFixed(1)} m wide`; }
        if (!t.ring) throw error(`A ${nameOf(t)} grows as it will; take another tree`);
        return grown(g, t, area !== undefined ? areaOf(t.ring) + (up ? area : -area) : areaOf(t.ring) * (up ? 1.3 : 0.75));
    }

    switch (about) {
        case 'terrace': {
            const wood = /\bdeck\b/i.test(part), old = /^ *(?:make )?the\b/i.test(part) && g.of('terrace')[0], area = p.area(), paving = madeOf(p) || (wood ? 'deck' : undefined);
            p.take(noun[1]);
            const room = roomIn(building, p), side = p.side();
            p.take(/\b(?:before|off|outside|in front of|next to|beside)\b/i); p.check();
            if (old && !side && !room) { if (paving) g.set(old.id, { paving }); return area ? grown(g, old, area) : `the terrace is of ${paving}`; }
            const t = g.terrace({ area, side: side && side !== 'around' ? side : undefined, room, paving }), has = areaOf(t.ring);
            return `there is ${g.tell(t)}${area && has < area - 0.5 ? `; for ${area} m2 there is no room` : ''}`;
        }
        case 'path': case 'drive': {
            p.take(noun[1]);
            const wide = p.long('wide'), paving = madeOf(p), PLACE = '(front door|garden door|garage|street|garden|terrace|rain garden|bed|tree)', from = p.take(new RegExp(`\\bfrom (?:the )?${PLACE}\\b`, 'i')), to = p.take(new RegExp(`\\bto (?:the )?${PLACE}\\b`, 'i')), drive = about === 'drive', a = from ? from[1].toLowerCase() : drive ? 'garage' : to && /front door/i.test(to[1]) ? 'street' : 'front door';
            p.check();
            const t = g.path({ from: a, to: to ? to[1].toLowerCase() : 'street', width: wide || (drive ? 3 : 1.2), paving });
            return `there is ${g.tell(t)}, from the ${a} to the ${to ? to[1].toLowerCase() : 'street'}`;
        }
        case 'hedge': {
            const m = p.take(new RegExp(`\\b(${words(HEDGES).replace(/ hedge/g, '')}|box|boxwood|cherry laurel)\\b`, 'i'));
            p.take(noun[1]);
            const height = p.long('(?:high|tall)'), side = p.side() || 'around'; p.check();
            const list = g.hedge({ side, plant: m ? m[1] : undefined, height });
            return `there is ${list.length > 1 ? `a ${list[0].plant} on ${list.length} sides, kept at ${list[0].height.toFixed(1)} m` : g.tell(list[0])}`;
        }
        case 'fence': {
            const m = p.take(/\b(boards?|wooden|wood|pickets?|wire)\b/i), make = m ? FENCES.find((f) => f.startsWith(m[1].toLowerCase().replace(/s$/, ''))) || 'boards' : 'boards';
            p.take(noun[1]);
            const height = p.long('(?:high|tall)'), side = p.side() || 'around'; p.check();
            const list = g.fence({ side, make, height });
            return `there is ${list.length > 1 ? `a fence of ${make} on ${list.length} sides, ${list[0].height.toFixed(1)} m high` : g.tell(list[0])}`;
        }
        case 'tree': {
            const n = p.take(/^ *(?:(?:please )?(?:plant|put|add) )?(an?|one|two|three|four|five|six|\d+)\b/i), count = n ? COUNT[n[1].toLowerCase()] || Number(n[1]) : 1, m = p.take(TREE);
            p.take(/\b(?:trees?|small|fruit)\b/i); p.take(/\btrees?\b/i); if (!m && /\bfruit\b/i.test(part)) p.plant = 'apple';
            const side = p.side(); p.check();
            if (count > 12) throw error('Say at most twelve trees at a time');
            const list = Array.from({ length: count }, () => g.tree({ plant: m ? m[1] : p.plant, side: side && side !== 'around' ? side : undefined }));
            return count > 1 ? `there are ${count} trees more: ${list[0].plant}` : `there is ${g.tell(list[0])}`;
        }
        case 'bed': {
            const area = p.area(), include = plantsIn(p), at = p.take(/\b(?:along|by|beside|round|next to|at|before) (?:the )?(house|terrace|path|rain garden)\b/i);
            p.take(noun[1]);
            const side = at ? at[1].toLowerCase() : p.side() || (g.of('terrace').length ? 'terrace' : 'house'); p.check();
            const t = g.bed({ along: side, area, include });
            return `there is ${g.tell(t)}`;
        }
        default: {
            const area = p.area(), deep = p.long('deep'); p.take(noun[1]); p.take(/\b(?:from |for )?(?:the )?roof\b/i); p.check();
            for (const t of g.of('rain')) g.remove(t.id);
            const t = g.rainGarden({ area, depth: deep });
            return `there is ${g.tell(t)}; it takes the rain of ${g.roof.toFixed(0)} m² of roof`;
        }
    }
}
function roomIn(building, p) { for (const r of building.plan(0).rooms) { const m = r.name && p.take(new RegExp(`\\b(?:the )?${r.name.toLowerCase().replace(/[^a-z0-9 ]/g, '.')}\\b`, 'i')); if (m) return r.id; } return undefined; }
// Larger or smaller about the edge it has at the house or its back.
function grown(g, t, area) {
    if (!(area >= 1)) throw error('It would be nothing');
    const [a, b, c, d] = t.ring, old = t.ring, w = dist(a, b), l = dist(b, c), was = areaOf(old), name = nameOf(t);
    for (let k = area / was, i = 0; i < 40; i++, k += (1 - k) * 0.08) {
        const s = Math.sqrt(k), u = unit(sub(b, a)), v = unit(sub(d, a)), more = (w * s - w) / 2, at = (x, y) => [0, 1].map((q) => Math.round((a[q] + u[q] * x + v[q] * y) * 100) / 100);
        g.set(t.id, { ring: [at(-more, 0), at(w + more, 0), at(w + more, l * s), at(-more, l * s)] });
        if (!g.clash(t.id)) return `the ${name} has ${areaOf(g.need(t.id).ring).toFixed(1)} m² instead of ${was.toFixed(1)}${i ? '; further it does not go' : ''}`;
    }
    g.set(t.id, { ring: old });
    throw error(`There is no room for a larger ${name}`);
}

/** Does what a sentence says of the garden and gives words for it, or null when it is about something else. A part that cannot be done throws; do it on a copy. */
export function sayGarden(building, sentence, options = {}) {
    if (!ofGarden(sentence)) return null;
    return partsOf(sentence).map((part) => act(building, part, options)).join('; ');
}

/** The answer to a question about the garden, or null. */
export function askGarden(building, question) {
    const q = question.toLowerCase().replace(/[?.!]+$/, '').trim();
    if (!/\b(?:garden|buy|flowers?|bloom|trees?|plants?|poison\w*|terrace|hedge|lawn|plot|rain|shade)\b/.test(q) || /\b(?:wrong|faults?|findings?|problems?)\b/.test(q)) return null;
    const g = Grounds.of(building);
    if (!g) return 'There is no garden yet. Say: a garden.';
    const month = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b`, 'i').test(q)) + 1;
    if (/poison|harm|child/.test(q)) { const l = harmful(g); return l.length ? `Harmful when eaten: ${listed(l)}.` : 'Nothing in it is known to be harmful when eaten, of the plants here.'; }
    if (/buy|cost|price/.test(q)) { const { rows, total } = shopping(g); return `${rows.map((r) => `${r.what}${r.more ? ` (${r.more})` : ''}: ${`${r.count} ${r.unit}`.trim()}`).join('\n')}\nAbout ${Math.round(total / 100) * 100} EUR without anybody's work. The prices are rounded guesses.`; }
    if (/shade|sun/.test(q)) { const list = windowShade(g, { year: 20, month: month || 6 }).filter((w) => w.by && w.clear - w.left > 0.4); return list.length ? `On 21 ${MONTHS[(month || 6) - 1]}, after 20 years: ${list.map((w) => `${w.by} takes ${(w.clear - w.left).toFixed(1)} of ${w.clear.toFixed(1)} hours from a window of ${w.room}`).join('; ')}.` : `On 21 ${MONTHS[(month || 6) - 1]} nothing in the garden takes the sun from a window, not after 20 years either.`; }
    if (/flower|bloom/.test(q)) { const { list, bare } = flowering(g), on = month ? list.filter((p) => p.months.includes(month)) : list; return month ? (on.length ? `In ${MONTHS[month - 1]}: ${listed(on.map((p) => p.plant))}.` : `Nothing flowers in ${MONTHS[month - 1]}.`) : `${list.map((p) => `${upper(p.plant)}: ${MONTHS[p.months[0] - 1]} to ${MONTHS[p.months[p.months.length - 1] - 1]}`).join('\n')}${bare.length ? `\nNothing flowers in ${listed(bare.map((m) => MONTHS[m - 1]))}.` : ''}`; }
    return g.describe();
}
