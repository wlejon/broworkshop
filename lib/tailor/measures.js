// lib/tailor/measures.js — a body's measures, given or worked out from a few by proportion; ease;
// and what cloths are like. Lengths are cm. The proportions and the cloths' numbers are from memory.

import { cm } from './curve.js';

// By height: [height, chest, waist, hip, head], from newborn to a grown child.
const CHILD = [[50, 36, 35, 36, 35], [56, 41, 41, 42, 38.5], [62, 43, 43, 44, 41], [68, 45, 45, 46, 43.5], [74, 47, 46.5, 48, 45.5], [80, 49, 48, 50, 47.5], [92, 53, 51, 53, 49.5], [104, 56, 53, 58, 51], [116, 60, 55, 63, 52], [128, 64, 58, 68, 53], [140, 70, 61, 75, 54], [152, 76, 65, 82, 55], [164, 84, 69, 88, 55.5]];
function byHeight(h, k) {
    const i = Math.max(1, Math.min(CHILD.length - 1, CHILD.findIndex((r) => r[0] >= h) < 0 ? CHILD.length - 1 : CHILD.findIndex((r) => r[0] >= h))), [a, b] = [CHILD[i - 1], CHILD[i]];
    return a[k] + (b[k] - a[k]) * (h - a[0]) / (b[0] - a[0]);
}

/** What each measure is, for the one who holds the tape. */
export const MEASURES = {
    height: 'from the floor to the top of the head, without shoes', chest: 'round the fullest part of the chest', waist: 'round the narrowest part of the trunk', hip: 'round the fullest part of the seat',
    neck: 'round the base of the neck', shoulder: 'from the neck to the end of one shoulder', across: 'across the back from arm to arm', back: 'from the bone at the nape down to the waist', scye: 'from the nape down to the level of the armpit',
    arm: 'from the end of the shoulder over a bent elbow to the wrist', upperArm: 'round the upper arm', wrist: 'round the wrist', head: 'round the head above the ears', hipDepth: 'from the waist down to the hip, at the side',
    rise: 'sitting, from the waist down to the chair, at the side', outseam: 'from the waist down to the floor, at the side', inseam: 'from the crotch down to the floor', thigh: 'round the thigh, close under the crotch', knee: 'round the knee', ankle: 'round the ankle', kneeHeight: 'from the floor up to the knee',
};

// [measure, what it takes, how it is worked out for a woman, a man, a child].
const RULES = [
    ['waist', 'chest', (b) => b.chest - 16, (b) => b.chest - 12, (b) => byHeight(b.height, 2)],
    ['hip', 'chest', (b) => b.chest + 8, (b) => b.chest + 2, (b) => byHeight(b.height, 3)],
    ['neck', 'chest', (b) => 0.2 * b.chest + 18.4, (b) => 0.2 * b.chest + 19.5, (b) => 0.25 * b.chest + 13],
    ['shoulder', 'chest', (b) => 0.07 * b.chest + 6, (b) => 0.06 * b.chest + 9.4, (b) => 0.075 * b.height + 0.5],
    ['across', 'chest', (b) => 0.25 * b.chest + 12.4, (b) => 0.3 * b.chest + 10, (b) => 0.3 * b.chest + 7],
    ['back', 'height', (b) => 0.245 * b.height, (b) => 0.25 * b.height, (b) => 0.23 * b.height + 0.6],
    ['scye', 'chest', (b) => 0.125 * b.chest + 10, (b) => 0.125 * b.chest + 11.7, (b) => 0.2 * b.chest + 3.4],
    ['arm', 'height', (b) => 0.35 * b.height, (b) => 0.36 * b.height, (b) => 0.37 * b.height - 1.5],
    ['upperArm', 'chest', (b) => 0.25 * b.chest + 6.5, (b) => 0.3 * b.chest + 2, (b) => 0.25 * b.chest + 3.5],
    ['wrist', 'chest', (b) => 0.1 * b.chest + 7.2, (b) => 0.1 * b.chest + 7.5, (b) => 0.07 * b.chest + 9],
    ['head', 'height', () => 56, () => 57.5, (b) => byHeight(b.height, 4)],
    ['hipDepth', 'height', (b) => 0.122 * b.height, (b) => 0.115 * b.height, (b) => 0.115 * b.height],
    ['rise', 'hip', (b) => 0.1 * b.hip + 18.3, (b) => 0.1 * b.hip + 17.5, (b) => 0.18 * b.height],
    ['outseam', 'height', (b) => 0.625 * b.height, (b) => 0.61 * b.height, (b) => 0.605 * b.height - 1],
    ['inseam', 'rise', (b) => b.outseam - b.rise, (b) => b.outseam - b.rise, (b) => b.outseam - b.rise],
    ['thigh', 'hip', (b) => 0.6 * b.hip, (b) => 0.57 * b.hip, (b) => 0.55 * b.hip + 1],
    ['knee', 'hip', (b) => 0.38 * b.hip, (b) => 0.38 * b.hip, (b) => 0.4 * b.hip + 1.5],
    ['ankle', 'hip', (b) => 0.24 * b.hip, (b) => 0.24 * b.hip, (b) => 0.26 * b.hip + 2],
    ['kneeHeight', 'height', (b) => 0.27 * b.height, (b) => 0.27 * b.height, (b) => 0.265 * b.height],
];
const KINDS = ['woman', 'man', 'child'];

/** A body: every measure is a property in cm; `from` says of each whether it was given or how it came about. */
export class Body {
    constructor({ kind = 'woman', name = '', ...given }) {
        const k = KINDS.indexOf(kind);
        if (k < 0) throw new RangeError(`tailor: a body is of the kind ${KINDS.join(', ')}, not '${kind}'`);
        for (const [n, v] of Object.entries(given)) {
            if (!MEASURES[n]) throw new RangeError(`tailor: there is no measure '${n}'; there are ${Object.keys(MEASURES).join(', ')}`);
            if (!(v > 0)) throw new TypeError(`tailor: ${n} is to be a length in cm, not ${v}`);
        }
        Object.assign(this, { kind, name, from: {}, doubts: [] });
        const set = (n, v, how) => { this[n] = v; this.from[n] = how; };
        if (kind === 'child' && !given.height && !given.chest) throw new TypeError('tailor: of a child the height is needed at the least');
        if (kind !== 'child' && !given.chest && !given.hip && !given.waist) throw new TypeError('tailor: of a grown body the chest, waist or hip is needed at the least');
        if (given.height) set('height', given.height, 'given');
        else if (kind === 'child') { const r = CHILD.reduce((a, b) => (Math.abs(b[1] - given.chest) < Math.abs(a[1] - given.chest) ? b : a)); set('height', r[0], `from the chest of ${cm(given.chest)}`); } else set('height', kind === 'man' ? 178 : 167, 'taken as the average');
        if (given.chest) set('chest', given.chest, 'given');
        else if (kind === 'child') set('chest', byHeight(this.height, 1), 'from the height');
        else set('chest', given.hip ? given.hip - (k ? 2 : 8) : given.waist + (k ? 12 : 16), `from the ${given.hip ? 'hip' : 'waist'}`);
        for (const [n, by, ...how] of RULES) {
            const guess = how[k](this);
            if (given[n]) set(n, given[n], 'given'); else set(n, +guess.toFixed(2), `from the ${by}`);
            const off = given[n] ? given[n] / guess - 1 : 0;
            if (Math.abs(off) > 0.22) this.doubts.push(`${n} is given as ${cm(given[n])} cm, and ${cm(guess)} goes with the other measures: measure again (${MEASURES[n]})`);
        }
        if (given.chest && kind === 'child' && Math.abs(given.chest / byHeight(this.height, 1) - 1) > 0.22) this.doubts.push(`a chest of ${cm(given.chest)} cm does not go with a child of ${cm(this.height)} cm: measure again`);
        if (this.inseam > this.outseam - 5) this.doubts.push(`the inside of the leg (${cm(this.inseam)} cm) is as long as the outside (${cm(this.outseam)} cm)`);
    }
    get given() { return Object.fromEntries(Object.keys(MEASURES).filter((n) => this.from[n] === 'given').map((n) => [n, this[n]])); }
    get estimated() { return Object.keys(MEASURES).filter((n) => this.from[n] !== 'given'); }
    /** The same body with some measures changed; what was estimated is estimated again. */
    with(more) { return new Body({ kind: this.kind, name: this.name, ...this.given, ...more }); }
    /** All of them in lines, estimates marked with ~. */
    describe(only = Object.keys(MEASURES)) { return only.map((n) => `  ${this.from[n] === 'given' ? ' ' : '~'} ${n} ${cm(this[n])}${this.from[n] === 'given' ? '' : ` (${this.from[n]})`}`).join('\n'); }
}
/** `body({ kind: 'woman', height: 170, chest: 92, waist: 74 })`; `body(b)` is b. */
export const body = (given) => (given instanceof Body ? given : new Body(given));

/** Common sizes: a woman's by the European number (36 to 50), a man's by his half chest (44 to 60), a child's by its height in cm. */
export function sized(kind, size) {
    if (kind === 'child') return new Body({ kind, name: `size ${size}`, height: size });
    if (kind === 'man') return new Body({ kind, name: `size ${size}`, height: 178, chest: size * 2, waist: size * 2 - 12 });
    const n = (size - 36) / 2;
    return new Body({ kind: 'woman', name: `size ${size}`, height: 168, chest: 84 + 4 * n, waist: 68 + 4 * n, hip: 92 + 4 * n });
}

/** Room round the body in cm, by how it is to sit. A knit gives, and needs less. */
export const EASE = {
    woven: { chest: { close: 7, easy: 11, loose: 18 }, waist: { close: 1.5, easy: 2, loose: 3 }, hip: { close: 4.5, easy: 7, loose: 13 }, thigh: { close: 4, easy: 8, loose: 15 }, upperArm: { close: 5, easy: 8, loose: 13 }, neck: { close: 1, easy: 1.5, loose: 2.5 } },
    knit: { chest: { close: 0, easy: 8, loose: 16 }, waist: { close: 0, easy: 1, loose: 3 }, hip: { close: 0, easy: 5, loose: 11 }, thigh: { close: 1, easy: 5, loose: 11 }, upperArm: { close: 1.5, easy: 6, loose: 11 }, neck: { close: 1, easy: 2, loose: 4 } },
};
/** The least room to breathe, sit, bend and reach in, in cloth that does not give. */
export const LEAST = { chest: 5, waist: 1, hip: 4, thigh: 3.5, knee: 4, upperArm: 4, wrist: 2, neck: 0.5, head: 0 };
export const FITS = ['close', 'easy', 'loose'];
/** For small people the same room is less in cm. */
export function easeOf(what, fit, fabric, b) {
    if (typeof fit === 'number') return fit;
    if (!FITS.includes(fit)) throw new RangeError(`tailor: a fit is ${FITS.join(', ')} or cm, not '${fit}'`);
    return EASE[fabric.knit ? 'knit' : 'woven'][what][fit] * (b.kind === 'child' ? 0.75 : 1);
}
/** The least room for a measure, less by what the cloth gives with a gentle pull (a third of its stretch). */
export const leastEase = (what, fabric, b) => (LEAST[what] || 0) * (b.kind === 'child' ? 0.75 : 1) - fabric.stretch / 100 / 3 * b[what];

// width: with its selvedges. stretch: % across at a firm pull. weight: g/m2. shrink: % along at the first wash.
// bend: how stiff it hangs, 0 (chiffon) to 1 (canvas). nap: all pieces lie one way. repeat: [across, along] of its pattern.
const cloth = (width, weight, bend, more = {}) => ({ width, weight, bend, stretch: 2, shrink: 3, knit: false, nap: false, repeat: null, color: '#6f8fa8', needle: '80 universal', ...more });
export const FABRICS = {
    'cotton poplin': cloth(145, 120, 0.35), 'cotton gingham': cloth(145, 125, 0.35, { repeat: [1.2, 1.2], color: '#b4483f' }), 'striped cotton': cloth(145, 130, 0.35, { repeat: [2.4, 0], color: '#3f6f9f' }),
    linen: cloth(140, 185, 0.45, { shrink: 6, color: '#b9a98a' }), viscose: cloth(140, 115, 0.12, { shrink: 6, color: '#4f7f74', needle: '70 universal' }), flannel: cloth(145, 170, 0.4, { shrink: 5, nap: true, color: '#8c4a45' }),
    denim: cloth(148, 330, 0.75, { shrink: 4, color: '#3a5272', needle: '100 jeans' }), twill: cloth(148, 240, 0.6, { color: '#8a7f63', needle: '90 universal' }), canvas: cloth(145, 380, 1, { shrink: 5, color: '#cfc3a6', needle: '100 jeans' }),
    corduroy: cloth(140, 270, 0.6, { nap: true, color: '#8b5e34', needle: '90 universal' }), velvet: cloth(140, 260, 0.5, { nap: true, shrink: 2, color: '#5b2f4f' }), 'wool flannel': cloth(150, 260, 0.5, { shrink: 4, color: '#5c6066' }),
    jersey: cloth(150, 180, 0.15, { knit: true, stretch: 35, shrink: 6, color: '#7a8f5a', needle: '80 jersey' }), sweatshirt: cloth(150, 280, 0.4, { knit: true, stretch: 20, shrink: 6, color: '#8f9aa3', needle: '80 jersey' }), ribbing: cloth(110, 230, 0.3, { knit: true, stretch: 70, shrink: 6, needle: '80 jersey' }),
    'curtain linen': cloth(150, 210, 0.4, { shrink: 4, color: '#d8cdb8' }), voile: cloth(150, 60, 0.08, { color: '#e8e4da', needle: '70 universal' }), interfacing: cloth(90, 60, 0.6, { shrink: 0 }), lining: cloth(140, 75, 0.15, { color: '#9a8f86', needle: '70 universal' }),
};
/** A cloth by its name, or by a name and what is different: `{ name: 'linen', width: 150 }`. */
export function fabricOf(f = 'cotton poplin') {
    const { name, ...more } = typeof f === 'string' ? { name: f } : f, known = FABRICS[name];
    if (!known && !(more.width > 0)) throw new RangeError(`tailor: there is no cloth '${name}'; there are ${Object.keys(FABRICS).join(', ')}. One of your own needs its width`);
    return { ...cloth(145, 150, 0.4), ...known, ...more, name: name || 'cloth' };
}
