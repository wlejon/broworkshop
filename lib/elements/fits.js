// lib/elements/fits.js — sizes with tolerances by ISO 286, how two of them fit, what a press fit
// holds, and what the tolerances of several parts come to together.

import { materialOf } from '../strength/materials.js';
import { above, answer, mm, three } from './say.js';

const TO = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
// How wide each grade is, in thousandths of a mm, for sizes up to those of TO.
const GRADES = {
    3: [2, 2.5, 2.5, 3, 4, 4, 5, 6, 8, 10, 12, 13, 15], 4: [3, 4, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20], 5: [4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 23, 25, 27],
    6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36, 40], 7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57, 63], 8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89, 97],
    9: [25, 30, 36, 43, 52, 62, 74, 87, 100, 115, 130, 140, 155], 10: [40, 48, 58, 70, 84, 100, 120, 140, 160, 185, 210, 230, 250], 11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360, 400],
    12: [100, 120, 150, 180, 210, 250, 300, 350, 400, 460, 520, 570, 630], 13: [140, 180, 220, 270, 330, 390, 460, 540, 630, 720, 810, 890, 970],
};
// How far a shaft's nearer limit is from the size: under it for d to h, over it from k on.
const UNDER = { d: [20, 30, 40, 50, 65, 80, 100, 120, 145, 170, 190, 210, 230], e: [14, 20, 25, 32, 40, 50, 60, 72, 85, 100, 110, 125, 135], f: [6, 10, 13, 16, 20, 25, 30, 36, 43, 50, 56, 62, 68], g: [2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 17, 18, 20], h: TO.map(() => 0) };
const OVER = { k: [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5], m: [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21, 23], n: [4, 8, 10, 12, 15, 17, 20, 23, 27, 31, 34, 37, 40], p: [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62, 68] };
// The tight ones go in smaller steps of the size.
const FINE = [3, 6, 10, 18, 24, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400, 450, 500];
const TIGHT = {
    r: [10, 15, 19, 23, 28, 28, 34, 34, 41, 43, 51, 54, 63, 65, 68, 77, 80, 84, 94, 98, 108, 114, 126, 132],
    s: [14, 19, 23, 28, 35, 35, 43, 43, 53, 59, 71, 79, 92, 100, 108, 122, 130, 140, 158, 170, 190, 208, 232, 252],
    u: [18, 23, 28, 33, 41, 48, 60, 70, 87, 102, 124, 144, 170, 190, 210, 236, 258, 284, 315, 350, 390, 435, 490, 540],
};

/**
 * The limits of a size with a class, 'H7' for a hole or 'g6' for a shaft: { size, class, hole,
 * lower, upper (from the size, mm), min, max, middle, width }. Sizes to 500 mm, d to h, js,
 * k to u, grades 3 to 13.
 */
export function limits(size, name) {
    const m = /^([a-z]{1,2})(\d{1,2})$/i.exec(String(name)), i = TO.findIndex((t) => size <= t);
    if (!m || !GRADES[m[2]]) throw new RangeError(`elements.limits: '${name}' is not a class such as 'H7' or 'g6'`);
    if (!(size > 0) || i < 0) throw new RangeError(`elements.limits: sizes go to 500 mm, and not ${size}`);
    const letter = m[1].toLowerCase(), hole = m[1] !== letter, grade = Number(m[2]), wide = GRADES[grade][i];
    if (m[1] !== letter && m[1] !== m[1].toUpperCase()) throw new RangeError(`elements.limits: '${name}' is a hole in capitals or a shaft in small letters`);
    let lower, upper;
    if (letter === 'js') { lower = -wide / 2; upper = wide / 2; } else if (UNDER[letter]) [lower, upper] = hole ? [UNDER[letter][i], UNDER[letter][i] + wide] : [-UNDER[letter][i] - wide, -UNDER[letter][i]];
    else {
        const from = OVER[letter] ? OVER[letter][i] : TIGHT[letter] ? TIGHT[letter][FINE.findIndex((t) => size <= t)] : null;
        if (from === null) throw new RangeError(`elements.limits: the letters known are ${[...Object.keys(UNDER), 'js', ...Object.keys(OVER), ...Object.keys(TIGHT)].join(', ')}, not '${m[1]}'`);
        if (!hole) { lower = letter === 'k' && (grade < 4 || grade > 7) ? 0 : from; upper = lower + wide; } else {
            // A hole of the finer grades is made so that H7/p6 and P7/h6 fit alike.
            const fine = size > 3 && grade <= ('kmn'.includes(letter) ? 8 : 7) && grade > 3 ? wide - GRADES[grade - 1][i] : 0;
            upper = grade > 8 && (letter === 'k' || (letter === 'n' && size > 3)) ? 0 : fine - from;
            if (letter === 'm' && grade === 6 && size > 250 && size <= 315) upper = -9;
            lower = upper - wide;
        }
    }
    [lower, upper] = [lower / 1000, upper / 1000];
    return { size, class: String(name), hole, lower, upper, min: size + lower, max: size + upper, middle: size + (lower + upper) / 2, width: wide / 1000 };
}

/** What a hole and a shaft of one size do together: { hole, shaft, least, most (room between them in mm, below 0 it is pressed), kind: 'loose' | 'either' | 'pressed', text }. */
export function fit(size, holeClass, shaftClass) {
    const hole = limits(size, holeClass), shaft = limits(size, shaftClass);
    if (!hole.hole || shaft.hole) throw new RangeError(`elements.fit: the hole's class first, in capitals, then the shaft's: 'H7', 'g6'`);
    const least = +(hole.min - shaft.max).toFixed(6), most = +(hole.max - shaft.min).toFixed(6), kind = least >= 0 ? 'loose' : most <= 0 ? 'pressed' : 'either';
    const um = (v) => Math.round(Math.abs(v) * 1000);
    return { size, hole, shaft, least, most, kind, text: `${size} ${holeClass}/${shaftClass}: hole ${mm(hole.min)} to ${mm(hole.max)}, shaft ${mm(shaft.min)} to ${mm(shaft.max)}; ${kind === 'loose' ? `${um(least)} to ${um(most)} µm of room` : kind === 'pressed' ? `pressed by ${um(most)} to ${um(least)} µm` : `from ${um(least)} µm pressed to ${um(most)} µm of room`}.` };
}

/** What fits are taken for, to choose by. */
export const USES = {
    'turns and slides easily': ['H8', 'f7'], 'slides without play': ['H7', 'g6'], 'put together by hand': ['H7', 'h6'], 'taps on, comes off': ['H7', 'k6'], 'driven on, with a key': ['H7', 'n6'],
    'pressed, carries a little': ['H7', 'p6'], 'pressed, carries the torque': ['H7', 's6'], 'shrunk on': ['H7', 'u6'], 'bearing on a turning shaft': ['H6', 'k5'], 'bearing in a still housing': ['H7', 'h6'],
};

/**
 * A hub pressed on a shaft: how much it holds without a key. `hub` its outside, `bore` of a hollow
 * shaft, `shaft` and `material` (the hub's) as lib/strength knows them, `rough` how much of
 * the surfaces is pressed flat (mm across, 0.006 for ground on reamed). `torque` (N mm) and
 * `force` (N) are what it has to carry.
 *
 *   { fit, pressure: [least, most] (N/mm2), torque, force (what the loosest one holds), press (N, what
 *     the tightest one takes to push on), stress (in the hub, N/mm2, at the tightest), safety, warm (degrees the hub is heated to drop on) }
 */
export function pressFit(size, { length, hub, bore = 0, classes = ['H7', 's6'], material = 'C45', shaft = 'C45', friction = 0.12, rough = 0.006, torque = 0, force = 0, target = 1.5 }) {
    above(length, 'the length'); above(hub - size, 'what the hub is wider than the shaft');
    const f = fit(size, ...classes), a = materialOf(material), b = materialOf(shaft), Q = size / hub, q = bore / size;
    // Lamé's thick rings: how much each gives under a pressure of one.
    const give = size * (((1 + Q * Q) / (1 - Q * Q) + a.nu) / a.E + ((1 + q * q) / (1 - q * q) - b.nu) / b.E);
    const at = (over) => Math.max(0, over - rough) / give, low = at(-f.most), high = at(-f.least), area = Math.PI * size * length;
    const holds = friction * low * area, stress = high * Math.sqrt(3 + Q ** 4) / (1 - Q * Q), faults = [];
    const inner = high * (bore ? 2 / (1 - q * q) : 1), safety = Math.min(a.yield / stress, b.yield / inner), asked = Math.hypot(force, 2 * torque / size), carries = asked ? holds / asked : Infinity;
    const grows = Object.entries({ aluminium: 23e-6, stainless: 17e-6, brass: 19e-6, titanium: 8.6e-6 }).find(([k]) => a.name.startsWith(k)), warm = 20 + (-f.least + size * 0.001) / (size * (grows ? grows[1] : 11.5e-6));
    if (f.kind !== 'pressed') faults.push(`${f.text.split(':')[0]} is not always pressed: take ${size < 30 ? 's6 or p6' : 's6 or r6'} for the shaft`);
    if (carries < target) faults.push(`the loosest one holds ${three(carries)} times what is asked, and ${target} are wanted: longer, a tighter class or a key`);
    if (safety < 1) faults.push(`the tightest one stretches the ${a.yield / stress < b.yield / inner ? 'hub' : 'shaft'} for good: ${three(stress)} N/mm2 in the hub, ${a.name} yields at ${a.yield}`);
    return answer({ fit: f, pressure: [low, high], torque: holds * size / 2, force: holds, press: friction * high * area, stress, safety, carries, warm }, [f.text, `Presses with ${three(low)} to ${three(high)} N/mm2. The loosest holds ${three(holds * size / 2000)} N m or ${three(holds)} N along; the tightest takes ${three(friction * high * area)} N to push on, or the hub at ${Math.round(warm)} °C.`], faults);
}

// How often a value under a normal law is below x, in units of its spread.
export function below(x) {
    const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
    return x < 0 ? (1 - e) / 2 : (1 + e) / 2;
}

const limitsOf = (d) => {
    if (typeof d.tolerance === 'string') { const l = limits(d.size, d.tolerance); return [l.lower, l.upper]; }
    const t = d.tolerance === undefined ? 0 : d.tolerance;
    if (!Array.isArray(t)) return [-Math.abs(t), Math.abs(t)];
    if (t.length !== 2 || !t.every(Number.isFinite)) throw new TypeError(`elements.stack: '${d.name}': a tolerance is 0.1, [upper, lower] or 'H7'`);
    return [Math.min(...t), Math.max(...t)];
};

/**
 * What the sizes of several parts come to: `dims` are [{ name, size, tolerance: 0.1 | [0.1, 0] | 'H7',
 * way: 1 | -1, law: 'normal' | 'even' }], added and taken off along one line, or put
 * together by `of`, a function of { name: size }. `min` and `max` are what the outcome has to keep.
 *
 *   middle, worst: { min, max }   with every size at its worst
 *   chance: { min, max, spread }  where all but 3 of 1000 are, `cp` (1) being how well the
 *                                 tolerances are kept: 1 is three spreads to either side
 *   outside                       the share that does not keep min and max
 *   shares: [{ name, worst, share, slope }] whose tolerance costs most: that one is worth making finer
 */
export function stack(dims, { of, min = -Infinity, max = Infinity, cp = 1, samples = 40000 } = {}) {
    if (!dims.length) throw new RangeError('elements.stack: no sizes');
    const rows = dims.map((d) => { if (!Number.isFinite(d.size)) throw new TypeError(`elements.stack: '${d.name}' has no size`); const [lo, hi] = limitsOf(d); return { ...d, lo, hi, mid: d.size + (lo + hi) / 2, half: (hi - lo) / 2 }; });
    const sum = of || ((v) => rows.reduce((s, d) => s + (d.way === undefined ? 1 : d.way) * v[d.name], 0)), at = (f) => sum(Object.fromEntries(rows.map((d, i) => [d.name, f(d, i)]))), middle = at((d) => d.mid);
    if (new Set(rows.map((d) => d.name)).size !== rows.length) throw new RangeError('elements.stack: two sizes have one name');
    const slopes = rows.map((d, i) => { const h = Math.max(d.half, 1e-6) * 0.01; return (at((e, k) => e.mid + (k === i ? h : 0)) - at((e, k) => e.mid - (k === i ? h : 0))) / (2 * h); });
    const spreads = rows.map((d) => (d.law === 'even' ? d.half / Math.sqrt(3) : d.half / (3 * cp)));
    let worst, spread, chance, outside;
    if (!of) {
        const all = rows.reduce((s, d, i) => s + Math.abs(slopes[i]) * d.half, 0);
        spread = Math.hypot(...rows.map((_, i) => slopes[i] * spreads[i]));
        worst = { min: middle - all, max: middle + all };
        chance = { min: Math.max(worst.min, middle - 3 * spread), max: Math.min(worst.max, middle + 3 * spread), spread };
        outside = spread ? below((min - middle) / spread) + 1 - below((max - middle) / spread) : middle < min || middle > max ? 1 : 0;
    } else {
        // Every size at each end where there are few, else at the ends that its slope says; and then by lot, always the same one.
        const n = rows.length, ends = n <= 12 ? Array.from({ length: 2 ** n }, (_, c) => at((d, i) => (c >> i & 1 ? d.size + d.hi : d.size + d.lo))) : [1, -1].map((s) => at((d, i) => (slopes[i] * s > 0 ? d.size + d.hi : d.size + d.lo)));
        worst = { min: Math.min(...ends), max: Math.max(...ends) };
        let seed = 7;
        const lot = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; }, got = new Float64Array(samples);
        for (let k = 0; k < samples; k++) got[k] = at((d, i) => (d.law === 'even' ? d.mid + d.half * (2 * lot() - 1) : d.mid + spreads[i] * Math.sqrt(-2 * Math.log(lot())) * Math.cos(2 * Math.PI * lot())));
        got.sort();
        const mean = got.reduce((s, v) => s + v, 0) / samples;
        spread = Math.sqrt(got.reduce((s, v) => s + (v - mean) ** 2, 0) / samples);
        chance = { min: got[Math.floor(samples * 0.00135)], max: got[Math.ceil(samples * 0.99865) - 1], spread };
        outside = got.reduce((s, v) => s + (v < min || v > max ? 1 : 0), 0) / samples;
    }
    const total = rows.reduce((s, _, i) => s + (slopes[i] * spreads[i]) ** 2, 0) || 1, shares = rows.map((d, i) => ({ name: d.name, worst: Math.abs(slopes[i]) * d.half, share: (slopes[i] * spreads[i]) ** 2 / total, slope: slopes[i] })).sort((a, b) => b.share - a.share);
    const kept = worst.min >= min - 1e-9 && worst.max <= max + 1e-9, faults = [], some = (v) => (v < 1e-6 ? 'less than one of a million' : v < 0.001 ? `${three(v * 1e6)} of a million` : `${three(v * 100)} %`);
    if (outside > 0.0027) faults.push(`${some(outside)} do not keep ${min > -Infinity ? mm(min) : ''}${min > -Infinity && max < Infinity ? ' to ' : ''}${max < Infinity ? mm(max) : ''}; ${shares[0].name} costs most, ${Math.round(shares[0].share * 100)} % of it`);
    return answer({ middle, worst, chance, outside, kept, shares }, [`${mm(middle)} in the middle; ${mm(worst.min)} to ${mm(worst.max)} at worst, ${mm(chance.min)} to ${mm(chance.max)} for all but 3 of 1000.`, ...(min > -Infinity || max < Infinity ? [kept ? 'Every one keeps its limits.' : `Outside its limits: ${some(outside)}.`] : [])], faults);
}
