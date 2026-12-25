// lib/elements/belts.js — toothed belts, vee belts and roller chains between two wheels: how long,
// how far apart, how tight, whether they carry it, and their wheels as solids.

import { bored } from '../mechanism/standard.js';
import { above, answer, mm, need, RAD, three } from './say.js';

/** Toothed belts: pitch; how far the belt's cord is outside the wheel; groove deep and its radius; thick; kg/m for each mm wide; N each mm bears for good, as makers have it, roughly; widths sold. */
export const TOOTHED = {
    GT2: { pitch: 2, out: 0.254, deep: 0.75, round: 0.555, thick: 1.38, mass: 0.0013, bears: 4.4, widths: [6, 9, 10, 15] },
    'HTD 3M': { pitch: 3, out: 0.381, deep: 1.28, round: 0.91, thick: 2.4, mass: 0.0024, bears: 11, widths: [6, 9, 15, 25] },
    'HTD 5M': { pitch: 5, out: 0.571, deep: 2.16, round: 1.52, thick: 3.8, mass: 0.004, bears: 18, widths: [9, 15, 25, 30] },
    'HTD 8M': { pitch: 8, out: 0.686, deep: 3.6, round: 2.57, thick: 6, mass: 0.0063, bears: 35, widths: [20, 30, 50, 85] },
};
/** Vee belts: wide at the top, high, kg/m, what one bears on its tight side (N, roughly), the least wheel, and the groove's angle. */
export const VEE = {
    Z: { wide: 10, high: 6, mass: 0.06, bears: 200, least: 50, groove: 38 }, A: { wide: 13, high: 8, mass: 0.11, bears: 330, least: 75, groove: 38 }, B: { wide: 17, high: 11, mass: 0.19, bears: 570, least: 125, groove: 38 },
    SPZ: { wide: 9.7, high: 8, mass: 0.07, bears: 400, least: 63, groove: 38 }, SPA: { wide: 12.7, high: 10, mass: 0.12, bears: 700, least: 90, groove: 38 }, SPB: { wide: 16.3, high: 13, mass: 0.2, bears: 1200, least: 140, groove: 38 },
};
/** Roller chains (ISO 606): pitch, roller, between the plates, breaking load in N, kg/m, the plates' height. */
export const CHAINS = {
    '05B': [8, 5, 3, 4400, 0.18, 7.1], '06B': [9.525, 6.35, 5.72, 8900, 0.41, 8.2], '08B': [12.7, 8.51, 7.75, 17800, 0.7, 11.8], '10B': [15.875, 10.16, 9.65, 22200, 0.95, 14.7], '12B': [19.05, 12.07, 11.68, 28900, 1.25, 16.1], '16B': [25.4, 15.88, 17.02, 60000, 2.7, 21],
};

/** A loop round two wheels of radii r1 and r2 whose axes are `center` apart: { length, wrap: [degrees on each], span (free between them) }. */
export function loop(r1, r2, center) {
    if (!(center > Math.abs(r1 - r2))) throw new RangeError('elements.loop: one wheel is within the other');
    const lean = Math.asin((r2 - r1) / center), span = Math.sqrt(center ** 2 - (r2 - r1) ** 2);
    return { length: 2 * span + r1 * (Math.PI - 2 * lean) + r2 * (Math.PI + 2 * lean), wrap: [(Math.PI - 2 * lean) / RAD, (Math.PI + 2 * lean) / RAD], span };
}
/** How far apart the axes are for a loop of a length. */
export function centerFor(r1, r2, length) {
    let lo = Math.abs(r1 - r2) + 1e-6, hi = length;
    if (loop(r1, r2, lo).length > length) throw new RangeError(`elements.centerFor: ${mm(length)} mm do not go round both wheels`);
    for (let k = 0; k < 80; k++) { const c = (lo + hi) / 2; if (loop(r1, r2, c).length > length) hi = c; else lo = c; }
    return (lo + hi) / 2;
}
/** The band itself in place, from the first wheel's axis on z to the second's at [center, 0]; `inner` and `outer` are how far its sides are outside r1 and r2. */
export function band(r1, r2, center, { inner, outer, width, offset = 0, name = 'belt' }) {
    const ring = (o) => {
        const a = r1 + o, b = r2 + o, x = (r1 - r2) / center, y = Math.sqrt(1 - x * x);
        return bro.cad.path([a * x, -a * y]).line([center + b * x, -b * y], name).arc([center + b * x, b * y], { through: [center + b, 0] }, name).line([a * x, a * y], name).arc([a * x, -a * y], { through: [-a, 0] }, name).close();
    };
    return bro.cad.extrude(ring(outer).with(ring(inner)), width, { offset, name });
}
const work = ({ torque, power, rpm }, of) => { above(rpm, 'rpm'); if (!(torque > 0) && !(power > 0)) throw new RangeError(`elements.${of}: torque (N mm on the first wheel) or power (W)`); return torque || power / (2 * Math.PI * rpm / 60) * 1000; };
const wheelsOf = (teeth, of) => { if (!Array.isArray(teeth) || teeth.length !== 2 || !teeth.every((z) => Number.isInteger(z) && z >= 6)) throw new RangeError(`elements.${of}: teeth are two whole numbers, six or more`); return teeth; };

/**
 * A toothed belt between wheels of `teeth` [first, second], about `center` apart, for a `torque` on
 * the first (N mm) or a `power` (W) at `rpm`. `belt` out of TOOTHED; `width` unless it is to be
 * found; `length` in teeth unless the nearest is to be taken; `shock` 1.5 as a motor and a
 * machine that starts and stops have it.
 *
 *   { center, length (mm), count (teeth on the belt), ratio, radii (of the cord), meshed, width, pull (N round
 *     the wheel), tight, slack, pretension (N in each side at rest), onShafts (N, turning), solid (the band),
 *     wheels: () => [first, second] }
 */
export function toothedBelt({ teeth, belt = 'HTD 5M', center, length, width, shock = 1.5, ...how }) {
    const t = need(TOOTHED, belt, 'toothedBelt'), z = wheelsOf(teeth, 'toothedBelt'), torque = work(how, 'toothedBelt'), [r1, r2] = z.map((n) => n * t.pitch / (2 * Math.PI)), faults = [];
    const count = length || Math.round(loop(r1, r2, above(center, 'center')).length / t.pitch), c = centerFor(r1, r2, count * t.pitch), l = loop(r1, r2, c), small = z[0] <= z[1] ? 0 : 1, meshed = Math.floor(z[small] * l.wrap[small] / 360), pull = torque / r1, v = 2 * Math.PI * r1 * how.rpm / 60000;
    // Under six teeth in mesh each one short is a fifth less.
    const share = Math.max(0.2, Math.min(1, 1 - 0.2 * (6 - meshed))), bears = (w) => (t.bears * w - t.mass * w * v * v) * share, asked = 1.2 * pull * shock, w = width || t.widths.find((k) => bears(k) >= asked) || t.widths[t.widths.length - 1];
    if (bears(w) < asked) faults.push(`${belt} ${w} mm wide bears ${three(bears(w))} N and ${three(asked)} are asked: ${width && t.widths.some((k) => k > width) ? 'a wider one, ' : ''}larger wheels or a larger pitch`);
    if (meshed < 6) faults.push(`only ${meshed} teeth are in mesh on the wheel of ${z[small]}: six or more keep it from jumping`);
    if (center && Math.abs(c - center) > t.pitch) faults.push(`a belt of ${count} teeth has its wheels ${mm(c)} apart and not ${center}`);
    const slack = 0.2 * pull, tight = 1.2 * pull, heavy = t.mass * w * v * v, pretension = (tight + slack) / 2 + heavy;
    let solid = null;
    return Object.assign({ get solid() { return (solid ||= band(r1, r2, c, { inner: -t.out, outer: t.thick - t.deep - t.out, width: w })); } }, answer({ center: c, length: count * t.pitch, count, ratio: z[1] / z[0], radii: [r1, r2], wrap: l.wrap, meshed, width: w, pull, tight: tight + heavy, slack: slack + heavy, pretension, onShafts: tight + slack, speed: v },
        [`${belt}, ${count} teeth (${mm(count * t.pitch)} mm), ${w} wide, on wheels of ${z.join(' and ')}, ${mm(c)} mm apart: 1 to ${three(z[1] / z[0])}.`, `Pulls ${three(pull)} N at ${three(v)} m/s, ${meshed} teeth in mesh, bears ${three(bears(w) / (1.2 * pull))} times that. Tighten each side to ${three(pretension)} N; the shafts then have ${three(2 * pretension - 2 * heavy)} N.`], faults),
    { wheels: (o = {}) => z.map((n) => pulley(n, { belt, width: w + 1, ...o })), options: { density: 1200 }, bought: true, what: 'belt', note: `belt ${belt}, ${count} teeth, ${w} wide` });
}

/** The wheel for a toothed belt up from z = 0, a groove on +x; with `flanges` a rim on both sides (`rim` thick). */
export function pulley(teeth, { belt = 'HTD 5M', width = 16, bore = 0, key = false, flanges = true, rim = 1.5, hub = null, name = 'pulley' } = {}) {
    const t = need(TOOTHED, belt, 'pulley'), { cad } = bro, pitch = teeth * t.pitch / (2 * Math.PI), R = pitch - t.out, c = R - t.deep + t.round, half = Math.acos((R * R + c * c - t.round ** 2) / (2 * R * c)), step = 2 * Math.PI / teeth, at = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
    if (!(half * 2 < step * 0.95) || bore / 2 > R - t.deep - 1) throw new RangeError(`elements.pulley: ${teeth} teeth of ${belt} leave no room for ${bore ? `a bore of ${bore}` : 'the grooves'}`);
    const p = cad.path(at(R, -half));
    for (let i = 0; i < teeth; i++) { const a = i * step; p.arc(at(R, a + half), { through: at(c - t.round, a) }, 'groove').arc(i === teeth - 1 ? at(R, -half) : at(R, a + step - half), { center: [0, 0] }, 'tip'); }
    const low = flanges ? rim : 0, tall = width + 2 * low;
    let solid = cad.extrude(p.close(), width, { offset: low, name });
    if (flanges) { const r = pitch + t.thick - t.deep + 1; solid = solid.add(cad.cylinder(r, rim, { name: 'flange' }), cad.cylinder(r, rim, { at: [0, 0, low + width], name: 'flange' })); }
    if (hub) solid = solid.add(cad.cylinder(hub.diameter / 2, hub.length + 1, { at: [0, 0, tall - 1], name: 'hub' }));
    if (bore) solid = solid.subtract(cad.extrude(bored(bore, key), tall + (hub ? hub.length : 0) + 2, { offset: -1, name: 'bore' }));
    return { solid, teeth, radius: pitch, outside: 2 * R, width: tall, middle: low + width / 2, note: `pulley ${belt} z${teeth}`, options: { density: 2700 } };
}

/**
 * Vee belts between wheels of `diameters` (where the belt runs), as many as it takes. A belt holds
 * by friction, so the slack side is never without pull: `friction` 0.3 in the groove.
 * { count, length, center, wrap, tight, slack, pretension (each belt), onShafts, speed }.
 */
export function veeBelt({ diameters: [d1, d2], belt = 'SPZ', center, length, friction = 0.3, shock = 1.3, ...how }) {
    const t = need(VEE, belt, 'veeBelt'), torque = work(how, 'veeBelt'), long = length || Math.round(loop(d1 / 2, d2 / 2, above(center, 'center')).length / 10) * 10, c = centerFor(d1 / 2, d2 / 2, long), l = loop(d1 / 2, d2 / 2, c), v = Math.PI * d1 * how.rpm / 60000, faults = [];
    const pull = 2 * torque / d1 * shock, heavy = t.mass * v * v, grip = Math.exp(friction / Math.sin(t.groove / 2 * RAD) * Math.min(...l.wrap) * RAD), one = (t.bears - heavy) * (1 - 1 / grip);
    if (!(one > 0)) throw new RangeError(`elements.veeBelt: at ${three(v)} m/s ${belt} flies off its wheels`);
    const count = Math.ceil(pull / one), slack = pull / count / (grip - 1), tight = slack + pull / count;
    if (Math.min(d1, d2) < t.least) faults.push(`a wheel of ${Math.min(d1, d2)} mm bends ${belt} too sharply: ${t.least} or more`);
    if (v > 30) faults.push(`${three(v)} m/s are more than 30, which plain wheels stand`);
    if (count > 6) faults.push(`${count} belts side by side: a larger section or larger wheels`);
    if (Math.min(...l.wrap) < 120) faults.push(`it goes round the small wheel for ${Math.round(Math.min(...l.wrap))} degrees only: further apart`);
    const pretension = (tight + slack) / 2 + heavy;
    return answer({ count, length: long, center: c, wrap: l.wrap, ratio: d2 / d1, tight: tight + heavy, slack: slack + heavy, pretension, onShafts: count * (tight + slack), speed: v, grip }, [`${count} x ${belt}, ${long} mm long, on ${d1} and ${d2} mm, ${mm(c)} apart.`, `At ${three(v)} m/s ${three(tight + heavy)} N on the tight side of each and ${three(slack + heavy)} on the slack one. Tighten each side to ${three(pretension)} N; the shafts then have ${three(count * (tight + slack))} N.`], faults);
}

/**
 * A roller chain between sprockets of `teeth`, about `center` apart: its links (an even number), the true
 * centre distance and whether it lasts: 15000 hours with oil on it, by what its plates and its rollers
 * bear (Shigley). { links, length, center, ratio, pull, breaking (times over), power (W it carries), uneven (share its
 * speed goes up and down), sag (mm on the slack side), solid (the band), wheels() }.
 */
export function chain({ teeth, chain: size = '08B', center, links, shock = 1.3, ...how }) {
    const [p, roller, inside, breaks, mass, high] = need(CHAINS, size, 'chain'), z = wheelsOf(teeth, 'chain'), torque = work(how, 'chain'), radii = z.map((n) => p / 2 / Math.sin(Math.PI / n)), rpm = how.rpm, faults = [], [n1, turns] = z[0] <= z[1] ? [z[0], rpm] : [z[1], rpm * z[0] / z[1]];
    // By chords: a loop round the circles that have the links' own length.
    const flat = z.map((n) => n * p / (2 * Math.PI)), n = links || 2 * Math.round(loop(...flat, above(center, 'center')).length / p / 2), c = centerFor(...flat, n * p), power = torque * 2 * Math.PI * rpm / 60000;
    if (n % 2) faults.push(`${n} links need a cranked one, which is weak: take ${n + 1}`);
    const inch = p / 25.4, plates = 0.004 * n1 ** 1.08 * turns ** 0.9 * inch ** (3 - 0.07 * inch), rollers = 1000 * (p < 12 ? 29 : 17) * n1 ** 1.5 * inch ** 0.8 / turns ** 1.5, carries = 745.7 * Math.min(plates, rollers);
    const pull = torque / radii[0], v = 2 * Math.PI * flat[0] * rpm / 60000, whirl = mass * v * v;
    if (carries < power * shock) faults.push(`it carries ${three(carries)} W for 15000 hours and ${three(power * shock)} are asked: a larger chain or more teeth`);
    if (breaks < 7 * (pull * shock + whirl)) faults.push(`it breaks at ${breaks} N, less than seven times its pull of ${three(pull * shock + whirl)}`);
    if (n1 < 17 && turns > 100) faults.push(`${n1} teeth make it jerk by ${three((1 - Math.cos(Math.PI / n1)) * 100)} %: 17 or more`);
    if (c < 20 * p) faults.push(`the axes are ${mm(c)} mm apart, and ${mm(30 * p)} to ${mm(50 * p)} are good for the chain`);
    let solid = null;
    return Object.assign({ get solid() { return (solid ||= band(...radii, c, { inner: -high / 2, outer: high / 2, width: inside, name: 'chain' })); } }, answer({ links: n, length: n * p, center: c, ratio: z[1] / z[0], radii, pull, speed: v, breaking: breaks / (pull + whirl), power: carries, uneven: 1 - Math.cos(Math.PI / n1), sag: 0.02 * c, onShafts: 1.1 * pull },
        [`Chain ${size}, ${n} links (${mm(n * p)} mm), on ${z.join(' and ')} teeth, ${mm(c)} mm apart: 1 to ${three(z[1] / z[0])}.`, `Pulls ${three(pull)} N at ${three(v)} m/s and breaks at ${three(breaks / (pull + whirl))} times that; it carries ${three(carries)} W for 15000 hours. Leave the slack side ${three(0.02 * c)} mm of sag.`], faults),
    { wheels: (o = {}) => z.map((k) => sprocket(k, { chain: size, ...o })), options: { density: Math.round(mass * 1e6 / (high * inside * 2)) }, bought: true, what: 'chain', note: `chain ${size}, ${n} links` });
}

/** The sprocket for a chain, up from z = 0, a gap on +x: round seats for the rollers and round flanks (ISO 606). */
export function sprocket(teeth, { chain: size = '08B', bore = 0, key = false, hub = null, name = 'sprocket' } = {}) {
    const [p, roller, inside] = need(CHAINS, size, 'sprocket'), { cad } = bro, d = p / Math.sin(Math.PI / teeth), step = 2 * Math.PI / teeth, c = d / 2, seat = 0.505 * roller, half = (140 - 90 / teeth) / 2 * RAD, flank = 0.12 * roller * (teeth + 2), width = 0.93 * inside, tall = c + (p * (1 - 1.6 / teeth) - roller) / 2;
    // The seat's end, and the flank's centre beyond it on the same line.
    const u = [-Math.cos(half), Math.sin(half)], E = [c + seat * u[0], seat * u[1]], F = [E[0] + flank * u[0], E[1] + flank * u[1]], from = Math.atan2(-u[1], -u[0]);
    const on = (s) => [F[0] + flank * Math.cos(from + s), F[1] + flank * Math.sin(from + s)], free = (q) => step / 2 - Math.atan2(q[1], q[0]);
    // Outward as far as the tips are, or until the tooth is a tenth of its pitch wide.
    let s = 0;
    while (s < 1.5) { const q = on(s + 0.002); if (Math.hypot(...q) >= tall || free(q) < 0.05 * step || Math.hypot(...q) <= Math.hypot(...on(s))) break; s += 0.002; }
    const T = on(s), M = on(s / 2), turn = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)], down = ([x, y]) => [x, -y];
    if (bore / 2 > c - seat - 2) throw new RangeError(`elements.sprocket: a bore of ${bore} leaves too little under the teeth`);
    const path = cad.path(down(T));
    for (let i = 0; i < teeth; i++) {
        const a = i * step;
        path.arc(turn(down(E), a), { through: turn(down(M), a) }, 'flank').arc(turn(E, a), { through: turn([c - seat, 0], a) }, 'seat').arc(turn(T, a), { through: turn(M, a) }, 'flank').arc(i === teeth - 1 ? down(T) : turn(down(T), a + step), { center: [0, 0] }, 'tip');
    }
    let solid = cad.extrude(path.close(), width, { name });
    if (hub) solid = solid.add(cad.cylinder(hub.diameter / 2, hub.length + 1, { at: [0, 0, width - 1], name: 'hub' }));
    if (bore) solid = solid.subtract(cad.extrude(bored(bore, key), width + (hub ? hub.length : 0) + 2, { offset: -1, name: 'bore' }));
    return { solid, teeth, radius: c, outside: 2 * Math.hypot(...T), width, note: `sprocket ${size} z${teeth}`, options: { density: 7850 } };
}
