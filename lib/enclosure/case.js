// lib/enclosure/case.js — the solids of a case: a base with what holds the parts, and a lid
// held by screws, by snaps, or slid in.

import { SIDES, planeOf, put } from './layout.js';
import { words } from './letters.js';

export const LIDS = ['screws', 'snaps', 'slide'];
/** How far a thin arm of a plastic may be bent again and again: the share that its skin gets longer. */
export const STRAIN = { PLA: 0.02, PETG: 0.03, ABS: 0.025, ASA: 0.025, TPU: 0.1 };
/** A screw cut into plastic: the hole for it, what it passes through, and its flat head, mm. */
export const SCREW = { 'M2': { d: 2, pilot: 1.6, clear: 2.4, head: 4 }, 'M2.5': { d: 2.5, pilot: 2.05, clear: 2.9, head: 5 }, 'M3': { d: 3, pilot: 2.5, clear: 3.4, head: 6 }, 'M4': { d: 4, pilot: 3.4, clear: 4.5, head: 8 } };
const LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30];
const screwOf = (size) => { const s = SCREW[size]; if (!s) throw new RangeError(`enclosure: a screw is one of ${Object.keys(SCREW).join(', ')}, not '${size}'`); return s; };

// Of a slide: how far the lid's edge goes into the wall, and of a snap: its arm, the gap to the wall and its hook.
const GROOVE = 1, SLIDE_GAP = 0.28;
const ARM = { thick: 1.4, gap: 0.25, hook: 0.8, wide: 10 };
/** How long a snap's arm is for its plastic to stand the bending. */
export const armFor = (plastic) => Math.max(6, Math.ceil(2 * Math.sqrt(1.5 * ARM.thick * (ARM.hook - ARM.gap) / (STRAIN[plastic] || 0.02))) / 2);

/** What a kind of lid asks of the room inside: { clear, lip, post, least }. */
export function wants(kind, { plastic, screw, ported, wide }) {
    const clear = { front: 0, right: 0, back: 0, left: 0 };
    if (kind === 'slide') return { clear: { front: GROOVE + 0.3, back: GROOVE + 0.3, left: GROOVE + 0.3, right: 0 }, lip: 0, post: 0, least: 0 };
    if (kind === 'screws') return { clear, lip: 3, post: screwOf(screw).pilot + 3.5, least: 8 };
    // Snaps on the two sides across from each other that have fewer ports; on the long ones, when it is all the same.
    const n = (a, b) => ported.filter((s) => s === a || s === b).length, fb = n('front', 'back'), lr = n('left', 'right'), sides = fb < lr || (fb === lr && wide) ? ['front', 'back'] : ['left', 'right'];
    for (const s of sides) clear[s] = ARM.gap + ARM.thick + 0.35;
    return { clear, lip: 3, post: 0, sides, least: armFor(plastic) + 3 * ARM.hook + 1 };
}

// The room inside from above, `by` smaller all round, without its corners where there are posts.
function inside({ lo, hi }, post, by, radius) {
    const { cad } = bro;
    if (!post) return cad.rect(hi[0] - lo[0] - 2 * by, hi[1] - lo[1] - 2 * by, { at: [lo[0] + by, lo[1] + by], corner: true, radius: Math.max(0, radius - by) });
    const x = [lo[0] + by, lo[0] + post + by, hi[0] - post - by, hi[0] - by], y = [lo[1] + by, lo[1] + post + by, hi[1] - post - by, hi[1] - by];
    return cad.polygon([[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 2], [0, 2], [0, 1], [1, 1]].map(([i, j]) => [x[i], y[j]]));
}

// An opening's outline, larger by `by`; with a roof where it has one.
function hole(o, by) {
    const w = o.w / 2 + by, d = o.z - o.h / 2 - by, u = o.z + o.h / 2, t = by * Math.tan(Math.PI / 8);
    if (!o.peak) return [[o.u - w, d], [o.u + w, d], [o.u + w, u + by], [o.u - w, u + by]];
    return [[o.u - w, d], [o.u + w, d], [o.u + w, u + t], [o.u + w - o.peak - by + t, u + o.peak + by], [o.u - w + o.peak + by - t, u + o.peak + by], [o.u - w, u + t]];
}
/** What is taken out of a wall of `thick` for an opening, with its outer edge cut back for the plug. */
function cutter(o, side, thick) {
    const { cad } = bro, plane = cad.plane(side), c = Math.min(o.chamfer === undefined ? 0.8 : o.chamfer, thick / 2), at = (h) => [0, 1, 2].map((i) => plane.origin[i] + plane.x[i] * o.u + plane.y[i] * o.z + plane.normal[i] * h);
    if (o.round) {
        const r = o.w / 2, bore = cad.cylinder(r, thick + 1, { at: at(-thick - 0.5), axis: plane.normal, name: o.name });
        return c > 0 ? bore.add(cad.cone(r, r + c + 0.5, c + 0.5, { at: at(-c), axis: plane.normal, name: o.name })) : bore;
    }
    const bore = cad.extrude(cad.polygon(hole(o, 0)), { from: -thick - 0.5, to: 0.5, plane, name: o.name });
    return c > 0 ? bore.add(cad.loft([{ outline: cad.polygon(hole(o, 0)), plane, offset: -c }, { outline: cad.polygon(hole(o, c + 0.5)), plane, offset: 0.5 }], { ruled: true, name: o.name })) : bore;
}

/** Slots side by side in a field [w, h] about `at`, as one outline: { outline, count, area }. */
export function slots(at, [w, h], { width = 2.2, rib = 2.2, upright = true } = {}) {
    const { cad } = bro, [run, long] = upright ? [w, h] : [h, w], n = Math.floor((run + rib) / (width + rib));
    if (n < 1 || long < 2 * width) throw new RangeError(`enclosure: a field of vents of ${w.toFixed(1)} × ${h.toFixed(1)} mm has no room for a slot`);
    const all = Array.from({ length: n }, (_, i) => { const s = (i - (n - 1) / 2) * (width + rib); return cad.slot(long - width, width / 2, { at: upright ? [at[0] + s, at[1]] : [at[0], at[1] + s], angle: upright ? 90 : 0 }); });
    return { outline: all.length > 1 ? all[0].with(...all.slice(1)) : all[0], count: n, area: n * ((long - width) * width + Math.PI * width * width / 4) };
}

// Where along a wall a snap has room: not over an opening, not in a corner; nearest to a quarter from each end.
function snapPlaces(side, { outer, openings, height }, radius, down) {
    const [lo, hi] = side === 'front' ? [outer.lo[0], outer.hi[0]] : side === 'back' ? [-outer.hi[0], -outer.lo[0]] : side === 'right' ? [outer.lo[1], outer.hi[1]] : [-outer.hi[1], -outer.lo[1]], half = ARM.wide / 2 + 1;
    const shut = openings.filter((o) => o.side === side && o.z + o.h / 2 + o.peak > height - down).map((o) => [o.u - o.w / 2 - half, o.u + o.w / 2 + half]), free = (u) => u >= lo + radius + half && u <= hi - radius - half && !shut.some(([a, b]) => u > a && u < b);
    const near = (want) => { for (let d = 0; d < hi - lo; d += 0.5) for (const u of [want - d, want + d]) if (free(u)) return u; return null; };
    const a = near(lo + (hi - lo) / 4), b = near(hi - (hi - lo) / 4);
    if (a === null) throw new RangeError(`enclosure: there is no room for a snap at the ${side}; hold the lid by screws, or let it slide`);
    return b - a > ARM.wide + 4 ? [a, b] : [near((lo + hi) / 2)];
}
// Something with one profile along a wall: `profile` in [out of the case, up], `wide` along it.
function alongWall(side, plane, u, inner, profile, wide, name) {
    const { cad } = bro, p = cad.plane(plane), at = [0, 1, 2].map((i) => p.origin[i] + p.x[i] * u - p.normal[i] * inner);
    // Upright is y for a plane whose normal is x × z.
    return cad.extrude(cad.polygon(profile), wide, { plane: { origin: at, x: p.normal, normal: [p.normal[1], -p.normal[0], 0] }, both: true, name });
}

/**
 * The base and the lid. `bare` and `bareLid` are without words, whose strokes are looked at by
 * themselves, and without the small hooks and ridges that spring out of the way when the case is
 * put together.
 */
export function build(plan, options) {
    const { cad } = bro, { cavity, outer, openings, height: H, things } = plan, { wall, floor, thick, lid: kind, screw, plastic, radius } = options, inner = Math.max(0, radius - wall), want = plan.wants, notes = [], hardware = [];
    const width = outer.hi[0] - outer.lo[0], depth = outer.hi[1] - outer.lo[1], round = Math.min(radius, width / 2, depth / 2), shell = cad.rect(width, depth, { at: outer.lo, corner: true, radius: round }), top = kind === 'slide' ? H + thick : H, all = H + thick;

    // The base.
    let base = cad.extrude(shell, { from: 0, to: top, name: 'case' }).subtract(cad.extrude(inside(cavity, want.post, 0, inner), { from: floor, to: top + 1, name: 'room' }));
    const rise = [], bores = [], heads = [];
    for (const t of things) {
        const z = floor + t.stand;
        if (t.hold === 'screws' || t.hold === 'snaps') {
            const d = t.holes.diameter, places = t.holes.at.map((h) => put(t, h));
            if (t.hold === 'screws') {
                const size = t.holes.screw || Object.keys(SCREW).filter((k) => SCREW[k].clear <= d + 0.25).pop() || 'M2', s = screwOf(size), deep = Math.min(z - 1, 10), long = LENGTHS.filter((l) => l <= deep + t.size[2] - 0.3).pop();
                for (const p of places) { rise.push(cad.cylinder(s.pilot / 2 + 1.5, t.stand + 0.5, { at: [...p, floor - 0.5], name: 'standoff' })); bores.push(cad.cylinder(s.pilot / 2, deep + 1, { at: [...p, z - deep], name: 'standoff hole' })); }
                if (long === undefined || long - t.size[2] < s.d) notes.push(`The standoffs of '${t.name}' are too low for an ${size} to hold: raise it with \`lift\``);
                hardware.push({ count: places.length, what: `${size} × ${long || LENGTHS[0]} screw`, for: t.name });
            } else {
                // A split peg: its halves bend together as the board goes over the head.
                const r = d / 2 - 0.12, over = 0.3, slit = Math.max(0.6, 0.35 * d), half = r - slit / 2, limb = Math.sqrt(1.5 * half * (over + 0.05) / (STRAIN[plastic] || 0.02)), up = z + t.size[2] + 0.15, foot = Math.max(floor, up - Math.max(limb, t.size[2] + 1));
                if (half < 0.6) notes.push(`The holes of '${t.name}' are ${d} mm wide: a split peg in them breaks easily; screws hold better`);
                if (up - foot < limb - 0.01) notes.push(`The pegs of '${t.name}' are short for ${plastic} and may break: raise it with \`lift\``);
                for (const p of places) {
                    rise.push(cad.cylinder(r + 1.6, t.stand + 0.5, { at: [...p, floor - 0.5], name: 'standoff' }), cad.cylinder(r, up - z + 0.5, { at: [...p, z - 0.5], name: 'peg' }));
                    heads.push(cad.revolve(cad.polygon([[0, -0.5], [r, -0.5], [r, 0], [r + over, over], [r - 0.35, over + 1.6], [0, over + 1.6]]), { plane: { origin: [...p, up], x: [1, 0, 0], normal: [0, -1, 0] }, name: 'peg head' }));
                    bores.push(cad.box(slit, 2 * r + 4, up + 3 - foot, { at: [...p, foot], name: 'slit' }));
                }
            }
        } else if (t.hold === 'fence') {
            // Four corners round what has no holes, and a block under it when it is lifted.
            const b = t.boxes[0], w = b.hi[0] - b.lo[0], d = b.hi[1] - b.lo[1], m = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2], high = t.stand + Math.min(4, t.size[2] / 2);
            const ring = cad.extrude(cad.rect(w + 3, d + 3, { at: m }).with(cad.rect(w + 0.6, d + 0.6, { at: m })), { from: floor - 0.5, to: floor + high, name: 'fence' });
            const crossing = [cad.box(w * 0.6, d + 6, high + 2, { at: [...m, floor], name: 'fence' }), cad.box(w + 6, d * 0.6, high + 2, { at: [...m, floor], name: 'fence' })];
            rise.push(ring.subtract(...crossing).intersect(cad.extrude(shell, { from: 0, to: top })));
            if (t.stand > 0) rise.push(cad.box(Math.max(2, w - 1), Math.max(2, d - 1), t.stand + 0.5, { at: [...m, floor - 0.5], name: 'block' }));
        }
    }
    if (rise.length) base = base.add(...rise);
    const posts = want.post ? [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => [i ? cavity.hi[0] - want.post / 2 + 0.6 : cavity.lo[0] + want.post / 2 - 0.6, j ? cavity.hi[1] - want.post / 2 + 0.6 : cavity.lo[1] + want.post / 2 - 0.6]) : [];
    const s = kind === 'screws' ? screwOf(screw) : null;
    if (s) {
        const long = LENGTHS.filter((l) => l - thick <= H - 1.8 && l <= 12).pop();
        for (const p of posts) bores.push(cad.cylinder(s.pilot / 2, long - thick + 2, { at: [...p, H - (long - thick) - 1], name: 'lid hole' }));
        hardware.push({ count: 4, what: `${screw} × ${long} screw, ${options.head} head`, for: 'the lid' });
    }

    // The lid.
    let lid, bare, catches = [], hooks = [], way = [0, 0, 1];
    if (kind === 'slide') {
        // Its edges slope by 45 degrees, wider below, in grooves at three sides; it comes in from the right.
        const plate = (by, right) => { const at = (z, k) => ({ outline: cad.polygon([[cavity.lo[0] - k, cavity.lo[1] - k], [right, cavity.lo[1] - k], [right, cavity.hi[1] + k], [cavity.lo[0] - k, cavity.hi[1] + k]]), offset: z }); return cad.loft([at(H, GROOVE - by), at(H + thick, GROOVE - by - thick)], { ruled: true, name: 'lid' }); };
        // The way in through the right wall is as wide above as the room, or the grooves would end in an edge at the top there.
        base = base.subtract(plate(0, outer.hi[0] + 2), cad.box(outer.hi[0] - cavity.hi[0] + 3, cavity.hi[1] - cavity.lo[1], thick + 1, { at: [cavity.hi[0] - 1, cavity.lo[1], H], centered: false, name: 'room' }));
        lid = plate(SLIDE_GAP, outer.hi[0]).intersect(cad.extrude(shell, { from: 0, to: all + 1 }));
        way = [1, 0, 0];
        // A low ridge on the right wall clicks into a groove under the lid; a notch is for the nail.
        // The groove is higher than wide, so that its roof holds itself up when the lid is printed, and far enough in
        // that two beads stand outside it.
        const long = Math.min(20, (cavity.hi[1] - cavity.lo[1]) / 2), mid = [Math.max(cavity.hi[0] + 0.5, Math.min((cavity.hi[0] + outer.hi[0]) / 2, outer.hi[0] - 1.6)), (cavity.lo[1] + cavity.hi[1]) / 2], ridge = (w, h, more = 0) => cad.extrude(cad.polygon([[-w, 0], [w, 0], [0, h]]), long + more, { plane: { origin: [...mid, H], x: [1, 0, 0], normal: [0, -1, 0] }, both: true, name: 'catch' });
        lid = lid.subtract(ridge(0.6, 0.7, 1), cad.box(1.6, long, 1, { at: [cavity.hi[0] - 4, mid[1], all - 0.8], name: 'nail' }));
        catches.push(ridge(0.5, 0.35));
    } else {
        const plate = cad.extrude(shell, { from: H, to: all, name: 'lid' }), gap = ARM.gap;
        if (kind === 'screws') {
            lid = plate.add(cad.extrude(inside(cavity, want.post, gap, inner).with(inside(cavity, want.post, gap + 1.2, inner)), { from: H - want.lip, to: H, name: 'lip' }));
            lid = lid.hole({ on: { origin: [0, 0, all], x: [1, 0, 0], normal: [0, 0, 1] }, at: posts, diameter: s.clear, ...(options.head === 'flat' ? { countersink: { diameter: Math.min(s.head + 0.4, s.clear + 2 * (thick - 1)) } } : {}), name: 'lid screw' });
        } else {
            const L = armFor(plastic), { hook, thick: a, wide } = ARM, arms = [], tabs = [];
            for (const side of SIDES) {
                const plane = planeOf(side, outer, all);
                if (want.sides.includes(side)) for (const u of snapPlaces(side, plan, round, L + 3 * hook + 1)) {
                    arms.push(alongWall(side, plane, u, wall, [[-gap - a, H - L - 3 * hook - 0.3], [-gap, H - L - 3 * hook - 0.3], [-gap, H + 0.5], [-gap - a, H + 0.5]], wide, 'snap'));
                    hooks.push(alongWall(side, plane, u, wall, [[-gap - 0.4, H - L - 3 * hook - 0.3], [-gap, H - L - 3 * hook - 0.3], [hook - gap, H - L - hook - 0.3], [hook - gap, H - L - hook], [-gap, H - L], [-gap - 0.4, H - L]], wide, 'hook'));
                    // The hook's place in the wall, 0.2 wider all round.
                    const q = hook - gap + 0.2, up = (x) => H - L - gap - x + 0.15, down = (x) => H - L - 3 * hook - 0.6 + 2 * (x + gap);
                    bores.push(alongWall(side, plane, u, wall, [[-1, down(-1)], [q, down(q)], [q, up(q)], [-1, up(-1)]], wide + 0.8, 'catch'));
                } else if (!want.sides.includes(side)) {
                    const [lo, hi] = side === 'front' || side === 'back' ? [cavity.lo[0], cavity.hi[0]] : [cavity.lo[1], cavity.hi[1]], m = (lo + hi) / 2 * (side === 'back' || side === 'left' ? -1 : 1);
                    tabs.push(alongWall(side, plane, m, wall, [[-gap - 1.2, H - want.lip], [-gap, H - want.lip], [-gap, H + 0.5], [-gap - 1.2, H + 0.5]], Math.min(30, (hi - lo) * 0.5), 'lip'));
                }
            }
            lid = plate.add(...arms, ...tabs);
        }
    }

    // Openings, vents and words, each through or into its own side.
    const lidCuts = [], cut = { lid: [], base: [] }, raised = { lid: [], base: [] }, thickOf = (side) => (side === 'lid' ? thick : side === 'floor' ? floor : wall);
    for (const o of openings) (o.side === 'lid' ? lidCuts : bores).push(cutter(o, planeOf(o.side, outer, all), thickOf(o.side)));
    let vented = 0;
    for (const v of plan.vents) { const d = thickOf(v.side), f = slots(v.at, v.size, v); vented += f.area; (v.side === 'lid' ? lidCuts : bores).push(cad.extrude(f.outline, { from: -d - 0.5, to: 0.5, plane: planeOf(v.side, outer, all), name: 'vent' })); }
    const texts = plan.texts.map((t) => {
        const w = words(t.text, t), d = t.depth === undefined ? 0.6 : t.depth, plane = planeOf(t.side, outer, all), shape = (t.turn ? w.outline.rotate(t.turn) : w.outline).move(...t.at), on = t.side === 'lid' ? 'lid' : 'base';
        if (!t.raised && d > thickOf(t.side) - 0.6) notes.push(`'${t.text}' is cut ${d} mm into ${thickOf(t.side)} mm`);
        if (t.raised && (t.side === 'floor' || (on === 'lid' && kind !== 'slide'))) notes.push(`'${t.text}' stands out of the side that lies on the bed: cut it in instead, or print that piece the other way up with supports`);
        (t.raised ? raised : cut)[on].push(cad.extrude(shape, { from: t.raised ? -0.3 : -d, to: t.raised ? d : 0.5, plane, name: 'words' }));
        return { ...t, width: w.width, stroke: w.stroke };
    });
    const worded = (s, on) => { if (cut[on].length) s = s.subtract(...cut[on]); return raised[on].length ? s.add(...raised[on]) : s; };
    // Heads of pegs and ridges come before the slits are cut through them.
    bare = bores.length ? base.subtract(...bores) : base;
    const extra = [...heads, ...catches], whole = extra.length ? (bores.length ? base.add(...extra).subtract(...bores) : base.add(...extra)) : bare;
    const bareLid = lidCuts.length ? lid.subtract(...lidCuts) : lid;
    return { base: worded(whole, 'base'), lid: worded(hooks.length ? bareLid.add(...hooks) : bareLid, 'lid'), bare, bareLid, way, notes, hardware, texts, vented, posts, top, all };
}
