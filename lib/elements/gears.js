// lib/elements/gears.js — helical and bevel gears drawn with lib/mechanism's true involute, and
// how bevel gears run together.

import { gearOutline, gearPair, halfGap } from '../mechanism/gears.js';
import { bored } from '../mechanism/standard.js';
import { above, answer, RAD, three, turned } from './say.js';
import { judge } from './teeth.js';

const across = (teeth, { module: m = 2, angle = 20, shift = 0, helix, backlash = 0 }) => { const cos = Math.cos(helix * RAD); return { module: m / cos, angle: Math.atan(Math.tan(angle * RAD) / cos) / RAD, shift: shift * cos, backlash: backlash / cos, addendum: cos, dedendum: 1.25 * cos, round: 0.38 * cos }; };

/**
 * A helical gear up from z = 0, a tooth of its lower face on +x. `helix` in degrees, above nothing
 * for a right-handed one; it runs with one of the other hand. `module` is across the teeth.
 * `double`: two halves of either hand, which push along the shaft not at all. `bore`, `key` and
 * `hub: { diameter, length }` as with a spur gear. `turns` (degrees) is how far the upper face is
 * turned to the lower one.
 */
export function helical(teeth, options = {}) {
    const { width = 10, helix = 20, module: m = 2, double = false, bore = 0, key = false, hub = null, name = 'gear' } = options;
    if (!(Math.abs(helix) > 0 && Math.abs(helix) <= 45)) throw new RangeError('elements.helical: a helix of up to 45 degrees; for none there is gear()');
    const o = across(teeth, { ...options, helix }), r = o.module * teeth / 2, tip = r + m * (1 + (options.shift || 0)), root = r - m * (1.25 - (options.shift || 0)), outline = gearOutline(teeth, { ...o, coarse: true }), half = double ? width / 2 : width, turns = half * Math.tan(helix * RAD) / r / RAD;
    if (bore && bore / 2 > root - m) throw new RangeError(`elements.helical: a bore of ${bore} leaves too little under the teeth, whose roots are at ${(2 * root).toFixed(2)}`);
    // Faces through sections 6 degrees apart are within some thousandths of the true helix.
    const n = Math.max(2, Math.ceil(Math.abs(turns) / 6)), rise = (from, to, z0) => bro.cad.loft(Array.from({ length: n + 1 }, (_, i) => ({ outline: outline.rotate(from + (to - from) * i / n), offset: z0 + half * i / n })), { name });
    let solid = double ? rise(0, turns, 0).add(rise(turns, 0, half)) : rise(0, turns, 0);
    if (hub) solid = solid.add(bro.cad.cylinder(hub.diameter / 2, hub.length + 1, { at: [0, 0, width - 1], name: 'hub' }));
    if (bore) solid = solid.subtract(bro.cad.extrude(bored(bore, key), width + (hub ? hub.length : 0) + 2, { offset: -1, name: 'bore' }));
    return { solid, teeth, module: m, helix, width, radius: r, tip, root, turns: double ? 0 : turns, note: `helical gear m${m} z${teeth} ${Math.abs(helix)}° ${double ? 'double' : helix > 0 ? 'right' : 'left'}`, options: { density: 7850 } };
}

/** How two helical gears run together: lib/mechanism's `gearPair` across the shaft, with `helix`; the second has the other hand. */
export function helicalPair(z1, z2, options = {}) {
    const { helix = 20, shift = [0, 0], module: m = 2, angle = 20 } = options, o = across(z1, { module: m, angle, helix }), cos = Math.cos(helix * RAD), p = gearPair(z1, z2, { module: o.module, angle: o.angle, shift: shift.map((x) => x * cos), addendum: cos });
    return { ...p, forces: (torque) => { const f = p.forces(torque); return { ...f, thrust: f.along * Math.tan(helix * RAD), total: Math.hypot(f.along, f.apart, f.along * Math.tan(helix * RAD)) }; } };
}

// ── Bevel ───────────────────────────────────────────────────────────────────

const conesOf = (z1, z2, axes) => { const s = axes * RAD, a = Math.atan2(Math.sin(s), z2 / z1 + Math.cos(s)); return [a, s - a]; };

/**
 * A straight bevel gear for a pair whose axes meet under `axes` degrees, `mate` the other's
 * teeth. Its teeth are those of a spur gear on the cone square to its own (Tredgold), all lines
 * going to the point where the axes meet. It stands with its back on z = 0, a tooth on +x, and
 * that point is at z = `apex`. `module` is at the large end; `back` how thick it is under the teeth.
 */
export function bevel(teeth, { mate, module: m = 2, width, axes = 90, angle = 20, backlash = 0, bore = 0, key = false, hub = null, back = 1.5 * m, name = 'gear' } = {}) {
    above(mate, 'mate, the teeth of the other bevel gear');
    const d = conesOf(teeth, mate, axes)[0], sin = Math.sin(d), cos = Math.cos(d), r0 = m * teeth / 2, long = r0 / sin, z0 = r0 * cos / sin, w = width || Math.min(long / 3, 10 * m);
    if (!(cos > 0.05)) throw new RangeError(`elements.bevel: with ${teeth} teeth on ${mate} its cone is all but flat; fewer teeth, or axes under a smaller angle`);
    if (w > long * 0.4) throw new RangeError(`elements.bevel: ${w} mm wide is too much for a cone ${long.toFixed(1)} long; a third of it is usual`);
    // Places on its back cone, `out` mm along that from the pitch circle, for a gear drawn k times as large.
    const place = (out, k) => [k * (r0 + out * cos), k * (z0 - out * sin)], small = (long - w) / long, over = 1.4 * m, under = 1.25 * m;
    const [tr, tz] = place(m, 1), [rr, rz] = place(-under, 1), [sr, sz] = place(-under, small), top = rz + back;
    if (!(place(over, small)[1] > 0)) throw new RangeError('elements.bevel: its teeth go past the point where the axes meet; more teeth or a smaller module');
    const g = halfGap(teeth / cos, { module: m, angle, backlash, virtual: true, coarse: true }), step = 2 * Math.PI / teeth;
    // A place of the developed cone, carried along its line to the plane at z.
    const flat = (z) => {
        const at = ([R, f], from, s) => { const out = R - r0 / cos, r = (r0 + out * cos) * z / (z0 - out * sin), a = from + s * f / cos; return [r * Math.cos(a), r * Math.sin(a)]; };
        const line = (list, from, s) => list.map((p) => at(p, from, s)), tip = g.flanks[g.flanks.length - 1], first = at(g.roots[0], -step / 2, 1), p = bro.cad.path(first);
        for (let i = 0; i < teeth; i++) {
            const lo = (i - 0.5) * step, hi = (i + 0.5) * step;
            p.spline(line(g.roots.slice(1), lo, 1), 'root').spline(line(g.flanks.slice(1), lo, 1), 'flank').arc(at(tip, hi, -1), { center: [0, 0] }, 'tip');
            p.spline(line(g.flanks.slice(0, -1).reverse(), hi, -1), 'flank').spline(line(g.roots.slice(0, -1).reverse(), hi, -1), 'root');
            if (g.roots[0][1] > 1e-7) p.arc(i === teeth - 1 ? first : at(g.roots[0], hi, 1), { center: [0, 0] }, 'root');
        }
        return p.close();
    };
    const low = Math.min(sz, place(over, small)[1]) * 0.98, high = top + 1, cad = bro.cad;
    const blank = turned(cad.path([0, sz]).line([sr, sz], 'front').line(place(over, small), 'small').line(place(over, 1), 'over').line([rr, rz], 'large').line([rr, top], 'rim').line([0, top], 'back').close(), 'blank');
    let solid = cad.loft([{ outline: flat(low), offset: low }, { outline: flat(high), offset: high }], { ruled: true, name }).intersect(blank).rotate('x', 180).move(0, 0, top);
    if (hub) solid = solid.add(cad.cylinder(hub.diameter / 2, hub.length + 1, { at: [0, 0, -hub.length], name: 'hub' }));
    if (bore) solid = solid.subtract(cad.extrude(bored(bore, key), top + (hub ? hub.length : 0) + 2, { offset: -(hub ? hub.length : 0) - 1, name: 'bore' }));
    return { solid, teeth, module: m, width: w, cone: d / RAD, radius: r0, tip: tr, tall: top - tz, apex: top, long, note: `bevel gear m${m} z${teeth} for z${mate}`, options: { density: 7850 } };
}

/**
 * How two bevel gears run together and, with `torque` (N mm on the first) and `rpm`, whether they
 * hold; `width` and the rest as with `gearStrength`.
 *
 *   cones, ratio, virtual   degrees of each cone; the teeth of spur gears like them
 *   place(a, b)      for two gears as `bevel` gives them: { at, rotate, turn } of the second, the first
 *                    standing as it was made: turned by `turn` about its own axis, then `rotate`, then to `at`
 *   forces(torque)   { along, first: { radial, thrust }, second: { radial, thrust } } in N
 */
export function bevelPair(z1, z2, { module: m = 2, width, axes = 90, angle = 20, torque, rpm = 100, hours = 10000, materials = ['C45', 'C45'], quality = 'cut', shock = 1.25, spread = 1.4, target = 1.4, survival = 0.99 } = {}) {
    const [a, b] = conesOf(z1, z2, axes), long = m * z1 / 2 / Math.sin(a), w = width || Math.min(long / 3, 10 * m), mean = 1 - w / long / 2, r = m * z1 / 2 * mean, tan = Math.tan(angle * RAD), virtual = [z1 / Math.cos(a), z2 / Math.cos(b)];
    const forces = (t) => { const along = t / r, one = (d) => ({ radial: along * tan * Math.cos(d), thrust: along * tan * Math.sin(d) }); return { along, first: one(a), second: one(b) }; };
    const place = (p, q) => ({ turn: z2 % 2 ? 0 : 180 / z2, rotate: ['y', -axes], at: [q.apex * Math.sin(axes * RAD), 0, p.apex - q.apex * Math.cos(axes * RAD)] });
    const base = { cones: [a / RAD, b / RAD], ratio: z2 / z1, virtual, width: w, long, forces, place }, line = `${z1} and ${z2} teeth of module ${m} on cones of ${three(a / RAD)} and ${three(b / RAD)} degrees, ${three(w)} wide.`;
    if (!torque) return answer(base, [line], []);
    // As the spur gears of the middle of their teeth.
    const u = virtual[1] / virtual[0], got = judge({ load: torque / r, speed: 2 * Math.PI * r * rpm / 60000, module: m * mean, width: w, virtual, turns: [60 * rpm * hours, 60 * rpm * hours * z1 / z2], diameter: 2 * r / Math.cos(a), ratio: (u + 1) / u, zone: Math.sqrt(2 / (Math.cos(angle * RAD) * Math.sin(angle * RAD))), angle, shift: [0, 0], materials, quality, shock, spread, target, survival, names: [`the gear of ${z1}`, `the gear of ${z2}`] }), g = got.gears, f = forces(torque);
    return answer({ ...got, ...base }, [line, `Bending holds ${three(g[0].root)} and ${three(g[1].root)} times over, the flanks (${three(got.pressure)} N/mm2) ${three(g[0].flank)} and ${three(g[1].flank)}, for ${hours} hours.`, `The first is pushed ${three(f.first.thrust)} N along its shaft and the second ${three(f.second.thrust)}, away from where the axes meet.`], got.faults);
}
