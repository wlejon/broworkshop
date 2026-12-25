// lib/elements/springs.js — springs of round wire found for the forces they are to give: pushed
// together (drawn by lib/mechanism), pulled apart and turned.
//
//   compression({ low: [20, 40], high: [60, 30], cycles: 1e6, inside: 10 })   // N at mm long
//   extension({ low: [10, 60], high: [40, 90] })                              // inside its hooks
//   torsion({ low: [100, 0], high: [500, 90], arm: 30 })                      // N mm at degrees wound
//
// With `wire`, `diameter` and `coils` given, that spring is looked at and none is sought.

import { spring as pushed, WIRES } from '../mechanism/standard.js';
import { answer, mm, need, RAD, three } from './say.js';
import { cyclesOf, reversed } from './tire.js';

/** Wire is drawn in these sizes. */
export const SIZES = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.25, 2.5, 2.8, 3, 3.2, 3.6, 4, 4.5, 5, 5.6, 6.3, 7, 8, 9, 10];
/** What drawn wire breaks at, N/mm2: thin wire bears more (EN 10270-1 SH, and 1.4310). */
export const tensile = (wire, material = 'steel') => (material === 'stainless' ? 1900 - 620 * Math.log10(wire) : 2220 - 820 * Math.log10(wire));
// Wire twisted without end, as Zimmerli found it whatever the wire: the swing and what it is about.
const SWING = { plain: [241, 379], peened: [398, 534] };
const SHEAR = 0.67, LAST = { at: 1e7, forever: true };

function points({ low, high }, of) {
    for (const p of [low, high]) if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw new TypeError(`elements.${of}: low and high are [${of === 'torsion' ? 'N mm, degrees' : 'N, mm long'}]`);
    const rate = (high[0] - low[0]) / (of === 'compression' ? low[1] - high[1] : high[1] - low[1]);
    if (!(rate > 0) || !Number.isFinite(rate) || low[0] < 0) throw new RangeError(`elements.${of}: high is the greater ${of === 'torsion' ? 'moment, further wound' : of === 'compression' ? 'force, at the shorter length' : 'force, at the greater length'}`);
    return rate;
}
/** How long a wire lasts between two stresses; `shear` whether it is twisted. */
function lasting(wire, material, from, to, peened, shear) {
    const [a, m] = SWING[peened ? 'peened' : 'plain'], by = shear ? 1 : 1 / 0.577, ultimate = tensile(wire, material) * (shear ? SHEAR : 1), limit = reversed(a * by, m * by, ultimate);
    return cyclesOf(reversed((to - from) / 2, (to + from) / 2, ultimate), ultimate, limit, LAST);
}
/** The lightest that has no fault, or the one that has the least. */
function best(of, list) {
    if (!list.length) throw new RangeError(`elements.${of}: no wire of ${SIZES[0]} to ${SIZES[SIZES.length - 1]} mm makes such a spring in that room: ask for another rate or more room`);
    return list.reduce((a, b) => (b.tried.faults.length - a.tried.faults.length || b.tried.mass - a.tried.mass) < 0 ? b : a);
}
const fits = (o, D, d) => [...(o.outside && D + d > o.outside + 1e-9 ? [`it is ${mm(D + d)} mm wide and ${o.outside} are free`] : []), ...(o.inside && D - d < o.inside - 1e-9 ? [`it leaves ${mm(D - d)} mm inside and ${o.inside} are to go through`] : [])];
// Coils from four wires wide to sixteen: tighter is hard to wind, wider tangles.
function* tries(o) {
    for (const d of o.wire ? [o.wire] : SIZES) {
        if (o.diameter) { yield [d, o.diameter]; continue; }
        for (let c = 4; c <= 16.001; c *= 1.06) { const D = Math.round(c * d * 10) / 10; if (!fits(o, D, d).length) yield [d, D]; }
    }
}
const life = (n) => (n === Infinity ? 'It bears that for ever.' : n < 1e3 ? 'It breaks before a thousand cycles.' : `It lasts some ${n.toExponential(1).replace('e+', 'e')} cycles.`);
const lastFault = (n, wanted) => (n < wanted ? [`it lasts ${n < 1e3 ? 'less than 1000' : n.toExponential(1).replace('e+', 'e')} cycles and ${wanted.toExponential(0).replace('e+', 'e')} are wanted: thicker wire, a smaller swing or peened: true`] : []);
const mass = (wire, long, density) => Math.PI / 4 * wire * wire * long * density * 1e-6;

/**
 * A spring that is pushed together, between two points. `inside` and `outside` are the room
 * (mm); `guided` when it is on a rod or in a bore, so that it may be slender. The answer is
 * lib/mechanism's spring and beside it { stresses: [low, high, closed], life, safety, rings
 * (Hz, by itself; keep machines below a thirteenth of it), mass (g) }.
 */
export function compression(o) {
    const { material = 'steel', cycles = 1e4, guided = false, peened = false, length } = o, rate = points(o, 'compression'), [G, , density] = need(WIRES, material, 'compression'), [F1, L1] = o.low, [F2, L2] = o.high, free = L1 + F1 / rate, list = [];
    const look = (d, D, n) => {
        const C = D / d, k = G * d ** 4 / (8 * D ** 3 * n), solid = d * (n + 3), gap = (0.0015 * D * D / d + 0.1 * d) * n * (cycles > 1e4 ? 1.5 : 1), at = (F) => (C + 0.5) / (C - 0.75) * 8 * F * D / (Math.PI * d ** 3);
        const may = 0.5 * tensile(d, material), s = [at(F1), at(F2), at(k * (free - solid))], n1 = lasting(d, material, s[0], s[1], peened, true), g = mass(d, Math.PI * D * (n + 2), density), slender = free / D > 5.26;
        const faults = [...fits(o, D, d), ...(solid + gap > L2 ? [`its coils touch at ${mm(solid)} mm, too near to the ${L2} it is pushed to`] : []), ...(s[1] > may ? [`${three(s[1])} N/mm2 at the greater force; ${three(may)} are borne`] : []),
            ...(s[1] <= may && s[2] > 0.56 * tensile(d, material) ? ['pushed until its coils touch it stays shorter: put a stop before that'] : []), ...(slender && !guided ? ['it is slender and bends out sideways: a rod in it or a bore round it, and guided: true'] : []), ...lastFault(n1, cycles)];
        return { d, D, n, tried: { faults, stresses: s, life: n1, safety: may / s[1], slender, mass: g, rings: 0.5 * Math.sqrt(k * 1000 / (mass(d, Math.PI * D * n, density) / 1000)) } };
    };
    for (const [d, D] of tries(o)) {
        const n = o.coils || G * d ** 4 / (8 * D ** 3 * rate);
        if ((n >= 2 && n <= 60 && d * (n + 3) < Math.min(L2, free) && D / d >= 3) || (o.wire && o.diameter && o.coils)) list.push(look(d, D, n));
    }
    const { d, D, n, tried } = best('compression', list), made = pushed({ wire: d, diameter: D, coils: n, free, length: length || free, material });
    if (Math.abs(made.rate / rate - 1) > 0.02) tried.faults.push(`its rate is ${three(made.rate)} N/mm and ${three(rate)} are asked for`);
    const got = answer(tried, [`${material} wire ${d}, ${D} to its middle, ${three(n)} coils that work, ${mm(free)} long, ${three(made.rate)} N/mm, ${three(tried.mass)} g.`, `${three(tried.stresses[1])} N/mm2 at ${F2} N, ${three(tried.safety)} times under what it bears. ${life(tried.life)}`], tried.faults);
    // Object.assign and no copy: the solid is made when it is asked for.
    return Object.assign(made, got, { bought: true, what: 'spring' });
}

// ── Pulled ──────────────────────────────────────────────────────────────────

/** Wound with its coils pressed on each other, this much stress is in it before it opens (N/mm2: least, most). */
const wound = (C) => { const mid = 231 / Math.exp(0.105 * C), off = 6.9 * (4 - (C - 3) / 6.5); return [mid - off, mid + off]; };
const helix = (R, turns, pitch, left) => { const n = Math.ceil(turns * 18); return Array.from({ length: n + 1 }, (_, i) => { const t = turns * i / n, a = 2 * Math.PI * t * (left ? -1 : 1); return [R * Math.cos(a), R * Math.sin(a), pitch * t]; }); };
/** Turned by half about the line across the coil's middle, by which one end becomes the other. */
const halfTurn = (R, turns, pitch, left) => { const a = Math.PI * turns * (left ? -1 : 1), u = [Math.cos(a), Math.sin(a)], h = pitch * turns; return ([x, y, z]) => { const k = 2 * (x * u[0] + y * u[1]); return [k * u[0] - x, k * u[1] - y, h - z]; }; };
/** The wire along several runs of places, one after another, lifted by z. */
function wireAlong(d, runs, z) {
    const path = [];
    for (const run of runs) for (const p of run) path.push([p[0], p[1], p[2] + z]);
    if (path.length < 2 || !path.every((p) => p.every(Number.isFinite))) throw new Error(`elements: a spring's wire has ${runs.map((r) => r.length).join(', ')} places, ${path.filter((p) => !p.every(Number.isFinite)).length} of them nowhere`);
    return bro.cad.sweep(bro.cad.circle(d / 2), path, { spline: true, name: 'spring' });
}
/** How far a loop's middle stands off the last coil. */
const hookOf = (D, d) => Math.max(0.4 * D, 0.17 * D + 1.3 * d);

/**
 * A spring that is pulled, a loop as wide as its coils at each end; lengths are from inside to
 * inside of the loops. { rate, initial (N, before it opens), free, stresses: [low, high in the
 * coils, bending in the hook, twist in the hook], life, safety, neck (mm its loops stand off) }.
 * It stands on z, the lower loop's inside at z = 0, drawn as long as `length`.
 */
export function extension(o) {
    const { material = 'steel', cycles = 1e4, peened = false, left = false } = o, rate = points(o, 'extension'), [G, E, density] = need(WIRES, material, 'extension'), [F1, L1] = o.low, [F2, L2] = o.high, list = [];
    const base = (D, d, n) => 1.02 * d * n + 2 * (hookOf(D, d) + (D - d) / 2);
    const look = (d, D, n, F0, neck) => {
        const C = D / d, bend = (C + 0.5) / (C - 0.75), at = (F) => bend * 8 * F * D / (Math.PI * d ** 3), Rm = tensile(d, material);
        // The hook is bent at its top and twisted where it leaves the coils, by a quarter of the coil's width there.
        const hook = (F) => F * ((4 * C * C - C - 1) / (4 * C * (C - 1)) * 16 * D / (Math.PI * d ** 3) + 4 / (Math.PI * d * d)), twist = (F) => (2 * C - 1) / (2 * C - 2) * 8 * F * D / (Math.PI * d ** 3);
        const s = [at(F1), at(F2), hook(F2), twist(F2)], safety = Math.min(0.45 * Rm / s[1], 0.75 * Rm / s[2], 0.4 * Rm / s[3]), first = Math.min(lasting(d, material, s[0], s[1], peened, true), lasting(d, material, hook(F1), s[2], peened, false));
        const faults = [...fits(o, D, d), ...(safety < 1 ? [`${0.75 * Rm / s[2] <= safety + 1e-9 ? `its hook is bent with ${three(s[2])} N/mm2 and bears ${three(0.75 * Rm)}` : `its coils have ${three(s[1])} N/mm2 and bear ${three(0.45 * Rm)}`}`] : []), ...lastFault(first, cycles)];
        const range = wound(C).map((t) => Math.PI * d ** 3 * t / (8 * D));
        if (F0 < range[0] * 0.99 || F0 > range[1] * 1.01) faults.push(`it would have to be wound with ${three(F0)} N in it, and ${three(range[0])} to ${three(range[1])} can be`);
        if (neck < -1e-6) faults.push(`its coils and loops are ${mm(base(D, d, n))} mm long, more than it may be`);
        return { d, D, n, neck: Math.max(0, neck), tried: { faults, initial: F0, stresses: s, life: first, safety, mass: mass(d, Math.PI * D * (n + 2) + 2 * Math.max(0, neck), density) } };
    };
    for (const [d, D] of tries(o)) {
        // The hooks give as much as a part of a coil.
        const n = o.coils || G * d ** 4 / (8 * D ** 3 * rate) - G / E, given = !!(o.wire && o.diameter && o.coils);
        if (!given && !(n >= 3 && n <= 200)) continue;
        const [lo, hi] = wound(D / d).map((t) => Math.PI * d ** 3 * t / (8 * D)), len = base(D, d, n), exact = F1 - rate * (L1 - len), F0 = Math.min(F1, hi, Math.max(lo, exact)), neck = (L1 - (F1 - F0) / rate - len) / 2;
        if (given || (F0 >= lo && neck >= -1e-6 && neck < 0.6 * L1)) list.push(look(d, D, n, F0, neck));
    }
    const { d, D, n, neck, tried } = best('extension', list), k = G * d ** 4 / (8 * D ** 3 * (n + G / E)), free = base(D, d, n) + 2 * neck, long = o.length || free, R = D / 2, F0 = tried.initial;
    if (long < free - 1e-6) throw new RangeError(`elements.extension: it is ${mm(free)} mm long without load, and not ${long}`);
    const make = () => {
        const pitch = 1.02 * d + (long - free) / n, up = hookOf(D, d) + neck, top = pitch * n, turned = halfTurn(R, n, pitch, left), way = left ? -1 : 1, a = 2 * Math.PI * n * way, end = a + 50 * RAD * way, e = [Math.cos(end), Math.sin(end)], hook = [];
        // From going round to going up, along a curve that has both ways at its ends.
        // A short neck is part of that curve; a longer one is straight.
        const run = neck < 0.35 * R ? 0 : neck, P = [R * Math.cos(a), R * Math.sin(a), top], Q = [R * e[0], R * e[1], top + up - run], l = R * 0.95, U = [-Math.sin(a) * l * way, Math.cos(a) * l * way, 0.15 * l], V = [0, 0, l];
        for (let i = 1; i <= 5; i++) { const t = i / 5, t2 = t * t, t3 = t2 * t; hook.push(P.map((v, c) => v * (2 * t3 - 3 * t2 + 1) + U[c] * (t3 - 2 * t2 + t) + Q[c] * (3 * t2 - 2 * t3) + V[c] * (t3 - t2))); }
        const straight = Math.ceil(run / (0.35 * R));
        for (let i = 1; i <= straight; i++) hook.push([Q[0], Q[1], Q[2] + run * i / straight]);
        for (let f = 18; f <= 198; f += 18) hook.push([R * Math.cos(f * RAD) * e[0], R * Math.cos(f * RAD) * e[1], top + up + R * Math.sin(f * RAD)]);
        const low = hook.map(turned).reverse(), z = up + R - d / 2;
        return wireAlong(d, [low, helix(R, n, pitch, left), hook], z);
    };
    if (Math.abs(k / rate - 1) > 0.02) tried.faults.push(`its rate is ${three(k)} N/mm and ${three(rate)} are asked for`);
    const got = answer(tried, [`${material} wire ${d}, ${D} to its middle, ${three(n)} coils, ${mm(free)} inside its loops, ${three(F0)} N before it opens and ${three(k)} N/mm from there, ${three(tried.mass)} g.`, `At ${F2} N ${three(tried.stresses[1])} N/mm2 in the coils and ${three(tried.stresses[2])} in the hooks, ${three(tried.safety)} times under what they bear. ${life(tried.life)}`], tried.faults);
    let solid = null;
    return Object.assign({ get solid() { return (solid ||= make()); } }, got, { rate: k, wire: d, diameter: D, coils: n, free, length: long, neck, longest: L2, force: (l) => (l <= free ? 0 : F0 + k * (l - free)), note: `spring, pulled, ${d}x${D} ${three(k)} N/mm`, options: { density }, bought: true, what: 'spring' });
}

// ── Turned ──────────────────────────────────────────────────────────────────

/**
 * A spring that is wound up by two straight legs of `arm` mm; `open` is the angle between
 * them without load, seen along its axis. { rate (N mm a degree), stresses, life, safety,
 * rod (the thickest that goes through it wound up) }. It stands on z = 0 about z, drawn
 * `turned` degrees wound, the lower leg from [D/2, 0] toward -y.
 */
export function torsion(o) {
    const { material = 'steel', cycles = 1e4, peened = false, left = false, open = 180, arm = 20, turned = 0 } = o, rate = points(o, 'torsion'), [, E, density] = need(WIRES, material, 'torsion'), [M1] = o.low, [M2, A2] = o.high, list = [];
    // Its legs are apart by what its last coil is short of a whole turn.
    const rest = ((((180 - open) % 360) + 360) % 360) / 360, active = (D, n) => n + 2 * arm / (3 * Math.PI * D), per = (d, D, n) => E * d ** 4 / (3888 * D * active(D, n)), wind = M2 / rate;
    const look = (d, D, n) => {
        const C = D / d, at = (M) => (4 * C * C - C - 1) / (4 * C * (C - 1)) * 32 * M / (Math.PI * d ** 3), Rm = tensile(d, material), s = [at(M1), at(M2)], n1 = lasting(d, material, s[0], s[1], peened, false), rod = (D * n / (n + wind / 360) - d) * 0.95;
        const faults = [...fits({ outside: o.outside }, D, d), ...(o.inside && rod < o.inside - 1e-9 ? [`wound up it takes a rod of ${mm(rod)} mm, and ${o.inside} are to go through`] : []), ...(s[1] > 0.7 * Rm ? [`${three(s[1])} N/mm2 at the greater moment; ${three(0.7 * Rm)} are borne`] : []), ...lastFault(n1, cycles)];
        return { d, D, n, tried: { faults, stresses: s, life: n1, safety: 0.7 * Rm / s[1], rod, mass: mass(d, Math.PI * D * n + 2 * arm, density) } };
    };
    if (o.wire && o.diameter && o.coils) list.push(look(o.wire, o.diameter, o.coils));
    else for (const d of o.wire ? [o.wire] : SIZES) for (let k = 2; k <= 30; k++) {
        const n = k + rest;
        // The width that has the rate: D times the coils that work is known.
        const D = (E * d ** 4 / (3888 * rate) - 2 * arm / (3 * Math.PI)) / n;
        if (D / d >= 4 && D / d <= 16) list.push(look(d, D, n));
    }
    const { d, D, n, tried } = best('torsion', list), k = per(d, D, n);
    const make = () => {
        const turns = n + turned / 360, R = D * n / turns / 2, pitch = 1.02 * d, way = left ? -1 : 1, back = halfTurn(R, turns, pitch, left), step = Math.ceil(arm / (0.4 * R)), slope = pitch / (2 * Math.PI * R);
        const first = Array.from({ length: step }, (_, i) => { const s = arm * (step - i) / step; return [R, -s * way, -s * slope]; }), body = helix(R, turns, pitch, left), last = first.map(back).reverse();
        const lowest = Math.min(...first.map((p) => p[2])) - d / 2;
        return wireAlong(d, [first, body, last], -lowest);
    };
    if (Math.abs(k / rate - 1) > 0.02) tried.faults.push(`its rate is ${three(k)} N mm a degree and ${three(rate)} are asked for`);
    const got = answer(tried, [`${material} wire ${d}, ${mm(D)} to its middle, ${three(n)} coils, legs of ${arm} mm, ${three(k)} N mm a degree, ${three(tried.mass)} g.`, `${three(tried.stresses[1])} N/mm2 at ${three(A2)} degrees, ${three(tried.safety)} times under what it bears; a rod of ${mm(tried.rod)} mm goes through it. ${life(tried.life)}`], tried.faults);
    let solid = null;
    return Object.assign({ get solid() { return (solid ||= make()); } }, got, { rate: k, wire: d, diameter: D, coils: n, arm, moment: (degrees) => k * degrees, note: `spring, turned, ${d}x${mm(D)} ${three(k)} N mm/deg`, options: { density }, bought: true, what: 'spring' });
}
