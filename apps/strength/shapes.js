// apps/strength/shapes.js: parts that can be said in words, "a shelf bracket for 20 kg, 3 mm steel". Each is a few measures in
// mm, how it is usually held and loaded, and which measures may grow when it must hold more.

import { metric, numbered } from '/lib/kit/plainly.js';
import { MATERIALS, SAID } from '/lib/strength/materials.js';

export const G = 9.80665;
/** Thicknesses and widths that can be bought or are easily made, in mm. */
export const STOCK = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300];
const larger = (v, times = 4) => STOCK.filter((s) => s > 1.001 * v && s <= times * v);
const need = (ok, what) => { if (!ok) throw new Error(what); };
/** Both ends borne and kept from tipping over, but free to turn as the part bends. */
const ENDS = [{ on: '<x', along: 'yz' }, { on: '>x', along: 'yz' }];

/**
 * words      what it is called; the first one that is found counts
 * params     its measures in mm, 0 where a part is left out
 * called     the words for its measures: { long: 'deep' } takes "200 mm long" for `deep`
 * pair       what "40 by 60 mm" gives, and `thick` what "3 mm steel" gives
 * load       what it bears unless said, in N or, with `turns`, in N mm
 * material   what it is made of unless said, steel S235 where this is left out
 * plate      what its `thick` is the thickness of
 * grow       [{ name, of, by, change(params, value), values(params) }]: how it may be made to hold more; `of` is the measure
 *            that grows, and what it holds goes about with its power `by`
 * build(p)   { solid, fix: [picks, or { on: a pick, along }], on: picks that are loaded, way, axis }
 */
export const SHAPES = {
    'bracket': {
        words: /\b(?:brackets?|consoles?|shelf angles?)\b/, params: { deep: 200, high: 150, wide: 40, thick: 4, rib: 0 }, called: { long: 'deep', tall: 'high' }, pair: ['deep', 'wide', 'high'], thick: 'thick', load: 20 * G,
        about: 'held by four screws in its back, its load spread over the top', plate: 'the plate',
        grow: [
            { name: 'thicker', of: 'thick', by: 2, change: (p, thick) => ({ ...p, thick, rib: p.rib ? thick : 0 }), values: (p) => larger(p.thick), say: (v) => `${v} mm thick` },
            { name: 'with a rib', of: 'rib', by: 1, change: (p, rib) => ({ ...p, rib }), values: (p) => (p.rib ? [] : [p.thick]), say: (v) => `with a rib of ${v} mm` },
            { name: 'wider', of: 'wide', by: 1, change: (p, wide) => ({ ...p, wide }), values: (p) => larger(p.wide, 3), say: (v) => `${v} mm wide` },
        ],
        build({ deep: D, high: H, wide: W, thick: t, rib }) {
            const { cad } = bro, r = Math.max(t, 2), hole = Math.min(5.5, W / 6);
            need(t < H / 6 && t < D / 6, `A bracket ${t} mm thick must be more than ${6 * t} mm deep and high`);
            need(W >= 16, 'A bracket is 16 mm wide or more, for its screws');
            const side = cad.path([0, 0]).line([t, 0], 'foot').line([t, H - t - r], 'front').arc([t + r, H - t], { center: [t + r, H - t - r], clockwise: true }, 'bend').line([D, H - t], 'under').line([D, H], 'tip').line([0, H], 'shelf').line([0, 0], 'back').close();
            let solid = cad.extrude(side, W, { plane: 'xz', both: true, name: 'bracket' });
            if (rib) solid = solid.add(cad.extrude(cad.polygon([[t / 2, H - t / 2], [t / 2, 0.2 * H], [t, 0.2 * H], [0.8 * D, H - t], [0.8 * D, H - t / 2]]), Math.min(rib, W / 3), { plane: 'xz', both: true, name: 'rib' }));
            const y = W / 2 - Math.max(1.6 * hole, W / 8), low = Math.max(2 * hole, 0.12 * H), high = H - Math.max(t + r + 1.5 * hole, 0.2 * H);
            solid = solid.subtract(...[[-y, low], [y, low], [-y, high], [y, high]].map(([a, z]) => cad.cylinder(hole / 2, t + 2, { at: [-1, a, z], axis: 'x', name: 'screw' })));
            return { solid, fix: ['screw'], on: 'bracket:side:shelf', way: [0, 0, -1] };
        },
    },
    'shelf': {
        words: /\b(?:(?:shelf|shelves)(?! (?:brackets?|angles?|consoles?))|(?:shelf )?boards?|planks?|(?:table|work|bench|desk) ?tops?|bench(?:es)?|treads?|(?:stair )?steps?)\b/, params: { long: 800, deep: 250, thick: 18 }, called: { wide: 'deep', high: 'thick' }, pair: ['long', 'deep', 'thick'], thick: 'thick', load: 20 * G, material: 'pine',
        about: 'resting on its two ends, its load spread over it', plate: 'the shelf',
        grow: [{ name: 'thicker', of: 'thick', by: 2, change: (p, thick) => ({ ...p, thick }), values: (p) => larger(p.thick), say: (v) => `${v} mm thick` }],
        build({ long: L, deep: D, thick: t }) { return { solid: bro.cad.box(L, D, t, { name: 'shelf' }), fix: ENDS, on: 'shelf:top', way: [0, 0, -1] }; },
    },
    'beam': {
        words: /\b(?:beams?|joists?|lintels?|bars?|rails?)\b/, params: { long: 1000, wide: 40, high: 60, wall: 0 }, called: { deep: 'high', tall: 'high', thick: 'high' }, pair: ['wide', 'high', 'long'], thick: 'high', load: 100 * G,
        about: 'resting on its two ends, its load spread over the top',
        grow: [
            { name: 'higher', of: 'high', by: 2, change: (p, high) => ({ ...p, high }), values: (p) => larger(p.high, 3), say: (v) => `${v} mm high` },
            { name: 'wider', of: 'wide', by: 1, change: (p, wide) => ({ ...p, wide }), values: (p) => larger(p.wide), say: (v) => `${v} mm wide` },
            { name: 'a thicker wall', of: 'wall', by: 1, change: (p, wall) => ({ ...p, wall }), values: (p) => (p.wall ? larger(p.wall).filter((v) => 2.2 * v < Math.min(p.wide, p.high)) : []), say: (v) => `walls of ${v} mm` },
        ],
        build({ long: L, wide: W, high: H, wall: t }) {
            const { cad } = bro;
            need(!t || 2.2 * t < Math.min(W, H), `Walls of ${t} mm leave nothing hollow in ${W} by ${H} mm`);
            let solid = cad.box(L, W, H, { name: 'beam' });
            if (t) solid = solid.subtract(cad.box(L + 2, W - 2 * t, H - 2 * t, { at: [0, 0, t], name: 'inside' }));
            return { solid, fix: ENDS, on: 'beam:top', way: [0, 0, -1] };
        },
    },
    'plate': {
        words: /\b(?:plates?|panels?|sheets?)\b/, params: { long: 300, wide: 200, thick: 5 }, called: { deep: 'wide' }, pair: ['long', 'wide', 'thick'], thick: 'thick', load: 50 * G,
        about: 'held by a screw in each corner, its load spread over it',
        plate: 'the plate',
        grow: [{ name: 'thicker', of: 'thick', by: 2, change: (p, thick) => ({ ...p, thick }), values: (p) => larger(p.thick), say: (v) => `${v} mm thick` }],
        build({ long: L, wide: W, thick: t }) {
            const { cad } = bro, d = Math.min(6.5, Math.min(L, W) / 8), x = L / 2 - 2 * d, y = W / 2 - 2 * d;
            const solid = cad.box(L, W, t, { name: 'plate' }).subtract(...[[-x, -y], [x, -y], [x, y], [-x, y]].map((at) => cad.cylinder(d / 2, t + 2, { at: [...at, -1], name: 'screw' })));
            return { solid, fix: ['screw'], on: 'plate:top', way: [0, 0, -1] };
        },
    },
    'lever': {
        words: /\b(?:levers?|links?|arms?|lugs?|crank arms?)\b/, params: { long: 120, wide: 30, thick: 8, eye: 10 }, called: { high: 'wide', deep: 'wide', across: 'eye' }, pair: ['long', 'wide', 'thick'], thick: 'thick', load: 500,
        about: 'held at one eye, a pin pulling across it in the other', plate: 'the lever',
        grow: [
            { name: 'thicker', of: 'thick', by: 1, change: (p, thick) => ({ ...p, thick }), values: (p) => larger(p.thick), say: (v) => `${v} mm thick` },
            { name: 'wider', of: 'wide', by: 2, change: (p, wide) => ({ ...p, wide }), values: (p) => larger(p.wide, 3), say: (v) => `${v} mm wide` },
        ],
        build({ long: L, wide: W, thick: t, eye }) {
            const { cad } = bro;
            need(eye < 0.75 * W, `An eye of ${eye} mm leaves too little of ${W} mm`);
            const pin = (x, name) => cad.cylinder(eye / 2, t + 2, { at: [x, 0, -1], name });
            return { solid: cad.extrude(cad.slot(L, W / 2), t, { name: 'lever' }).subtract(pin(-L / 2, 'root'), pin(L / 2, 'eye')), fix: ['root'], on: 'eye', way: [0, -1, 0] };
        },
    },
    'post': {
        words: /\b(?:posts?|legs?|columns?|pillars?|struts?|tubes?|pipes?)\b/, params: { long: 700, across: 30, wall: 2 }, called: { high: 'long', tall: 'long', wide: 'across', thick: 'across' }, pair: ['across', 'wall', 'long'], thick: 'wall', load: 100 * G,
        about: 'held at its foot, free at the top, where its load presses down',
        grow: [
            { name: 'thicker across', of: 'across', by: 2, change: (p, across) => ({ ...p, across }), values: (p) => larger(p.across), say: (v) => `${v} mm across` },
            { name: 'a thicker wall', of: 'wall', by: 1, change: (p, wall) => ({ ...p, wall }), values: (p) => (p.wall ? larger(p.wall).filter((v) => 2.2 * v < p.across) : []), say: (v) => `a wall of ${v} mm` },
        ],
        build({ long: L, across: d, wall: t }) {
            const { cad } = bro;
            need(!t || 2.2 * t < d, `A wall of ${t} mm leaves nothing hollow in ${d} mm`);
            const ring = t ? cad.circle(d / 2).with(cad.circle(d / 2 - t)) : cad.circle(d / 2);
            return { solid: cad.extrude(ring, L, { name: 'post' }), fix: ['post:bottom'], on: 'post:top', way: [0, 0, -1] };
        },
    },
    'square post': {
        words: /\bsquare (?:\w+ )?(?:posts?|legs?|columns?|pillars?|struts?|tubes?)\b/, params: { long: 700, wide: 40, deep: 40, wall: 2 }, called: { high: 'long', tall: 'long', thick: 'wide', across: 'wide' }, pair: ['wide', 'deep', 'long'], thick: 'wide', load: 100 * G,
        about: 'held at its foot, free at the top, where its load presses down',
        grow: [
            { name: 'thicker', of: 'wide', by: 3, change: (p, wide) => ({ ...p, wide, deep: +((p.deep * wide) / p.wide).toFixed(1) }), values: (p) => larger(p.wide), say: (v) => `${v} mm wide` },
            { name: 'a thicker wall', of: 'wall', by: 1, change: (p, wall) => ({ ...p, wall }), values: (p) => (p.wall ? larger(p.wall).filter((v) => 2.2 * v < Math.min(p.wide, p.deep)) : []), say: (v) => `a wall of ${v} mm` },
        ],
        build({ long: L, wide: W, deep: D, wall: t }) {
            const { cad } = bro;
            need(!t || 2.2 * t < Math.min(W, D), `A wall of ${t} mm leaves nothing hollow in ${W} by ${D} mm`);
            let solid = cad.box(W, D, L, { name: 'post' });
            if (t) solid = solid.subtract(cad.box(W - 2 * t, D - 2 * t, L + 2, { at: [0, 0, -1], name: 'inside' }));
            return { solid, fix: ['post:bottom'], on: 'post:top', way: [0, 0, -1] };
        },
    },
    'shaft': {
        words: /\b(?:shafts?|axles?|spindles?)\b/, params: { long: 200, across: 20 }, called: { thick: 'across', wide: 'across', high: 'long' }, pair: ['across', 'long'], thick: 'across', load: 50000, turns: true,
        about: 'held at one end and turned at the other',
        grow: [{ name: 'thicker', of: 'across', by: 3, change: (p, across) => ({ ...p, across }), values: (p) => larger(p.across, 3), say: (v) => `${v} mm across` }],
        build({ long: L, across: d }) { return { solid: bro.cad.cylinder(d / 2, L, { name: 'shaft' }), fix: ['shaft:bottom'], on: 'shaft:top', way: [0, 0, 1], axis: { origin: [0, 0, 0], axis: 'z' } }; },
    },
};
const N = String.raw`(\d+(?:\.\d+)?)`, UNIT = String.raw`(mm|cm|m|millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?)\b`;
const mm = (n, unit) => +(Number(n) * (/^(?:mm|milli)/.test(unit) ? 1 : /^(?:cm|centi)/.test(unit) ? 10 : 1000)).toFixed(6);
const LOAD = new RegExp(`${N} ?(kg|kilos?|kilograms?|t|tonnes?|kn ?m|nm|n m|newton ?met(?:er|re)s?|kn|n|newtons?)\\b`);
const MEASURES = ['long', 'deep', 'high', 'tall', 'wide', 'thick', 'across'];
export const NOUNS = { length: 'long', height: 'high', width: 'wide', depth: 'deep', thickness: 'thick', diameter: 'across' };
/** What is not made hollow, nor of sheet, unless that is said. */
export const isWood = (material) => !!(MATERIALS[material] && MATERIALS[material].creep);
const shapeNamed = (t) => { const at = Object.entries(SHAPES).map(([shape, s]) => ({ shape, m: s.words.exec(t) })).filter((k) => k.m).sort((a, b) => a.m.index - b.m.index)[0]; return at ? at.shape : null; };

/** In small letters, with figures, metres and kilograms. */
export const plain = (text) => metric(numbered(text.trim().toLowerCase().replace(/[−–]/g, '-').replace(/×/g, 'x').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ')), { of: ['length', 'mass'] });

/** What sawn timber measures that is sold by inches, in mm. */
const SAWN = { 1: 19, 2: 38, 3: 64, 4: 89, 6: 140, 8: 184, 10: 235, 12: 286 };
/** "a 2x4" as the beam or post that it is: { text, took }; `took` says what was made of it. */
export function sawn(text) {
    const m = /(?<![\d.])(1|2|4|6) ?(?:x|by) ?(2|3|4|6|8|10|12)s?(?! ?(?:x|by|mm|cm|m|in|inch|inches|feet|foot|ft|"|')\b)(?![\d.]|["'])(?: (lumber|timber|studs?))?/.exec(text);
    if (!m) return { text, took: '' };
    const size = `${SAWN[m[1]]} by ${SAWN[m[2]]} mm`, rest = `${text.slice(0, m.index)}${text.slice(m.index + m[0].length)}`, shape = shapeNamed(rest), pine = materialIn(rest) ? '' : ' pine';
    return { text: `${text.slice(0, m.index)}${size}${pine}${shape ? '' : ' beam'}${text.slice(m.index + m[0].length)}`, took: `A ${m[1]}x${m[2]} is ${SAWN[m[1]]} by ${SAWN[m[2]]} mm${pine ? ' of pine' : ''}${shape && shape !== 'beam' ? '' : ', taken standing on edge'}.` };
}

/** An amount in words: { force (N) } or { torque (N mm) } with `text`, what it was; null where there is none. */
export function amountIn(text) {
    const m = LOAD.exec(plain(text));
    if (!m) return null;
    const n = Number(m[1]), u = m[2];
    if (/^(?:nm|n m|newton ?met)/.test(u)) return { torque: n * 1000, text: m[0], at: m.index };
    if (/^kn ?m/.test(u)) return { torque: n * 1e6, text: m[0], at: m.index };
    return { force: n * (/^k(?:g|i)/.test(u) ? G : /^t/.test(u) ? 1000 * G : /^kn/.test(u) ? 1000 : 1), text: m[0], at: m.index };
}
/** The material that is named, as MATERIALS has it, or null. */
export function materialIn(text) { const t = ` ${plain(text).replace(/-/g, ' ')} `, found = SAID.find(([said]) => new RegExp(`[^\\w]${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\w]`).test(t)); return found ? found[1] : null; }

/** Measures of a shape that a text gives, by the shape's own names; what is left of the text in `rest`. */
export function measuresIn(text, shape) {
    const known = SHAPES[shape], out = {}, own = (word) => (word in known.params ? word : known.called[word]);
    // "a length of 1 m" and "1 m in length" are 1 m long.
    let t = plain(text).replace(new RegExp(`(?:with )?(?:an? |the |its )?(${Object.keys(NOUNS).join('|')}) (?:of |is |= ?)?${N} ?${UNIT}`, 'g'), (_, noun, n, u) => `${n} ${u} ${NOUNS[noun]}`).replace(new RegExp(`${N} ?${UNIT} in (${Object.keys(NOUNS).join('|')})\\b`, 'g'), (_, n, u, noun) => `${n} ${u} ${NOUNS[noun]}`);
    const take = (re, act) => { t = t.replace(re, (...m) => (act(m) === false ? m[0] : ' ')); };
    /** What "a 1 m shelf" gives: of its first measure, its thickness and its width across, the one that is usually about so much. */
    const likely = (v) => [...new Set([known.thick, Object.keys(known.params)[0], ...('across' in known.params ? ['across'] : [])])].reduce((a, k) => (Math.abs(Math.log(v / known.params[k])) < Math.abs(Math.log(v / known.params[a])) ? k : a));
    take(new RegExp(`(?:with )?walls? (?:of )?${N} ?${UNIT}(?: thick)?|${N} ?${UNIT} walls?`, 'g'), ([, a, u, b, v]) => { if (!('wall' in known.params)) return false; out.wall = mm(a || b, u || v); return true; });
    take(/\bsolid\b/g, () => { if (!('wall' in known.params)) return false; out.wall = 0; return true; });
    take(/\b(?:hollow)\b/g, () => { if (!('wall' in known.params)) return false; if (out.wall === undefined) out.wall = known.params.wall || 3; return true; });
    take(new RegExp(`(?:with )?an? (?:${N} ?${UNIT} )?rib(?: of ${N} ?${UNIT})?`, 'g'), ([, a, u, b, v]) => { if (!('rib' in known.params)) return false; out.rib = a || b ? mm(a || b, u || v) : true; return true; });
    take(/\b(?:without a|no) rib\b/g, () => { if (!('rib' in known.params)) return false; out.rib = 0; return true; });
    take(new RegExp(`${N}(?: ?${UNIT})? ?(?:x|by) ?${N}(?: ?${UNIT})?(?: ?(?:x|by) ?${N})? ?${UNIT}`, 'g'), ([, a, , b, , c, u]) => { [a, b, c].forEach((v, i) => { if (v !== undefined && known.pair[i]) out[known.pair[i]] = mm(v, u); }); return true; });
    take(new RegExp(`${N} ?${UNIT}(?: ?(${MEASURES.join('|')}|in diameter|eyes?)\\b)?`, 'g'), ([, n, u, word]) => {
        const name = !word ? likely(mm(n, u)) : /^in d/.test(word) ? own('across') : /^eye/.test(word) ? own('eye') : own(word);
        if (!name) return false;
        out[name] = mm(n, u);
        return true;
    });
    for (const [k, v] of Object.entries(out)) if (v !== true && !(v > 0) && !['wall', 'rib'].includes(k)) throw new Error(`A ${shape} cannot be ${v} mm ${k}`);
    return { out, rest: t };
}

/** A part in words: { shape, params, material, load, said }, or null where no shape is named. `said` is what was taken for granted. */
export function shapeIn(text) {
    const t = plain(text), material = materialIn(t), amount = amountIn(t), bare = amount ? t.replace(amount.text, ' ') : t;
    let shape = shapeNamed(t);
    if (!shape) return null;
    // A leg of 40 by 40 mm is a square one, a tube of 40 by 2 mm is not.
    if (shape === 'post') { const { out } = measuresIn(bare, 'square post'); if (out.wide && out.deep && Math.min(out.wide, out.deep) > 0.45 * Math.max(out.wide, out.deep)) shape = 'square post'; }
    const known = SHAPES[shape], { out } = measuresIn(bare, shape);
    if (shape === 'square post' && out.wide && !out.deep) out.deep = out.wide;
    if (known.params.wall && out.wall === undefined && isWood(material || known.material)) out.wall = 0;
    const params = { ...known.params, ...out };
    if (params.rib === true) params.rib = params.thick;
    if (amount && !!amount.torque !== !!known.turns) throw new Error(known.turns ? 'A shaft is turned: say by how much, as "50 Nm"' : `A ${shape} bears a weight or a force, as "20 kg" or "500 N"`);
    const guessed = Object.keys(known.params).filter((k) => !(k in out) && params[k]).map((k) => `${sayMeasure(k, params[k])}`), books = !amount && shape === 'shelf' && /\bbooks?\b/.test(t) ? 0.03 * params.long : 0;
    if (!material) guessed.push(`of ${known.material || 'steel S235'}`);
    if (!amount) guessed.push(books ? `bearing ${Math.round(books)} kg, as books weigh some 30 kg a metre` : `bearing ${known.turns ? '50 Nm' : `${+(known.load / G).toFixed(0)} kg`}`);
    return { shape, params, material: material || known.material || 'S235', load: amount ? amount.torque || amount.force : books ? Math.round(books) * G : known.load, guessed };
}

const FURTHER = { longer: ['long', 1], shorter: ['long', -1], higher: ['high', 1], taller: ['high', 1], lower: ['high', -1], wider: ['wide', 1], broader: ['wide', 1], narrower: ['wide', -1], slimmer: ['wide', -1], deeper: ['deep', 1], shallower: ['deep', -1], thicker: ['thick', 1], thinner: ['thick', -1] };
/**
 * What "longer", "5 cm wider", "twice as thick" or "half the length" makes of a part's measures: only those that change, or
 * null. Without a number a thickness goes to the next one that can be bought, all else a quarter further; "a bit" is a tenth.
 */
export function relative(text, shape, params) {
    const t = plain(text), known = SHAPES[shape], own = (w) => (w in known.params ? w : known.called[w]), nouns = Object.keys(NOUNS).join('|'), words = MEASURES.join('|');
    let name = null, way = 1, by = null, times = null;
    const more = new RegExp(`(?:${N} ?${UNIT} )?\\b(${Object.keys(FURTHER).join('|')})\\b(?: by ${N} ?${UNIT})?`).exec(t), fold = new RegExp(`\\b(twice|double|half|(\\d+(?:\\.\\d+)?) times)(?: (?:as|the|its))? (${words}|${nouns})\\b`).exec(t), verb = new RegExp(`\\b(double|halve|triple|increase|reduce|decrease) (?:the |its )?(${nouns})(?: by ${N} ?${UNIT})?`).exec(t);
    if (fold) { name = NOUNS[fold[3]] || fold[3]; times = fold[2] ? Number(fold[2]) : fold[1] === 'half' ? 0.5 : 2; }
    else if (verb) { name = NOUNS[verb[2]]; way = /^(?:red|dec)/.test(verb[1]) ? -1 : 1; if (/^(?:double|halve|triple)$/.test(verb[1])) times = { double: 2, halve: 0.5, triple: 3 }[verb[1]]; else if (verb[3]) by = mm(verb[3], verb[4]); }
    else if (more) { [name, way] = FURTHER[more[3]]; const n = more[1] || more[4]; if (n) by = mm(n, more[2] || more[5]); else { const x = new RegExp(`(?:(twice)|${N} times) (?:as )?${more[3]}`).exec(t); if (x) times = x[1] ? 2 : Number(x[2]); } }
    else return null;
    // "Shorter" of what stands is less high.
    const key = own(name), was = key && params[key];
    if (!was) return key || !name ? null : { none: name };
    const step = /\b(?:a (?:little )?bit|a little|slightly|a touch)\b/.test(t) ? 0.1 : /\b(?:much|a lot|far)\b/.test(t) ? 0.5 : 0.25, thin = was < 60 && key !== 'long' && key !== 'deep' && key !== 'high', next = STOCK.filter((v) => (way > 0 ? v > 1.001 * was : v < 0.999 * was));
    const v = times ? was * times : by ? was + way * by : thin && next.length ? (way > 0 ? next[0] : next[next.length - 1]) : +(was * (1 + way * step)).toPrecision(3);
    if (!(v > 0)) throw new Error(`It is ${sayMeasure(key, was)}; ${by} mm less leaves nothing`);
    return { params: { [key]: +v.toFixed(2), ...(shape === 'square post' && key === 'wide' && params.deep === was ? { deep: +v.toFixed(2) } : {}) } };
}
export const sayMeasure = (name, v) => (name === 'wall' ? `walls of ${v} mm` : name === 'rib' ? `a rib of ${v} mm` : name === 'eye' ? `eyes of ${v} mm` : `${v} mm ${name}`);
/** "bracket, 200 mm deep, 150 mm high, 40 mm wide, 3 mm thick" */
export const sayShape = ({ shape, params }) => [shape, ...Object.entries(params).filter(([, v]) => v).map(([k, v]) => sayMeasure(k, v))].join(', ');

/** Stronger materials of the same kind, the nearest first. */
export const STRONGER = { 'S235': ['S355', '42CrMo4'], 'S355': ['42CrMo4'], 'C45': ['42CrMo4'], 'aluminium 6061-T6': ['aluminium 7075-T6'], 'grey iron GJL-250': ['ductile iron GJS-400'], 'ABS': ['polycarbonate'], 'PLA': ['polycarbonate'], 'PETG': ['polycarbonate'], 'PA12': ['polycarbonate'], 'pine': ['oak'], 'MDF': ['plywood'], 'chipboard': ['plywood'] };
export const MATERIAL_NAMES = Object.keys(MATERIALS);
/** A solid as a source (sources.js); one whose edges are not exact goes as its mesh. */
export function sourceOf(solid) { if (solid.exact) return { kind: 'step', text: bro.cad.encode(solid, 'step') }; const m = solid.mesh(); return { kind: 'mesh', positions: Float64Array.from(m.positions), indices: Uint32Array.from(m.indices) }; }
