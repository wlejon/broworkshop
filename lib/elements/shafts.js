// lib/elements/shafts.js — a turning shaft on two bearings: what the bearings carry, how far it
// bends, whether its shoulders and keyways tire, and the speed it is not to run at; and
// bearings chosen by load and life.

import { bearing } from '../assembly/bought.js';
import { BEARINGS, bearingLife, shaft as drawn } from '../mechanism/standard.js';
import { materialOf } from '../strength/materials.js';
import { above, answer, between, mm, three } from './say.js';
import { bySize, endures } from './tire.js';

const SURE = { 90: 1, 95: 0.64, 96: 0.55, 97: 0.47, 98: 0.37, 99: 0.25 };
/**
 * The lightest ball bearing for a `bore` (or one of `bores`) that carries `radial` and `axial` N at
 * `rpm` for `hours`; `sure` of a hundred last so long (90). It is a bought bearing, with { life
 * (hours), still (times over at rest), load }.
 */
export function bearingFor({ bore, bores = [bore], radial = 0, axial = 0, rpm, hours = 10000, sure = 90, shock = 1.2, outside = Infinity }) {
    above(rpm, 'rpm');
    if (!SURE[sure]) throw new RangeError(`elements.bearingFor: sure is ${Object.keys(SURE).join(', ')}`);
    const list = Object.entries(BEARINGS).filter(([, b]) => bores.includes(b[0]) && b[1] <= outside).sort((a, b) => a[1][3] - b[1][3]).map(([size]) => { const l = bearingLife(size, { radial: radial * shock, axial: axial * shock, rpm }); return { size, life: l.hours * SURE[sure], still: l.still, load: l.load }; });
    if (!list.length) throw new RangeError(`elements.bearingFor: no ball bearing with a bore of ${bores.join(' or ')}${outside < Infinity ? ` within ${outside} mm` : ''}; there are ${[...new Set(Object.values(BEARINGS).map((b) => b[0]))].sort((a, b) => a - b).join(', ')}`);
    const got = list.find((b) => b.life >= hours && b.still >= 1) || list[list.length - 1], faults = got.life >= hours && got.still >= 1 ? [] : [`the strongest, ${got.size}, lasts ${three(got.life)} hours and ${hours} are wanted: a thicker shaft there, or two bearings`];
    return { ...bearing(got.size), ...answer(got, [`Bearing ${got.size} lasts ${three(got.life)} hours at ${rpm} turns a minute under ${three(got.load)} N, ${sure} of 100 of them.`], faults) };
}

// ── Where the stress is raised ──────────────────────────────────────────────

// A shoulder with a round (Peterson, as Norton fits it): factor and power of round over diameter, by how much wider it gets.
const BENT = [[1.01, 0.91938, -0.17032], [1.02, 0.96048, -0.17711], [1.03, 0.98061, -0.18381], [1.05, 0.98137, -0.19653], [1.07, 0.97527, -0.20958], [1.1, 0.9512, -0.23757], [1.2, 0.97098, -0.21796], [1.5, 0.93836, -0.25759], [2, 0.90879, -0.28598], [3, 0.87868, -0.33243]];
const TWISTED = [[1.09, 0.90337, -0.12692], [1.2, 0.83425, -0.21649], [1.33, 0.84897, -0.23161], [2, 0.86331, -0.23865]];
const raise = (rows, wide, sharp) => Math.max(1, between(rows, wide) * sharp ** between(rows, wide, 2));
/** How much of that steel feels, by its strength and the round's radius (Neuber). */
function feels(tensile, r, twisted) {
    const s = Math.min(tensile, twisted ? 1000 : 1700) / 6.895, a = twisted ? 0.19 - 2.51e-3 * s + 1.35e-5 * s ** 2 - 2.67e-8 * s ** 3 : 0.246 - 3.08e-3 * s + 1.51e-5 * s ** 2 - 2.67e-8 * s ** 3;
    return 1 / (1 + Math.max(0, a) * Math.sqrt(25.4) / Math.sqrt(r));
}

/**
 * One place of a turning shaft of `diameter`: a `bending` moment that goes round, so that it pulls and pushes
 * at every turn, and a `torque` that stays (N mm). `round` and `wide` are the radius in the corner of a
 * shoulder and the larger diameter; `keyway`: true. { tires, yields (times over), raised: [bending, torsion],
 * bears (N/mm2 to and fro) }, by Goodman on von Mises stress.
 */
export function section({ diameter: d, bending: M = 0, torque: T = 0, axial = 0, round, wide, keyway = false, material = 'C45', finish = 'machined', survival = 0.99 }) {
    const k = materialOf(material), r = keyway ? 0.02 * d : Math.max(round || 0, 0.01 * d), step = wide > d * 1.001;
    const kt = keyway ? [2.14, 3] : step ? [raise(BENT, wide / d, r / d), raise(TWISTED, wide / d, r / d)] : [1, 1], raised = kt.map((v, i) => 1 + feels(k.tensile, r, i === 1) * (v - 1));
    const bears = endures(k, { finish, survival, size: bySize(d) }), bend = 32 * M / (Math.PI * d ** 3), twist = 16 * T / (Math.PI * d ** 3), pull = 4 * Math.abs(axial) / (Math.PI * d * d);
    const use = raised[0] * bend / bears + Math.hypot(raised[0] * pull, Math.sqrt(3) * raised[1] * twist) / k.tensile;
    return { tires: use ? 1 / use : Infinity, yields: k.yield / (Math.hypot(raised[0] * (bend + pull), Math.sqrt(3) * raised[1] * twist) || 1e-9), raised, bears, bend, twist };
}

/**
 * A shaft of lib/mechanism's `steps` [{ diameter, length, round, key }], z along it from its first end, on
 * two `bearings` (z of their middles; the first takes the thrust). `loads`: [{ name, at, force: [x, y] (N),
 * torque (N mm; what goes in and what goes out come to nothing), thrust (N), radius (mm, where the
 * thrust presses, along x unless `toward` [x, y]), mass (kg, a wheel there) }].
 *
 *   carry      [{ at, force: [x, y], radial, thrust }] what each bearing has
 *   bends      { most (mm), at, slopes: [radians at each bearing], under: [{ name, by, slope }] at each load }
 *   places     [{ where, at, tires, yields, bending, torque }] shoulders and keyways, the weakest first
 *   critical   turns a minute at which it whirls by itself, or Infinity without weight
 *   twist      degrees from end to end; moments(z) -> { bending: [x, y], torque }; solid as lib/mechanism draws it
 */
export function shaft(steps, { bearings: [A, B], loads, rpm = 0, material = 'C45', finish = 'machined', survival = 0.99, target = 1.5, slope = 0.001, sag, name = 'shaft' }) {
    const k = materialOf(material), long = steps.reduce((s, p) => s + p.length, 0), starts = steps.map((_, i) => steps.slice(0, i).reduce((s, p) => s + p.length, 0)), faults = [];
    if (!(B > A && A >= 0 && B <= long)) throw new RangeError(`elements.shaft: bearings are two places from 0 to ${mm(long)}, the first first`);
    const all = loads.map((l, i) => { if (!(l.at >= 0 && l.at <= long)) throw new RangeError(`elements.shaft: '${l.name || i + 1}' is at ${l.at}, off the shaft`); const h = Math.hypot(...(l.toward || [1, 0])); return { name: l.name || `load ${i + 1}`, force: [0, 0], torque: 0, thrust: 0, radius: 0, mass: 0, ...l, toward: (l.toward || [1, 0]).map((v) => v / h) }; });
    const left = all.reduce((s, l) => s + l.torque, 0), whole = all.reduce((s, l) => s + Math.abs(l.torque), 0);
    if (Math.abs(left) > 1e-6 * (whole + 1)) throw new RangeError(`elements.shaft: ${three(left)} N mm of torque go in and nowhere out: give what takes them, with the other sign`);
    // A thrust that presses beside the axis bends it from there on.
    const tip = (l, c) => l.thrust * l.radius * l.toward[c], R = [0, 1].map((c) => { const b = -all.reduce((s, l) => s + l.force[c] * (l.at - A) - tip(l, c), 0) / (B - A); return [-b - all.reduce((s, l) => s + l.force[c], 0), b]; });
    const thrust = all.reduce((s, l) => s + l.thrust, 0), carry = [A, B].map((at, i) => { const force = [R[0][i], R[1][i]].map((v) => v || 0); return { at, force, radial: Math.hypot(...force), thrust: i ? 0 : thrust ? Math.abs(thrust) : 0 }; });
    const bending = (z, c) => all.reduce((s, l) => s + (z > l.at ? l.force[c] * (z - l.at) + tip(l, c) : 0), 0) + (z > A ? R[c][0] * (z - A) : 0) + (z > B ? R[c][1] * (z - B) : 0);
    const torqueAt = (z) => all.reduce((s, l) => s + (z > l.at ? l.torque : 0), 0), stepAt = (z) => { let i = steps.length - 1; while (i > 0 && z < starts[i]) i--; return steps[i]; }, inertia = (d) => Math.PI * d ** 4 / 64;

    // Its line: the bend added up twice along it, then laid through both bearings.
    const cuts = [...new Set([0, long, A, B, ...starts, ...all.map((l) => l.at)])].sort((a, b) => a - b), Z = [0];
    for (let i = 1; i < cuts.length; i++) { const n = Math.max(4, Math.ceil(160 * (cuts[i] - cuts[i - 1]) / long)); for (let q = 1; q <= n; q++) Z.push(q === n ? cuts[i] : cuts[i - 1] + (cuts[i] - cuts[i - 1]) * q / n); }
    const line = (m) => {
        const y = [0], t = [0];
        for (let i = 1; i < Z.length; i++) {
            // Simpson over each piece, within which nothing jumps.
            const a = Z[i - 1], h = Z[i] - a, e = h * 1e-7, I = k.E * inertia(stepAt(a + h / 2).diameter), [p, q, r] = [m(a + e) / I, m(a + h / 2) / I, m(a + h - e) / I];
            y.push(y[i - 1] + t[i - 1] * h + h * h * (p + 2 * q) / 6);
            t.push(t[i - 1] + h * (p + 4 * q + r) / 6);
        }
        const a = Z.indexOf(A), b = Z.indexOf(B), lean = (y[b] - y[a]) / (B - A);
        return { y: y.map((v, i) => v - y[a] - lean * (Z[i] - A)), t: t.map((v) => v - lean) };
    };
    const lines = [0, 1].map((c) => line((z) => bending(z, c))), by = Z.map((_, i) => Math.hypot(lines[0].y[i], lines[1].y[i])), slopeAt = (z) => { const i = Z.indexOf(z); return Math.hypot(lines[0].t[i], lines[1].t[i]); };
    const most = Math.max(...by), bends = { most, at: Z[by.indexOf(most)], slopes: [slopeAt(A), slopeAt(B)], under: all.map((l) => ({ name: l.name, by: by[Z.indexOf(l.at)], slope: slopeAt(l.at) })) };
    let twist = 0;
    for (let i = 1; i < Z.length; i++) { const z = (Z[i] + Z[i - 1]) / 2; twist += torqueAt(z) * (Z[i] - Z[i - 1]) / (k.E / (2 + 2 * k.nu) * 2 * inertia(stepAt(z).diameter)); }

    // It whirls where its own weight and the wheels' would bend it as it goes round (Rayleigh); each weight bends it the way that it whirls, out beyond a bearing the other way.
    const heavy = [...all.filter((l) => l.mass > 0).map((l) => ({ at: l.at, m: l.mass })), ...Z.slice(1).map((z, i) => ({ at: (z + Z[i]) / 2, m: Math.PI / 4 * stepAt((z + Z[i]) / 2).diameter ** 2 * (z - Z[i]) * k.density * 1e-9 }))].map((w) => ({ ...w, f: w.m * 9.81 * (w.at < A || w.at > B ? -1 : 1) }));
    const second = heavy.reduce((s, w) => s + w.f * (w.at - A), 0) / (B - A), first = heavy.reduce((s, w) => s + w.f, 0) - second, own = line((z) => (z > A ? first * (z - A) : 0) + (z > B ? second * (z - B) : 0) - heavy.reduce((s, w) => s + (z > w.at ? w.f * (z - w.at) : 0), 0));
    const down = (z) => { let i = 1; while (i < Z.length - 1 && Z[i] < z) i++; return -(own.y[i - 1] + (own.y[i] - own.y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1])); }, sums = heavy.reduce(([a, b], w) => { const y = down(w.at); return [a + w.f * y, b + w.m * y * y]; }, [0, 0]);
    const critical = sums[1] > 0 && sums[0] > 0 ? Math.sqrt(sums[0] * 1000 / sums[1]) * 30 / Math.PI : Infinity;

    // Every shoulder, on its thinner side, every keyway, and where it bends the most.
    const places = [], look = (where, at, z, o) => { const M = Math.hypot(bending(z, 0), bending(z, 1)), T = Math.max(Math.abs(torqueAt(z - 1e-6)), Math.abs(torqueAt(z + 1e-6))), s = section({ diameter: stepAt(at).diameter, bending: M, torque: T, axial: thrust && between0(z) ? thrust : 0, material: k, finish, survival, ...o }); places.push({ where, at: z, bending: M, torque: T, tires: s.tires, yields: s.yields, raised: s.raised }); };
    const between0 = (z) => all.some((l) => l.thrust && z >= Math.min(A, l.at) && z <= Math.max(A, l.at));
    steps.forEach((s, i) => {
        const z = starts[i], prev = steps[i - 1];
        if (prev && prev.diameter !== s.diameter) { const thin = Math.min(prev.diameter, s.diameter); look(`the shoulder from ${prev.diameter} to ${s.diameter}`, prev.diameter < s.diameter ? z - 1e-6 : z + 1e-6, z, { round: prev.round, wide: Math.max(prev.diameter, s.diameter) }); if (!prev.round && places[places.length - 1].tires < target) faults.push(`the shoulder from ${prev.diameter} to ${s.diameter} has no round: give the step before it round: ${mm(Math.min(0.1 * thin, Math.abs(prev.diameter - s.diameter) * 0.4))}`); }
        if (s.key) { const l = s.key.length || s.length * 0.7, from = z + (s.key.from !== undefined ? s.key.from : (s.length - l) / 2), worst = [from, from + l, ...all.map((q) => q.at).filter((q) => q > from && q < from + l)].reduce((a, b) => (Math.hypot(bending(b, 0), bending(b, 1)) > Math.hypot(bending(a, 0), bending(a, 1)) ? b : a)); look(`the keyway on ${s.diameter}`, z + s.length / 2, worst, { keyway: true }); }
    });
    const peak = Z.reduce((a, b) => (Math.hypot(bending(b, 0), bending(b, 1)) > Math.hypot(bending(a, 0), bending(a, 1)) ? b : a));
    look('where it bends the most', peak, peak, {});
    places.sort((a, b) => Math.min(a.tires, a.yields) - Math.min(b.tires, b.yields));
    const w = places[0], safety = Math.min(w.tires, w.yields);
    if (safety < target) faults.push(`${w.where}, at ${mm(w.at)}, holds ${three(safety)} times over and ${target} is wanted: thicker there, a larger round, or stronger steel`);
    bends.slopes.forEach((v, i) => { if (v > slope) faults.push(`it leans by ${three(v * 1000)} mm on a metre in the ${i ? 'second' : 'first'} bearing, and ${three(slope * 1000)} are borne: thicker, or the bearings nearer to the load`); });
    if (sag !== undefined && most > sag) faults.push(`it bends by ${three(most)} mm at ${mm(bends.at)}, and ${sag} are allowed`);
    if (rpm > critical / 1.4) faults.push(`it whirls at ${Math.round(critical)} turns a minute, and ${rpm} is too near to that or beyond it`);
    let made = null;
    const body = () => (made ||= drawn(steps, { name, density: k.density }));
    return Object.assign({ get solid() { return body().solid; } }, answer({ carry, bends, twist: Math.abs(twist) * 180 / Math.PI, places, critical, safety, moments: (z) => ({ bending: [bending(z, 0), bending(z, 1)], torque: torqueAt(z) }) },
        [`${k.name}, ${mm(long)} long. The bearings carry ${three(carry[0].radial)} and ${three(carry[1].radial)} N${thrust ? `, the first ${three(Math.abs(thrust))} N along` : ''}.`, `It bends by ${three(most)} mm at ${mm(bends.at)} and leans by ${bends.slopes.map((v) => three(v * 1000)).join(' and ')} mm on a metre in its bearings.`, `Weakest is ${w.where}, at ${mm(w.at)}: ${three(w.tires)} times over for ever, ${three(w.yields)} against yielding. It whirls at ${critical === Infinity ? 'no speed' : `${Math.round(critical)} turns a minute`}.`], faults), { length: long, note: `shaft ${mm(long)}`, options: { density: k.density } });
}
