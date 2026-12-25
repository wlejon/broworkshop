// scene.js: a garden as meshes, as it is after some years and in a month: the land with its banks, paving, fences,
// hedges, trees and beds with their leaves and flowers. In the form of garden.js, for Stage.

import { ball, dice, grass, GRASS, Heap, limb, paved } from '../garden.js';
import { add, areaOf, boxOf, centroidOf, dist, edgesOf, forward, inside, left, mid, offRing, sub, triangulate, unit } from '../plane.js';
import { hash } from '../dressing.js';
import { FLOWERS, HEDGES, hedgeAt, lookOf, northern, sizeAt, TREES } from './plants.js';

// Grass by the month, January first: how straw-coloured and how fresh.
const DRY = [0.45, 0.5, 0.35, 0.1, 0, 0.05, 0.2, 0.3, 0.2, 0.1, 0.25, 0.4], FRESH = [0, 0, 0.1, 0.35, 0.3, 0.1, 0, 0, 0, 0.05, 0, 0], STRAW = [0.2, 0.17, 0.085];
const LAID = { slabs: ['paving', 0.6, 0.6], brick: ['brick', 0.1, 0.2], gravel: ['gravel', 50, 50], deck: ['deck', 0.14, 2.4] }, EARTH = [0.055, 0.038, 0.026], WOOD = [0.24, 0.16, 0.095];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The meshes of the grounds: [{ name, material, mesh }] in the scene's axes. */
export function gardenSolids(g, { year = 5, month = 6 } = {}) {
    const m = northern(month, g.building.site.place[1]), out = [], leaves = new Heap(), boards = new Heap(), beds = new Heap(), laid = new Map();
    const { middle, size } = boxOf(g.plot), tone = mix(GRASS, STRAW, DRY[m - 1]).map((v, i) => v * (1 + FRESH[m - 1] * [0.6, 1, 0.3][i]));
    // Under paving the land is a little lower, not to come through.
    const hard = [...g.of('terrace').map((t) => t.ring), ...g.of('path').flatMap((t) => g.ringsOf(t))].map((ring) => ({ ring, box: boxOf(ring) })), near = Math.hypot(...size) / 2 + 3, about = (p, { lo, hi }) => p[0] > lo[0] - 0.2 && p[0] < hi[0] + 0.2 && p[1] > lo[1] - 0.2 && p[1] < hi[1] + 0.2;
    const land = (p) => (dist(p, middle) > near ? g.natural(p) : g.heightAt(p) - (hard.some(({ ring, box: b }) => about(p, b) && (inside(p, ring) || offRing(p, ring) < 0.2)) ? 0.05 : 0));
    out.push({ name: 'grass', material: 'grass', mesh: grass(middle, { around: 220, fine: 0.4, near, heightAt: land, tone }) });
    const lay = (paving, item) => { const [material] = LAID[paving]; if (!laid.has(material)) laid.set(material, []); laid.get(material).push(item); };
    for (const t of g.things) {
        const roll = dice(hash(t.id + t.kind));
        if (t.kind === 'terrace') { const [, step, wide] = LAID[t.paving], [a, b, c, d] = t.ring, foot = Math.min(...t.ring.map((p) => g.natural(p)), t.level - 0.1) - 0.1; lay(t.paving, { ring: [a, b, c, d], top: t.level, step, wide, foot }); } else if (t.kind === 'path') path(g, t, lay); else if (t.kind === 'fence') fence(g, t, boards); else if (t.kind === 'hedge') hedge(g, t, leaves, roll, year, m); else if (t.kind === 'tree') tree(g, t, leaves, roll, year, m); else bed(g, t, beds, leaves, roll, year, m);
    }
    for (const [material, list] of laid) out.push({ name: `garden ${material}`, material, mesh: paved(list) });
    if (beds.i.length) out.push({ name: 'beds', material: 'grass', mesh: beds.mesh() });
    if (boards.i.length) out.push({ name: 'fences', material: 'boards', mesh: boards.mesh() });
    if (leaves.i.length) out.push({ name: 'planting', material: 'leaves', mesh: leaves.mesh() });
    return out;
}

// Slab after slab, each lying level at its own height: steps where the land is steep.
function path(g, t, lay) {
    const [, step, wide] = LAID[t.paving], under = g.of('terrace'), piece = t.paving === 'slabs' ? 0.6 : 0.8;
    t.line.slice(1).forEach((b, i) => {
        const a = t.line[i], d = unit(sub(b, a)), n = left(d), l = dist(a, b), count = Math.max(1, Math.round(l / piece));
        for (let k = 0; k < count; k++) {
            const p = add(a, d, l * k / count), q = add(a, d, l * (k + 1) / count), h = t.width / 2, c = mid(p, q);
            if (under.some((o) => inside(c, o.ring))) continue;
            // Across first: slabs lie from side to side.
            lay(t.paving, { ring: [add(p, n, h), add(p, n, -h), add(q, n, -h), add(q, n, h)], top: g.heightAt(c) + 0.03 + i * 0.001, step: Math.min(step, piece), wide, foot: g.heightAt(c) - 0.2 });
        }
    });
}

function box(h, ring, z0, z1, colour) {
    const r = forward(ring), face = (points, n) => { const ids = points.map((p) => h.vertex(p, n, colour)); h.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]); };
    face(r.map((p) => [...p, z1]), [0, 0, 1]);
    for (const [a, b] of edgesOf(r)) { const d = unit(sub(b, a)); face([[...a, z0], [...b, z0], [...b, z1], [...a, z1]], [d[1], -d[0], 0]); }
}
function fence(g, t, h) {
    for (const [a, b] of g.runs(t)) {
        const d = unit(sub(b, a)), n = left(d), l = dist(a, b), bar = (s0, s1, off, thick, z0, z1, colour) => { const at = (s, o) => add(add(a, d, s), n, o); box(h, [at(s0, off), at(s1, off), at(s1, off + thick), at(s0, off + thick)], z0, z1, colour); }, z = (s) => g.heightAt(add(a, d, s)), posts = Math.max(1, Math.round(l / 1.8)), metal = [0.12, 0.13, 0.13];
        for (let i = 0; i <= posts; i++) { const s = Math.min(l - 0.045, Math.max(0.045, l * i / posts)); bar(s - 0.045, s + 0.045, -0.045, 0.09, z(s) - 0.1, z(s) + t.height + (t.make === 'boards' ? 0.03 : 0), t.make === 'wire' ? metal : WOOD); }
        for (let i = 0; i < posts; i++) {
            const s0 = l * i / posts, s1 = l * (i + 1) / posts, foot = z((s0 + s1) / 2);
            for (const k of t.make === 'wire' ? [0.1, 0.35, 0.6, 0.85, 1] : [0.18, 0.82]) bar(s0, s1, t.make === 'wire' ? 0 : -0.035, t.make === 'wire' ? 0.006 : 0.03, foot + t.height * k - (t.make === 'wire' ? 0.003 : 0.035), foot + t.height * k + (t.make === 'wire' ? 0.003 : 0.035), t.make === 'wire' ? metal : WOOD);
        }
        if (t.make === 'wire') continue;
        const gap = t.make === 'boards' ? 0.008 : 0.055, wide = t.make === 'boards' ? 0.14 : 0.07;
        for (let s = 0; s + wide <= l; s += wide + gap) { const v = 0.8 + (hash(`${t.id}${Math.round(s * 100)}`) % 100) / 250; bar(s, s + wide, 0, 0.02, z(s) + 0.05, z(s) + t.height, WOOD.map((c) => c * v)); }
    }
}

// Leaves over the faces of a long box, dark within.
function hedge(g, t, h, roll, year, month) {
    const plant = HEDGES[t.plant], look = lookOf(plant, month), high = hedgeAt(plant, t.height, year), half = g.wide(t) / 2 * Math.min(1, 0.45 + year * 0.2);
    for (const [a, b] of g.runs(t)) {
        const d = unit(sub(b, a)), n = left(d), l = dist(a, b), z = (s) => g.heightAt(add(a, d, s)), inner = half * 0.7, pieces = Math.max(1, Math.round(l / 1.5));
        for (let i = 0; i < pieces; i++) { const p = add(a, d, l * i / pieces), q = add(a, d, l * (i + 1) / pieces), foot = z(l * (i + 0.5) / pieces); if (look.leaf > 0.5) box(h, [add(p, n, -inner), add(q, n, -inner), add(q, n, inner), add(p, n, inner)], foot + 0.03, foot + high * 0.93, look.colour.map((v) => v * 0.35)); }
        // Twigs in winter, leaves in summer.
        for (let s = 0.1; s < l; s += look.leaf > 0.5 ? 0.35 : 0.11) { const p = add(add(a, d, s), n, (roll() - 0.5) * half), foot = z(s); limb(h, [...p, foot - 0.02], [...add(add(p, d, (roll() - 0.5) * 0.25), n, (roll() - 0.5) * half * 1.4), foot + high * (0.8 + 0.18 * roll())], 0.012, 0.004, undefined, 3); }
        const count = Math.round(l * (2 * high + 2 * half) * 130 * look.leaf);
        for (let i = 0; i < count; i++) {
            const s = roll() * l, u = roll() * (2 * high + 2 * half), side = u < high ? 1 : u < 2 * high ? -1 : 0, up = side ? (u % high) : high, off = side ? side * half * (0.85 + 0.25 * roll()) : (u - 2 * high - half), at = [...add(add(a, d, s), n, off), z(s) + up + (side ? 0 : 0.05 * roll() - 0.03)], normal = side ? [n[0] * side, n[1] * side, 0.35] : [0, 0, 1], bloom = look.flower && roll() < (t.plant === 'lavender hedge' ? 0.45 : 0.14), v = 0.6 + 0.55 * roll();
            leaf(h, roll, at, normal, bloom ? 0.035 : 0.05, (bloom ? look.flower : look.colour).map((c) => c * v));
        }
    }
}
function leaf(h, roll, at, normal, size, colour) {
    const t = roll() * 2 * Math.PI, e = [Math.cos(t), Math.sin(t), roll() - 0.5], f = [-e[1] * 0.7, e[0] * 0.7, 0.8 * roll()], l = Math.hypot(...normal), n = normal.map((v) => v / l), ids = [[-1, 0], [0, -0.6], [1, 0], [0, 0.6]].map(([p, q]) => h.vertex(at.map((w, j) => w + (e[j] * p + f[j] * q) * size), n, colour));
    h.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

function tree(g, t, h, roll, year, month) {
    const plant = TREES[t.plant], look = lookOf(plant, month), [high, wide] = sizeAt(plant, year), foot = g.heightAt(t.at), bark = t.plant === 'birch' ? [0.5, 0.48, 0.44] : t.plant === 'pine' ? [0.16, 0.08, 0.045] : [0.07, 0.055, 0.04], base = high * (high > 3 ? 0.24 : 0.3), top = [t.at[0] + 0.04 * high * (roll() - 0.5), t.at[1] + 0.04 * high * (roll() - 0.5), foot + high * 0.86], along = (k) => [0, 1, 2].map((i) => [t.at[0], t.at[1], foot][i] + (top[i] - [t.at[0], t.at[1], foot][i]) * k);
    // The trunk goes through the crown; branches leave it by turns, longest a third of the way up.
    const thick = Math.max(0.012, high * 0.016);
    limb(h, [t.at[0], t.at[1], foot - 0.05], along(0.5), thick, thick * 0.62, bark);
    limb(h, along(0.5), top, thick * 0.62, thick * 0.12, bark, 6);
    const count = Math.round(Math.min(26, 7 + high * 1.6)), tips = [];
    for (let i = 0; i < count; i++) {
        const k = (i + 0.5) / count, z = base / high + (0.84 - base / high) * k, from = along(z / 0.86), a = i * 2.4 + roll() * 0.6, reach = wide / 2 * Math.sqrt(Math.max(0.05, 1 - ((k - 0.36) / 0.72) ** 2)) * (0.8 + 0.2 * roll()), lift = t.plant === 'pine' ? 0.12 : 0.35 + 0.35 * k, to = [from[0] + Math.cos(a) * reach * 0.86, from[1] + Math.sin(a) * reach * 0.86, Math.min(foot + high * 0.97, from[2] + reach * lift)];
        limb(h, from, to, thick * 0.34 * (1.1 - k * 0.6), thick * 0.07, bark, 5);
        tips.push([to, reach]);
        // Bare branches show their twigs.
        for (let j = 0; j < (look.leaf < 0.4 ? 7 : 2); j++) { const s = 0.35 + 0.6 * roll(), p = from.map((v, q) => v + (to[q] - v) * s), b = a + (roll() - 0.5) * 2.2, far = reach * 0.42 * (0.5 + 0.5 * roll()); limb(h, p, [p[0] + Math.cos(b) * far, p[1] + Math.sin(b) * far, p[2] + far * (0.25 + 0.6 * roll())], thick * 0.1, thick * 0.03, bark, 3); }
    }
    const bloom = look.flower ? (plant.months[0] <= 4 ? 0.7 : 0.25) : 0, share = Math.max(look.leaf, bloom * 0.8), tone = () => { if (look.flower && roll() < bloom) return look.flower.map((v) => v * 0.8); const v = 0.85 + 0.3 * roll(); return look.colour.map((c) => c * v); };
    if (share < 0.03) return;
    const size = Math.min(0.09, 0.03 + high * 0.006), area = wide * high * 2.2, quads = Math.min(9000, 260 + area * 90) * share / (count + 1);
    for (const [p, reach] of tips) { const r = Math.max(0.12, Math.min(wide * 0.27, reach * 0.5 + 0.05)); ball(h, roll, p, [r, Math.min(r * 0.85, high * 0.16)], Math.round(quads), size, tone, foot); }
    ball(h, roll, along(0.98), [wide * 0.16, high * 0.1], Math.round(quads), size, tone, foot);
}

// The earth of a bed, and each plant of it: leaves in a low ball, flowers over them in their months.
function bed(g, t, ground, h, roll, year, month) {
    const { points, triangles } = triangulate(t.ring), fine = [], split = (a, b, c, n) => { if (!n) { fine.push([a, b, c]); return; } const [p, q, r] = [mid(a, b), mid(b, c), mid(c, a)]; split(a, p, r, n - 1); split(p, b, q, n - 1); split(r, q, c, n - 1); split(p, q, r, n - 1); };
    for (const k of triangles) split(...k.map((i) => points[i]), areaOf(t.ring) > 8 ? 4 : 3);
    for (const tri of fine) ground.i.push(...tri.map((p) => { const v = 0.8 + 0.4 * ((hash(`${p[0].toFixed(2)},${p[1].toFixed(2)}`) % 100) / 100); return ground.vertex([...p, g.heightAt(p) + 0.03], [0, 0, 1], EARTH.map((c) => c * v)); }));
    const middle = centroidOf(t.ring), grown = Math.min(1, 0.55 + year * 0.23);
    for (const { plant: name, at } of g.spots(t)) {
        const plant = FLOWERS[name], look = lookOf(plant, month), foot = g.heightAt(at) + 0.03, r = Math.min(0.42, 0.5 / Math.sqrt(plant.perArea)) * grown * (0.85 + 0.3 * roll()), high = plant.height * grown * (0.85 + 0.3 * roll()), low = plant.months && plant.months[1] <= 5 && month > plant.months[1] + 1;
        // Spring bulbs are gone by summer; in winter stalks stand, and evergreen ones keep their leaves.
        const leaf_ = low ? 0 : month <= 2 || month === 12 ? (look.flower ? 0.7 : 0.12) : Math.max(look.leaf, look.flower ? 0.8 : 0.1), grassy = /grass|iris|daylily|daffodil/i.test(name);
        if (leaf_ <= 0) continue;
        const green = look.leaf < 0.3 && !look.flower ? STRAW : look.colour;
        if (grassy) for (let i = 0; i < Math.round(26 * leaf_ * grown); i++) blade(h, roll, at, foot, r, high * 0.9, green); else ball(h, roll, [...at, foot + high * 0.38], [r, high * 0.42], Math.round((60 + 500 * r * high) * leaf_), 0.028 + 0.02 * r, green, foot);
        if (!look.flower) continue;
        const heads = Math.round((name === 'peony' || name === 'tulip' ? 5 : 12) + 20 * r);
        for (let i = 0; i < heads; i++) {
            const a = roll() * 2 * Math.PI, s = Math.sqrt(roll()) * r, p = add(at, [Math.cos(a), Math.sin(a)], s), z = foot + high * (0.82 + 0.22 * roll()) - s * 0.2;
            leaf(h, roll, [...p, z], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 1], 0.022 + 0.02 * Math.min(1, plant.height), look.flower.map((c) => c * (0.8 + 0.3 * roll())));
            leaf(h, roll, [...p, z - 0.02], sub(p, middle).concat(0.6), 0.02, look.flower.map((c) => c * 0.8));
        }
    }
}
// A long leaf bending outward.
function blade(h, roll, at, foot, r, high, colour) {
    const a = roll() * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)], w = left(d), out = r * (0.5 + 0.9 * roll()), v = 0.7 + 0.6 * roll(), tone = colour.map((c) => c * v), row = [[0, 0, 0.006], [0.35, 0.65, 0.007], [1, 1, 0.001]].map(([s, z, half]) => [-1, 1].map((k) => h.vertex([...add(add(at, d, out * s + 0.02), w, k * half), foot + high * z * (0.75 + 0.25 * (1 - s) + 0.1 * roll())], [d[0] * 0.5, d[1] * 0.5, 0.75], tone)));
    for (let i = 0; i < 2; i++) h.i.push(row[i][0], row[i][1], row[i + 1][1], row[i][0], row[i + 1][1], row[i + 1][0]);
}
