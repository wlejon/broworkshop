// lib/strength/words.js — how a part is held and loaded, read from words:
//
//   read('steel, held at the two bolt holes, 500 N down on the shelf', features(part))
//     // { fixes, loads, material, understood: ['held: the 9 mm hole at ...', ...], ignored: [] }
//
// `fixes` and `loads` are what the solvers take: faces by their numbers, mm, N, N/mm2, N mm.
//
// Pieces are parted by commas, semicolons, full stops and "and". A piece with a
// force, pressure or torque is a load, one with "held", "bolted", "welded" ... a
// support, and one with neither goes on with the piece before. Places are:
//   holes, by number ("two", "both"), size ("8 mm", "M8") and where they are ("upper");
//   the shelf (the largest face that looks up), top, bottom, left, right, front, back;
//   the end (the flat face furthest from what is held); "the tip of the shelf", "the middle of ...";
//   a boss or shaft; a name given in bro.cad, as "mount"; "face 7", by its number.
// Directions are down, up, "to the left", forwards, "along -x", or push and pull,
// which go into and out of a flat face. What cannot be read is an error that lists
// what the part has; words that were passed over are in `ignored`.

import { along, dot, minus } from "./features.js";
import { SAID } from "./materials.js";

const fail = (message) => { throw new RangeError(`strength: ${message}`); };

const COUNT = { one: 1, two: 2, both: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const FORCE = { n: 1, newton: 1, newtons: 1, kn: 1e3, kgf: 9.80665, kg: 9.80665, kgs: 9.80665, kilo: 9.80665, kilos: 9.80665, kilogram: 9.80665, kilograms: 9.80665, tonne: 9806.65, tonnes: 9806.65, lb: 4.4482216, lbs: 4.4482216, lbf: 4.4482216, pound: 4.4482216, pounds: 4.4482216 };
const PRESSURE = { pa: 1e-6, kpa: 1e-3, mpa: 1, bar: 0.1, psi: 6.894757e-3, 'n/mm2': 1, 'n/m2': 1e-6 };
const TORQUE = [[/^n ?mm$/, 1], [/^kn ?m$/, 1e6], [/^(ft[ -]?lbf?|lbf?[ -]?ft)$/, 1355.8179], [/^n[ ·*]?m$|^newton ?met(er|re)s?$/, 1000]];
const NUMBER = '(\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)';
const HOLD = /\b(held|hold|holds|fixed|clamped|gripped|anchored|glued|welded|mounted|attached|secured|supported|constrained|bolted|screwed|riveted|pinned)\b( (down|up|in place|firmly|rigidly))?/;
const REST = /\b(rests?|resting|stands?|standing|sits?|sitting|lies|lying|slides?|sliding)\b/;
const ADJECTIVES = { top: 'up', upper: 'up', topmost: 'up', highest: 'up', bottom: 'down', lower: 'down', lowest: 'down', left: 'left', right: 'right', front: 'front', back: 'back', rear: 'back' };
const IGNORE = new Set('a an the at on in by to of its it it\'s from with over across onto upon against is are be being as part parts body bracket piece plate arm beam bar block thing component face faces surface surfaces side sides end ends load loads force forces weight weighing applied applying acting acts hanging hangs hung carries carrying carry bears spread evenly there this that these those each per every all pressure torque moment twist twisting turning and which where placed put pushes pushing pushed push presses pressing pressed press pulls pulling pulled pull only just total i want made material resting sitting standing box mass directly'.split(' '));

/** One piece of the text, from which what is understood is taken out. */
class Piece {
    constructor(text) { this.text = text; this.left = ` ${text} `; }
    take(re) { const m = re.exec(this.left); if (m) this.left = `${this.left.slice(0, m.index)} ${this.left.slice(m.index + m[0].length)}`; return m; }
    has(re) { return re.test(this.left); }
    get spare() { return this.left.split(/\s+/).map((w) => w.replace(/^[^\w+-]+|[^\w]+$/g, '')).filter((w) => w && !IGNORE.has(w)); }
}

const NOUN = /\b(holes?|bores?|shelf|seat|ledge|platform|ends?|tips?|faces?|sides?|edges?|surfaces?)\b/;

/** `loaded` false: the words need name no load; `held` false: nor what holds the part. */
export function read(text, f, { loaded = true, held: wanted = true } = {}) {
    if (typeof text !== 'string' || !text.trim()) fail('words are wanted, as "held at the two bolt holes, 500 N down on the shelf"');
    const clean = text.toLowerCase().replace(/[−–]/g, '-').replace(/²/g, '2').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/([a-z])-(?=[a-z])/g, '$1 ');
    const pieces = clean.split(/\s*;\s*|,\s+|\.\s+|\.$|\n+|\s+(?:and|while|plus)\s+/).map((s) => s.trim()).filter(Boolean).map((s) => new Piece(s));
    const out = { fixes: [], loads: [], material: null, understood: [], ignored: [] }, said = [];
    const what = (p) => `"${p.text}"`;

    // First what each piece is about.
    let before = null;
    for (const p of pieces) {
        if (p.has(/\b(not|no|without|except|unless|never)\b/)) fail(`${what(p)} says what is not so, which is not read; say what is held and what loads it`);
        for (const name of SAID) {
            if (f.list.some((g) => g.tags.some((t) => t.split(':').includes(name[0])))) continue;
            if (p.take(new RegExp(`\\b((it is |it's )?(made )?(out )?(of|from|in) )?${name[0].replace(/ /g, '[- ]+')}\\b`))) { if (out.material && out.material !== name[1]) fail(`both ${out.material} and ${name[1]} are named; one material is wanted`); out.material = name[1]; break; }
        }
        if (p.take(/\b(under |with |from )?(its |their |the )?(own|self) weight\b|\b(under |with )?gravity\b/)) { out.loads.push({ kind: 'gravity', g: f.way.down.map((v) => v * 9.80665), name: 'its own weight' }); out.understood.push('loaded by its own weight, down'); if (!p.spare.length) continue; }
        const torque = p.take(new RegExp(`${NUMBER} ?(kn ?m|n ?mm|n[ ·*]?m|newton ?met(?:er|re)s?|ft[ -]?lbf?|lbf?[ -]?ft)\\b(?!2)`)), pressure = !torque && p.take(new RegExp(`${NUMBER} ?(pa|kpa|mpa|bar|psi|n/mm2|n/m2)\\b`)), force = !torque && !pressure && p.take(new RegExp(`${NUMBER} ?(${Object.keys(FORCE).join('|')})\\b(?! ?/)`));
        const amount = torque || pressure || force;
        if (amount) {
            const n = +amount[1], u = amount[2];
            p.kind = 'load'; p.load = torque ? { kind: 'torque', size: n * TORQUE.find(([re]) => re.test(u))[1] } : pressure ? { kind: 'pressure', size: n * PRESSURE[u] } : { kind: 'force', size: n * FORCE[u], weight: /^(k(g|i)|tonne)/.test(u) || p.has(/\bweigh(t|ing|s)?\b/) };
            p.amount = `${amount[1]} ${{ n: 'N', kn: 'kN', pa: 'Pa', kpa: 'kPa', mpa: 'MPa', nm: 'Nm', 'n m': 'Nm' }[u] || u}`;
            if (p.has(new RegExp(`${NUMBER} ?(${Object.keys(FORCE).join('|')}|pa|kpa|mpa)\\b`))) fail(`${what(p)} has more than one load; part them with a comma`);
        } else if (p.has(HOLD) || p.has(REST)) { const h = p.take(HOLD); p.kind = 'hold'; p.firm = !!h; p.bolted = !!h && /bolted|screwed|riveted|pinned/.test(h[1]); if (!h) p.take(REST); p.take(/\b(to|against|on|onto) (a|the) (wall|table|floor|ground|frame|ceiling|post|bench)\b/); } else if (!p.spare.length) continue;
        else if (before) { p.kind = before.kind; p.firm = before.firm; p.bolted = before.bolted; p.load = before.load; p.amount = before.amount; p.from = before; } else fail(`${what(p)} says neither how the part is held nor what loads it`);
        said.push(p); before = p;
    }
    // "the left and right ends": the first borrows the noun of the second.
    for (let k = said.length - 2; k >= 0; k--) if (said[k + 1].from === said[k] && !said[k].has(NOUN)) { const n = NOUN.exec(said[k + 1].left); if (n && said[k].has(/\b(top|upper|bottom|lower|left|right|front|back|rear|large|small|largest|smallest|big|\d+ ?mm)\b/)) said[k].left += `${n[0]} `; }

    for (const p of said.filter((q) => q.kind === 'hold')) {
        const spots = place(p, f, null);
        for (const s of spots) {
            const h = { name: s.label, faces: s.faces, where: s.where, mask: [1, 1, 1], slide: !p.firm, area: s.area, center: s.center };
            if (!p.firm) { const n = s.normal, k = n ? [0, 1, 2].find((q) => Math.abs(n[q]) > 0.999) : undefined; if (k === undefined) fail(`${what(p)}: ${s.label} is not a flat face square to x, y or z, so it cannot only rest there; say "held"`); h.mask = [0, 1, 2].map((q) => (q === k ? 1 : 0)); }
            out.fixes.push(h); out.understood.push(`${p.firm ? 'held' : 'resting, free to slide'}: ${s.label}`);
        }
        out.ignored.push(...p.spare);
    }
    if (wanted && !out.fixes.length) fail(`nothing says how the part is held, as "held at the bottom". It has: ${listed(f)}`);
    const firm = out.fixes.filter((h) => !h.slide), held = out.fixes.length ? middleOf(firm.length ? firm : out.fixes) : null;
    // A load on two places is one load, spread over both.
    const start = (q) => { while (q.from) q = q.from; return q; };
    for (const p of said.filter((q) => q.kind === 'load' && !q.from)) {
        const own = said.filter((q) => start(q) === p), each = own.map((q) => q.take(/\b(on )?(each|per|every|apiece)( one)?\b/)).some(Boolean), way = own.map((q) => heading(q, f)).find((w) => w.vector || w.into) || {}, spots = own.flatMap((q) => place(q, f, held)), n = spots.reduce((a, s) => a + s.count, 0), label = spots.map((s) => s.label).join(' and '), at = { ...region(spots), name: label, amount: p.amount, center: middleOf(spots) };
        if (p.load.kind === 'force') {
            let v = way.vector;
            if (!v && way.into) { if (spots.some((s) => !s.normal)) fail(`${what(p)}: ${label} is not flat, so say which way the force goes: down, up, to the left, along -x`); v = spots[0].normal.map((q) => q * way.into); if (spots.some((s) => dot(s.normal, spots[0].normal) < 0.999)) fail(`${what(p)}: the faces look different ways; give each its own load`); }
            if (!v && p.load.weight) v = f.way.down;
            if (!v) fail(`${what(p)} does not say which way the force goes: down, up, to the left, forwards, along -x, push or pull`);
            const size = p.load.size * (each ? n : 1);
            out.loads.push({ kind: 'force', force: v.map((q) => q * size), ...at });
            out.understood.push(`${p.amount}${each && n > 1 ? ` on each of ${n}` : ''} ${named(v, f)}, spread over ${label}`);
        } else if (p.load.kind === 'pressure') { out.loads.push({ kind: 'pressure', pressure: p.load.size * (way.into === 1 ? -1 : 1), ...at }); out.understood.push(`${p.amount} ${way.into === 1 ? 'pulling out of' : 'pressing on'} ${label}`); } else {
            const axis = way.vector || spots[0].axis || spots[0].normal;
            if (!axis) fail(`${what(p)} does not say about which axis it turns, as "about z"`);
            for (const s of spots) out.loads.push({ kind: 'torque', torque: p.load.size * (each ? 1 : s.count / n), axis: { origin: s.center, dir: axis }, ...region([s]), name: s.label, amount: p.amount, center: s.center });
            out.understood.push(`${p.amount} turning ${label} about ${named(axis, f)}, right-handed`);
        }
        out.ignored.push(...own.flatMap((q) => q.spare));
    }
    if (loaded && !out.loads.length) fail(`nothing loads the part; say it as "500 N down on the shelf" or "its own weight". It has: ${listed(f)}`);
    out.ignored = [...new Set(out.ignored)];
    return out;
}

const listed = (f) => f.listing;
/** Several places as one for the solvers: { faces, where(place, face) }. */
const region = (spots) => ({ faces: [...new Set(spots.flatMap((s) => s.faces))], where: spots.some((s) => s.where) ? (q, id) => spots.some((s) => s.faces.includes(id) && (!s.where || s.where(q))) : null });
function middleOf(spots) { const c = [0, 0, 0]; let a = 0; for (const s of spots) { a += s.area; for (let k = 0; k < 3; k++) c[k] += s.area * s.center[k]; } return c.map((v) => v / a); }
/** A direction as a person says it. */
export function named(v, f) { const l = Math.hypot(...v), w = Object.keys(f.way).find((k) => dot(v, f.way[k]) > 0.999 * l), a = [0, 1, 2].find((k) => Math.abs(v[k]) > 0.999 * l), axis = a === undefined ? null : `${v[a] < 0 ? '-' : '+'}${'xyz'[a]}`; return axis ? `${{ up: 'up', down: 'down', left: 'to the left', right: 'to the right', front: 'to the front', back: 'to the back' }[w]} (${axis})` : `along (${v.map((q) => +(q / l).toFixed(3)).join(', ')})`; }

/** Which way: { vector } or { into: -1 | 1 }, into the face or out of it. */
function heading(p, f) {
    const axis = p.take(/\b(?:in|along|about|around|toward|towards) (?:the )?([+-]|minus |plus )?([xyz])\b( axis| direction)?/) || p.take(/(?:^| )([+-])([xyz])\b/);
    if (axis) { const s = /-|minus/.test(axis[1] || '') ? -1 : 1; return { vector: [0, 1, 2].map((k) => ('xyz'[k] === axis[2] ? s : 0)) }; }
    const w = p.take(/\b(straight |vertically |pointing )?(down|downwards?|up|upwards?)\b/);
    if (w) return { vector: w[2].startsWith('down') ? f.way.down : f.way.up };
    const s = p.take(/\b(?:to|towards?) (?:the )?(left|right|front|back|rear)\b/) || p.take(/\b(leftwards?|rightwards?|forwards?|backwards?)\b/) || p.take(/^\s*(left|right|front|back)(?= (on|at)\b)/);
    if (s) return { vector: f.way[/^l/.test(s[1]) ? 'left' : /^ri/.test(s[1]) ? 'right' : /^f/.test(s[1]) ? 'front' : 'back'] };
    if (p.has(/\bsideways?\b/)) fail(`"${p.text}": sideways may be to the left or to the right; say which`);
    if (p.take(/\b(pull\w*|tug\w*|outwards?|suction)\b/)) return { into: 1 };
    if (p.take(/\b(push\w*|press(es|ed|ing)?|inwards?|squeez\w*)\b/)) return { into: -1 };
    return {};
}

/** The places a piece names: [{ label, faces, triangles, where, area, center, normal, axis, count }]. */
function place(p, f, held) {
    const none = (why) => fail(`"${p.text}": ${why}. The part has: ${listed(f)}`), flats = f.list.filter((g) => g.kind === 'flat');
    const spot = (faces, label, more = {}) => { const area = faces.reduce((a, g) => a + g.area, 0), n = faces[0].kind === 'flat' && faces.every((g) => g.kind === 'flat' && dot(g.normal, faces[0].normal) > 0.999) ? faces[0].normal : null; return { label, faces: faces.map((g) => g.id), triangles: new Set(faces.flatMap((g) => g.triangles)), where: null, area, center: middleOf(faces), normal: n, axis: null, count: 1, ...more }; };
    const furthest = (way) => { const looking = flats.filter((g) => dot(g.normal, f.way[way]) > 0.99); if (!looking.length) return null; const m = looking.reduce((a, g) => Math.max(a, dot(g.center, f.way[way])), -Infinity), of = looking.filter((g) => dot(g.center, f.way[way]) > m - 0.01 * f.span); return spot(of, of.length > 1 ? `${of.length} faces at the ${{ up: 'top', down: 'bottom' }[way] || way}` : of[0].label); };

    const part = p.take(/\b(?:(?:free|far|outer|very) )?(end|tip|edge|outer half|middle|cent(?:er|re)) of (?=(?:the )?\w)/);
    const cut = (s) => {
        if (!part) return s;
        const middle = /middle|cent/.test(part[1]), from = middle ? s.center : held;
        if (!from) none(`"${part[0].trim()}" is told from where the part is held; name a whole face to hold it by`);
        const X = f.surface.positions, T = f.surface.indices, P = [...s.triangles].flatMap((t) => [0, 1, 2].map((k) => [0, 1, 2].map((c) => X[3 * T[3 * t + k] + c]))), n = s.normal || [0, 0, 0];
        // Along the face, away from what is held; the share that is left is by length.
        let d = minus(s.center, from); d = along(d, n, -dot(d, n));
        if (middle || Math.hypot(...d) < 1e-6 * f.span) { const r = Math.max(...[0, 1, 2].map((c) => Math.max(...P.map((q) => q[c])) - Math.min(...P.map((q) => q[c])))) / 5; if (!middle) none(`which end of ${s.label} is meant cannot be told; name a face`); return { ...s, label: `the middle of ${s.label}`, where: (q) => Math.hypot(...minus(q, s.center)) < r }; }
        const k = [0, 1, 2].reduce((a, b) => (Math.abs(d[b]) > Math.abs(d[a]) ? b : a)), g = Math.sign(d[k]), v = P.map((q) => g * q[k]), a = Math.min(...v), b = Math.max(...v), share = part[1] === 'outer half' ? 0.5 : 0.25;
        return { ...s, label: `the outer ${share === 0.5 ? 'half' : 'quarter'} of ${s.label}`, where: (q) => g * q[k] > b - share * (b - a) };
    };

    const byNumber = p.take(/\bfaces? (?:number |no\.? )?(\d+)\b/);
    if (byNumber) { const g = f.list.find((q) => q.id === +byNumber[1]); if (!g) none(`there is no face ${byNumber[1]}`); return [cut(spot([g], `${g.label} [face ${g.id}]`))]; }

    // Names given in bro.cad: the tags that hold most of the words.
    let own = f.list;
    const common = new Set([...Object.keys(ADJECTIVES), 'side', 'end', 'edge', 'face', 'hole', 'body', 'rest', 'inside', 'shelf', 'seat', 'ledge', 'platform', 'tray', 'step', 'extrude']), tagged = new Set(f.list.flatMap((g) => g.tags.flatMap((t) => t.toLowerCase().split(/[:\s_-]+/)))), words = p.left.split(/[^\w]+/).filter((w) => w.length > 1 && /[a-z]/.test(w)).filter((w) => tagged.has(w) || tagged.has(w.replace(/s$/, ''))).map((w) => (tagged.has(w) ? w : w.replace(/s$/, ''))), mine = words.filter((w) => !common.has(w));
    if (mine.length) {
        const score = (g) => Math.max(0, ...g.tags.map((t) => { const q = t.toLowerCase().split(/[:\s_-]+/); return mine.every((w) => q.includes(w)) ? 1 + words.filter((w) => q.includes(w)).length : 0; })), best = f.list.reduce((a, g) => Math.max(a, score(g)), 0);
        if (!best) none(`no face is named ${mine.map((w) => `"${w}"`).join(' and ')} together`);
        own = f.list.filter((g) => score(g) === best);
        for (const w of words) p.take(new RegExp(`\\b${w}s?\\b`));
        const holes = f.holes.filter((h) => h.faces.some((g) => own.includes(g)));
        if (!p.has(/\b(holes?|bores?)\b/) || !holes.length) { p.take(/\b(holes?|bores?)\b/); return [cut(spot(own, own.length === 1 ? own[0].label : `"${words.join(' ')}" (${own.length} faces)`))]; }
    }

    const many = p.take(/\b(holes|bores)\b/), single = !many && p.take(/\b(hole|bore)\b/);
    if (many || single || (p.bolted && f.holes.length && !p.has(/\b(top|bottom|left|right|front|back|rear|base|foot|underside|shelf|seat|end|tip|boss|shaft)\b/))) {
        let holes = f.holes.filter((h) => own === f.list || h.faces.some((g) => own.includes(g)));
        if (!holes.length) none('it has no holes');
        const width = p.take(new RegExp(`${NUMBER} ?(mm|cm)( (diameter|wide|across))?\\b`)), thread = !width && p.take(/\bm(\d+)\b/), bolts = p.take(/\b(bolt|screw|mounting|fixing|rivet)\b/) || p.bolted;
        if (width) holes = holes.filter((h) => Math.abs((2 * h.radius) / (+width[1] * (width[2] === 'cm' ? 10 : 1)) - 1) < 0.08);
        if (thread) holes = holes.filter((h) => 2 * h.radius > 0.82 * +thread[1] && 2 * h.radius < 1.25 * +thread[1]);
        if (!holes.length) none(`no hole is ${(width || thread)[0].trim()} across`);
        const size = p.take(/\b(large|larger|largest|big|bigger|biggest|small|smaller|smallest)\b/);
        if (size) { const r = holes.map((h) => h.radius), m = /^(l|b)/.test(size[1]) ? Math.max(...r) : Math.min(...r); holes = holes.filter((h) => Math.abs(h.radius / m - 1) < 0.03); }
        const digits = p.take(/\b(\d+)\b/), word = p.take(/\b(one|two|both|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/), n = digits ? +digits[1] : word ? COUNT[word[1]] : single ? 1 : 0;
        for (let a; (a = p.take(/\b(top|topmost|upper|highest|bottom|lower|lowest|left|right|front|back|rear)\b/));) {
            const d = f.way[ADJECTIVES[a[1]]], s = holes.map((h) => dot(h.center, d)), lo = Math.min(...s), hi = Math.max(...s);
            if (hi - lo < 0.02 * f.span && holes.length > 1) none(`the holes do not lie apart that way, so "${a[1]}" picks none`);
            // As many as were said, where a gap sets them off; the half on that side otherwise.
            const order = s.slice().sort((q, w) => w - q);
            if (n && n < holes.length && order[n - 1] - order[n] > 0.02 * f.span) holes = holes.filter((h, i) => s[i] >= order[n - 1]);
            else holes = holes.filter((h, i) => (/most|est$/.test(a[1]) ? s[i] > hi - 0.02 * f.span : s[i] >= (lo + hi) / 2));
        }
        // Of several sizes, bolts have the one that there are as many of as was said, or most of.
        if ((n && holes.length !== n) || (!n && bolts)) {
            const alike = [];
            for (const h of holes) { const g = alike.find((q) => Math.abs(q[0].radius / h.radius - 1) < 0.03); if (g) g.push(h); else alike.push([h]); }
            const most = Math.max(...alike.map((g) => g.length)), fit = alike.filter((g) => (n ? g.length === n : g.length === most));
            if (n && fit.length !== 1) none(`${n === 1 ? 'one hole is meant' : `${n} holes are meant`}, and ${holes.length} fit; say which by where they are or by their size`);
            if (fit.length === 1) holes = fit[0];
        }
        return holes.map((h) => cut(spot(h.faces, h.label, { axis: h.axis, center: h.center, normal: null })));
    }
    if (p.take(/\b(boss|bosses|shaft|spindle|journal|peg|stud)\b/)) { if (!f.bosses.length) none('nothing round stands out of it'); if (f.bosses.length > 1) none('more than one round stands out; name one by its face'); const h = f.bosses[0]; return [cut(spot(h.faces, h.label, { axis: h.axis, center: h.center, normal: null }))]; }
    const shelf = p.take(/\b(top of the |top )?(shelf|seat|ledge|platform|tray|step)( top)?\b/);
    if (shelf) { const looking = flats.filter((g) => dot(g.normal, f.way.up) > 0.99), called = looking.filter((g) => g.tags.some((t) => t.toLowerCase().split(/[:\s_-]+/).includes(shelf[2]))), up = (called.length ? called : looking).sort((a, b) => b.area - a.area); if (!up.length) none('no flat face looks up'); if (up.length > 1 && up[1].area > 0.9 * up[0].area) none('two faces that look up are as large as each other; name one by its number'); return [cut(spot([up[0]], up[0].label))]; }
    const side = p.take(/\b(top|topmost|upper|highest|bottom|lower|lowest|left|right|front|back|rear|base|foot|feet|underside)\b/);
    if (side) { const way = ADJECTIVES[side[1]] || 'down', s = furthest(way); if (!s) none(`no flat face looks ${{ up: 'up', down: 'down' }[way] || `to the ${way}`}`); return [cut(s)]; }
    // ("The end of the bracket" is the end, where no face is named bracket.)
    if (p.take(/\b(free |far |other |outer |one )?(end|tip)\b/) || (part && /end|tip/.test(part[1]))) {
        const k = [0, 1, 2].reduce((a, b) => (f.sides[b] > f.sides[a] ? b : a)), far = (g) => (held ? Math.hypot(...minus(g.center, held)) : -g.center[k]), pool = held ? flats : flats.filter((g) => Math.abs(g.normal[k]) > 0.99), best = pool.reduce((a, g) => (!a || far(g) > far(a) ? g : a), null);
        if (!best) none('no flat face is at an end of it');
        return [spot([best], best.label)];
    }
    return none(p.spare.length ? `${p.spare.map((w) => `"${w}"`).join(', ')} is no place that was found` : 'it does not say where');
}
