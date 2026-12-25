// lib/mechanism/gears.js — spur gears as a rack cutter would make them: the flanks are
// involutes, the roots the way that the cutter's round corner takes, undercut where few
// teeth make it so. A tooth of every gear is on +x, and its axis is z.

import { bored } from './standard.js';

const RAD = Math.PI / 180, TAU = 2 * Math.PI;
/** The involute function, tan a - a, and the angle that has it. */
export const inv = (a) => Math.tan(a) - a;
export function angleOf(v) {
    let a = Math.cbrt(3 * v) || 0;
    a = Math.min(a, 1.4);
    for (let i = 0; i < 40; i++) { const t = Math.tan(a), d = (t - a - v) / (t * t || 1e-12); a -= d; if (Math.abs(d) < 1e-15) break; }
    return a;
}

function sizes(teeth, o) {
    const { module = 2, angle = 20, shift = 0, backlash = 0, addendum = 1, dedendum = 1.25, round = 0.38 } = o;
    // A bevel gear's teeth are those of a larger spur gear whose number is no whole one (lib/elements).
    if (!(Number.isInteger(teeth) || o.virtual) || !(teeth >= 5)) throw new RangeError('mechanism.gear: a whole number of teeth, five or more');
    if (!(module > 0) || !(angle > 5 && angle < 35)) throw new RangeError('mechanism.gear: a module above nothing and a pressure angle of 5 to 35 degrees');
    const a = angle * RAD, r = module * teeth / 2;
    return { module, angle, a, r, rb: r * Math.cos(a), ra: r + module * (addendum + shift), rf: r - module * (dedendum - shift), shift, backlash, dedendum, round };
}

/** Half a gap between teeth, from its middle outward: points as [radius, angle from the middle], root and flank. */
export function halfGap(teeth, o) {
    const g = sizes(teeth, o), { module: m, a, r, rb, ra } = g, sin = Math.sin(a), cos = Math.cos(a), tan = sin / cos;
    // The cutter's round corner, no larger than there is room for.
    const most = (Math.PI / 4 - g.dedendum * tan) * m / (1 / cos - tan), rho = Math.max(0, Math.min(g.round * m, most * 0.98, g.dedendum * m * 0.9));
    const deep = g.dedendum * m - rho, d = deep - g.shift * m, wide = Math.PI * m / 4 - deep * tan - rho / cos, w0 = Math.PI * m / 4 - g.shift * m * tan, thin = g.backlash / (4 * r);
    const polar = (x, y, s) => [Math.hypot(x, y), Math.atan2(x, y) - s / r + thin];
    // The corner's centre is at u beside the pitch point and d below it; what it cuts is on the line through both.
    // With much shift the centre is above the pitch line, and the line comes from the other side.
    const root = (u) => { const l = (Math.hypot(u, d) || 1) * (d < 0 ? -1 : 1); return polar(u + rho * u / l, r - d - rho * (d / l), u - wide); };
    const flank = (R) => { const t = r * sin - Math.sqrt(Math.max(0, R * R - rb * rb)); return polar(t * cos, r - t * sin, t / cos - w0); };
    let last = d / tan, begins = Math.hypot(rb, Math.max(0, r * sin - (d + rho * sin) / sin));
    const under = (d + rho * sin) / sin > r * sin;
    if (under) {
        // The corner has cut into the flank: they part where the two are one.
        const over = (u) => { const [R, f] = root(u); return R < rb ? 1 : f - flank(R)[1]; };
        let lo = 0, hi = null;
        for (let i = 1; i <= 400; i++) { const u = last * i / 400; if (over(u) <= 0) { hi = u; break; } lo = u; }
        if (hi === null) throw new RangeError(`mechanism.gear: ${teeth} teeth of ${g.angle} degrees are cut away at the root; shift the cutter out by ${Math.max(0.05, 1 - teeth * sin * sin / 2).toFixed(2)} or more`);
        for (let i = 0; i < 50; i++) { const u = (lo + hi) / 2; if (over(u) <= 0) hi = u; else lo = u; }
        last = hi;
        begins = Math.max(rb, root(last)[0]);
    }
    const tip = flank(ra)[1], half = Math.PI / teeth;
    if (tip > half - 0.02 * m / ra) throw new RangeError(`mechanism.gear: the teeth come to a point below ${ra.toFixed(2)} mm; shift less, or make them shorter with addendum`);
    if (begins >= ra) throw new RangeError('mechanism.gear: nothing is left of the flanks');
    const roots = Array.from({ length: 7 }, (_, i) => root(last * i / 6)), n = 8;
    // Even along the line of action, which has the points closer where the flank bends more.
    const roll = (R) => Math.sqrt(Math.max(0, R * R - rb * rb)), from = roll(begins), to = roll(ra);
    const flanks = Array.from({ length: n + 1 }, (_, i) => flank(Math.hypot(rb, from + (to - from) * i / n)));
    // One place for both ends that meet.
    flanks[0] = roots[6];
    // Every second place is enough for teeth that are lofted, whose faces cost by their places.
    const some = (list) => (o.coarse ? list.filter((_, i) => i % 2 === 0) : list);
    return { ...g, roots: some(roots), flanks: some(flanks), under, begins };
}

/** The outline of a gear, from what a rack cutter leaves. */
export function gearOutline(teeth, options = {}) {
    const g = halfGap(teeth, options), step = TAU / teeth, at = (R, f) => [R * Math.cos(f), R * Math.sin(f)];
    const p = bro.cad.path(at(g.roots[0][0], -step / 2 + g.roots[0][1]));
    for (let i = 0; i < teeth; i++) {
        const lo = (i - 0.5) * step, hi = (i + 0.5) * step, tip = g.flanks[g.flanks.length - 1], up = (l) => l.slice(1).map(([R, f]) => at(R, lo + f)), down = (l) => l.slice(0, -1).reverse().map(([R, f]) => at(R, hi - f));
        p.spline(up(g.roots), 'root').spline(up(g.flanks), 'flank');
        p.arc(at(tip[0], hi - tip[1]), { center: [0, 0] }, 'tip');
        p.spline(down(g.flanks), 'flank').spline(down(g.roots), 'root');
        // From one gap's middle to the next; the last piece ends where the first began.
        if (g.roots[0][1] > 1e-7) p.arc(i === teeth - 1 ? at(g.roots[0][0], -step / 2 + g.roots[0][1]) : at(g.roots[0][0], hi + g.roots[0][1]), { center: [0, 0] }, 'root');
    }
    return p.close();
}

/**
 * A spur gear, `width` thick from z = 0, or a rough disc of its pitch circle with `plain`:
 * for trying a machine out, and for pictures. `bore`, `key` (a keyway for the bore's size),
 * `hub: { diameter, length }` above, `web: { thickness, rim, hub }` thinner between.
 * `backlash` is what the pair has at the pitch circle, half of it cut from this gear.
 */
export function gear(teeth, options = {}) {
    const { width = 10, bore = 0, key = false, hub = null, web = null, plain = false, name = 'gear' } = options, g = sizes(teeth, options);
    const body = plain ? bro.cad.circle(g.r) : gearOutline(teeth, options), hole = bore ? bored(bore, key) : null;
    if (bore && bore / 2 > g.rf - g.module) throw new RangeError(`mechanism.gear: a bore of ${bore} leaves too little under the teeth, whose roots are at ${(2 * g.rf).toFixed(2)}`);
    let solid = bro.cad.extrude(hole && !hub ? body.with(hole) : body, width, { name });
    if (web) {
        const inner = (web.hub || (hub ? hub.diameter : bore * 1.7)) / 2, outer = g.rf - (web.rim || 2.5 * g.module), deep = (width - web.thickness) / 2;
        if (!(outer > inner && deep > 0)) throw new RangeError('mechanism.gear: there is no room for the web');
        const ring = (z) => bro.cad.extrude(bro.cad.circle(outer).with(bro.cad.circle(inner)), deep + 1, { offset: z, name: 'web' });
        solid = solid.subtract(ring(-1), ring(width - deep));
    }
    if (hub) {
        solid = solid.add(bro.cad.cylinder(hub.diameter / 2, hub.length + 1, { at: [0, 0, width - 1], name: 'hub' }));
        if (hole) solid = solid.subtract(bro.cad.extrude(hole, width + hub.length + 2, { offset: -1, name: 'bore' }));
    }
    return { solid, teeth, module: g.module, width, radius: g.r, base: g.rb, tip: g.ra, root: g.rf, note: `gear m${g.module} z${teeth}`, options: { density: 7850 } };
}

/** A ring with teeth inside, `rim` thick behind them. A gap is on +x. */
export function ringGear(teeth, options = {}) {
    const { width = 10, rim, name = 'ring', plain = false } = options, m = options.module || 2, r = m * teeth / 2, outer = r + m * 1.25 + (rim || 3 * m);
    // The gaps of a ring are the teeth of a gear with its tips as far out as the ring's roots.
    const inside = plain ? bro.cad.circle(r) : gearOutline(teeth, { ...options, backlash: -(options.backlash || 0), addendum: 1.25, dedendum: 1, round: 0.05 });
    return { solid: bro.cad.extrude(bro.cad.circle(outer).with(inside), width, { name }), teeth, module: m, width, radius: r, tip: r - m, root: r + 1.25 * m, note: `ring m${m} z${teeth}`, options: { density: 7850 } };
}

/** A straight rack along x with its pitch line at y = 0, the teeth toward +y and a tooth on x = 0. */
export function rack(teeth, options = {}) {
    const { module: m = 2, angle = 20, width = 10, height = 2.5 * m, backlash = 0, name = 'rack' } = options, tan = Math.tan(angle * RAD), step = Math.PI * m, half = step / 4 - backlash / 4, low = 1.25 * m;
    const pts = [[-step / 2, -low - height]];
    for (let i = 0; i < teeth; i++) { const x = i * step; pts.push([x - half - low * tan, -low], [x - half + m * tan, m], [x + half - m * tan, m], [x + half + low * tan, -low]); }
    const end = (teeth - 0.5) * step;
    pts.splice(1, 0, [-step / 2, -low]);
    pts.push([end, -low], [end, -low - height]);
    return { solid: bro.cad.extrude(bro.cad.polygon(pts), width, { name }), teeth, module: m, width, pitch: step, note: `rack m${m} z${teeth}`, options: { density: 7850 } };
}

/**
 * How two gears run together. `shift` is [of the first, of the second]; `ring`: the second
 * has its teeth inside. Gives:
 *
 *   center      how far apart the axes are
 *   ratio       turns of the first to one of the second
 *   contact     how many teeth carry at once, on the mean: 1.2 or more to run well
 *   angle       the pressure angle as they run
 *   radii       of the circles that roll on each other
 *   phase(way, turned)   degrees the second is to be turned so that the teeth fit, `way`
 *               the direction from the first to it, `turned` how far the first is turned
 *   forces(torque)       along, apart and against each other, in N, from N mm on the first
 */
export function gearPair(z1, z2, { module: m = 2, angle = 20, shift = [0, 0], ring = false, addendum = 1 } = {}) {
    if (ring && z2 <= z1) throw new RangeError('mechanism.gearPair: a ring has more teeth than what runs in it');
    const a = angle * RAD, s = ring ? -1 : 1, sum = z2 * s + z1, run = angleOf(inv(a) + 2 * Math.tan(a) * (shift[0] + s * shift[1]) / sum), center = Math.abs(m * sum / 2 * Math.cos(a) / Math.cos(run));
    const reach = (z, x, k) => { const r = m * z / 2; return Math.sqrt(Math.max(0, (r + k * m * (addendum + x)) ** 2 - (r * Math.cos(a)) ** 2)); };
    const contact = (reach(z1, shift[0], 1) + s * reach(z2, s * shift[1], s) - s * center * Math.sin(run)) / (Math.PI * m * Math.cos(a));
    const r1 = center * z1 / Math.abs(sum), r2 = center * z2 / Math.abs(sum);
    return {
        center, ratio: z2 / z1, contact, angle: run / RAD, radii: [r1, r2],
        phase: (way = 0, turned = 0) => {
            const off = way - turned;    // from a tooth of the first to the line of centres
            // A gap of the second is to be where that tooth is; a ring's gaps begin on +x and go the same way round.
            const v = ring ? way - off * z1 / z2 : way + 180 + off * z1 / z2 - 180 / z2;
            return ((v + 180) % 360 + 360) % 360 - 180;
        },
        forces: (torque) => { const along = torque / r1; return { along, apart: along * Math.tan(run), total: along / Math.cos(run) }; },
    };
}
