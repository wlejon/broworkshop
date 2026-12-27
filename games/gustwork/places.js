// places.js — where each lantern is: in the tower, on the ledges before it, or on its
// way down. Plain numbers; scene.js draws them.
import { colourOf, kindOf, numberOf } from "/lib/together/table.js";
import { STORM, BREAKS } from "./rules.js";

/** The ledges the loose ones lie on: how low, how far to the front, how many on each. */
export const LEDGES = [{ y: -1.2, z: 2.05 }, { y: -2.25, z: 3.25 }], ALONG = 11, GAP = 0.97;
const G = 9.8;

/** Whether the pieces of a storey stand on each other: as many of one number, or a pillar begun. */
export const upright = (ids) => ids.length > 1 && ids.every((id) => numberOf(id) === numberOf(ids[0]));
export const tall = (ids) => (upright(ids) ? ids.length : 1);

/** Where the pieces of a tower stand: by piece { x, y }, by storey { y0, y1, from, to, set }, and how high it is. */
export function layout(storeys) {
    const at = new Map(), spans = []; let y = 0;
    for (const { n, ids } of storeys) {
        const up = upright(ids), high = tall(ids), xs = ids.map((id) => numberOf(id) - 5);
        ids.forEach((id, i) => at.set(id, { x: numberOf(id) - 5, y: y + 0.5 + (up ? i : 0) }));
        spans.push({ n, y0: y, y1: y + high, from: Math.min(...xs) - 0.5, to: Math.max(...xs) + 0.5, set: !!kindOf(ids) });
        y += high;
    }
    return { at, spans, high: y };
}

/** A place for each loose piece that it keeps until it is taken: in order of kind and number as they come. */
export class Ledge {
    constructor() { this.slots = Array(ALONG * LEDGES.length).fill(-1); }
    follow(yard) {
        const there = new Set(yard);
        this.slots = this.slots.map((id) => (there.has(id) ? id : -1));
        const fresh = yard.filter((id) => !this.slots.includes(id)).sort((a, b) => colourOf(a) - colourOf(b) || numberOf(a) - numberOf(b));
        // (A whole new lot is laid out in the middle, the front ledge as full as the one behind it.)
        if (fresh.length === yard.length) {
            this.slots.fill(-1);
            const back = Math.ceil(yard.length / 2);
            fresh.forEach((id, i) => { const row = i < back ? 0 : 1, many = row ? yard.length - back : back, k = i - (row ? back : 0); this.slots[row * ALONG + Math.floor((ALONG - many) / 2) + k] = id; });
        } else for (const id of fresh) { const free = this.slots.map((o, i) => (o < 0 ? i : 99)).sort((a, b) => Math.abs(a % ALONG - 5) - Math.abs(b % ALONG - 5))[0]; if (free < 99) this.slots[free] = id; }
    }
    at(id) {
        const k = this.slots.indexOf(id), { y, z } = LEDGES[Math.max(0, Math.floor(k / ALONG))], i = k < 0 ? 5 : k % ALONG;
        return { x: (i - 5) * GAP + 0.1, y: y + 0.5, z: z + 0.10 * Math.sin(i * 5.1 + k), yaw: 0.16 * Math.sin(i * 7.3 + k) };
    }
}

const own = (id) => (id * 0.618034) % 1;
/**
 * What falls in a gust, at frame `t` of it: what stood above the lowest place that gives way
 * goes over as one about the edge it leans on, faster and faster, comes apart, and
 * drops into the cloud. For each piece { x, y, z, roll, yaw, burns }.
 */
export function falling(last, t) {
    const out = new Map(), s = (t - BREAKS) / 60;
    if (!last.falls.length) return out;
    const { at, spans } = layout(last.before), first = spans.findIndex((o) => last.falls.includes(o.n)), low = spans[first], under = spans[first - 1];
    const from = under ? Math.max(low.from, under.from) : low.from, to = under ? Math.min(low.to, under.to) : low.to, side = last.side || 1;
    const px = side < 0 ? from : to, py = low.y0, high = spans.at(-1).y1 - py, k = 1.55 * Math.sqrt(1.5 * G / Math.max(2, high)), LET = 0.55;
    // An upright thing that goes over: slowly at first.
    const turn = (u) => 0.03 * Math.cosh(k * Math.max(0, u)) - 0.03 + 0.03 * Math.min(1, Math.max(0, u) * 3), gone = Math.acosh((LET - 0.03) / 0.03 + 1) / k;
    for (const o of last.before) if (last.falls.includes(o.n)) for (const id of o.ids) {
        const p = at.get(id), dx = p.x - px, dy = p.y - py, r = own(id), let_ = gone + 0.10 * r, a = turn(Math.min(s, let_)), c = Math.cos(a), n = Math.sin(a);
        const x = px + dx * c + side * dy * n, y = py + dy * c - side * dx * n, spin = 0.03 * k * Math.sinh(k * let_);
        const q = { x, y, z: 0, roll: -side * a, yaw: 0, burns: 1 };
        if (s > let_) {
            const u = s - let_, vx = side * (dy * c) * spin * 0.8 + side * 1.1 * u, vy = -Math.abs(dy * n) * spin * 0.8;
            q.x += vx * u + side * (r - 0.3) * u; q.y += vy * u - G / 2 * u * u; q.z += (0.5 + 2.6 * own(id + 7)) * u;
            q.roll -= side * (spin + (r - 0.5) * 5) * u; q.yaw = (own(id + 3) - 0.5) * 5 * u; q.burns = Math.max(0.06, 1 - u * 0.85);
        }
        out.set(id, q);
    }
    return out;
}
/** What lay loose: the gust lifts it off the ledges and carries it away. */
export function blown(last, t, from) {
    const u = Math.max(0, (t - 25) / 60 - 0.5 * own(from.id)), side = Math.sign(last.wind), r = own(from.id + 11);
    return { x: from.x + side * (1.2 * u * u + 2.4 * u * u * u), y: from.y + 0.5 * u * Math.sin(u * 2 + r * 6) + 0.55 * u * u * (r + 0.3), z: from.z + (r - 0.3) * u, roll: -side * u * (0.4 + r), yaw: (from.yaw || 0) + u * (r - 0.5) * 3, burns: Math.max(0.1, 0.42 - 0.12 * u) };
}
export { STORM, BREAKS };
