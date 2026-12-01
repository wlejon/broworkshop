// The site a Metropolis is grown on, as lib/city's `site`, from a seed: its
// land (land.js: terrain, the river) and the district cores the street field
// and density grow from.
//
// The districts are placed by the river, the way a city grows along one:
//   downtown   on a bank, somewhere along the river's middle reach, densest,
//              its grid square to the river
//   old town   across the river from it, an older grid at its own angle
//   midtown    up or down the river on downtown's bank, its grid a little turned
//   harbour    downstream, where the river is wide, square to it
//   and up to four outer districts, thinner, farther out on both banks.
// How many there are, how far apart, how dense and how large differ from
// seed to seed. Each is drawn from its ranges and kept only where it is dry,
// low, inside the world and clear of the others; else drawn again.

import { WORLD_HALF, useLand, terrainHeight, toRiver, fromRiver, riverCenterV, riverTangent, riverSignedDist } from "/app/world/terrain_field.js";
import { makeLand, rng } from "/app/world/land.js";
import { hash2, noise2 } from "/lib/city/field.js";

/** The seed a run grows from when none is asked for. */
export const DEFAULT_SEED = 1;

/** Angle (radians, atan2(z, x)) of the river's heading at u. */
function riverAngle(u) {
    const [tx, tz] = riverTangent(u);
    return Math.atan2(tz, tx);
}

// Each district: where along the river (`along`, metres downstream of
// downtown; `either`: up or down), which bank (`bank`: 1 downtown's, -1
// across), how far from the river's centreline (`off`), its grid's turn from
// the river's (`turn`, or `angle` from the river's heading), its radius and
// its weight (density); `chance` it is drawn at all.
const PLAN = [
    { name: 'downtown',   along: [0, 0],         bank: 1,  off: [450, 900],   turn: [0, 0],        r: 1300, weight: 1.0 },
    { name: 'oldtown',    along: [100, 600],     bank: -1, off: [700, 1150],  turn: [0.4, 0.8],    r: 1100, weight: 0.62 },
    { name: 'midtown',    along: [1400, 2200],   bank: 1,  off: [700, 1200],  turn: [0.15, 0.45],  r: 1100, weight: 0.7, either: true },
    { name: 'harbor',     along: [1600, 2400],   bank: 1,  off: [550, 850],   turn: [0, 0],        r: 1000, weight: 0.55 },
    { name: 'eastside',   along: [1100, 2000],   bank: -1, off: [1200, 1900], angle: [-0.5, 0.5],  r: 1200, weight: 0.42, either: true, chance: 0.8 },
    { name: 'southeast',  along: [2200, 3100],   bank: -1, off: [1400, 2100], angle: [0.5, 1.1],   r: 1300, weight: 0.38, chance: 0.7 },
    { name: 'westgate',   along: [-800, 900],    bank: 1,  off: [2400, 3300], angle: [-0.3, 0.4],  r: 1400, weight: 0.36, chance: 0.7 },
    { name: 'northfield', along: [2800, 3800],   bank: 1,  off: [900, 1500],  angle: [-0.8, -0.3], r: 1300, weight: 0.33, either: true, chance: 0.7 },
];
const CORE = 4;          // the first four are always placed (the best draw if none passes)
const TRIES = 24;
const SPACING = 1200;    // metres between any two district centres, at least
const MAX_GROUND = 40;   // a centre's ground no higher than this (the valley, not the foothills)

/** The site for `seed`. Sets the land terrain_field.js reads (useLand). */
export function makeSite(seed = DEFAULT_SEED) {
    const land = makeLand(seed);
    useLand(land);
    const r = rng(seed ^ 0x51ed2701);
    const U = ([a, b]) => a + (b - a) * r();
    const flow = land.river.flow;
    const side = r() < 0.5 ? -1 : 1;     // downtown's bank: -v or +v of the river
    const heading = Math.atan2(land.river.su, land.river.cu);
    const u0 = U([-900, 900]);           // downtown's reach of the river
    const scale = U([0.85, 1.15]);       // the city's size: its districts' radii

    const centers = [];
    // How far a draw is from being acceptable (0: it is).
    const fault = (c) => {
        let bad = 0;
        const lim = WORLD_HALF - 0.55 * c.r;
        if (Math.abs(c.x) > lim || Math.abs(c.z) > lim) bad += 1 + (Math.max(Math.abs(c.x), Math.abs(c.z)) - lim) / 500;
        const wet = riverSignedDist(c.x, c.z);
        if (wet < 200) bad += 1 + (200 - wet) / 200;
        const h = terrainHeight(c.x, c.z);
        if (h > MAX_GROUND) bad += 1 + (h - MAX_GROUND) / 20;
        for (const o of centers) {
            const d = Math.hypot(c.x - o.x, c.z - o.z);
            if (d < SPACING) bad += 1 + (SPACING - d) / SPACING;
        }
        return bad;
    };
    for (let i = 0; i < PLAN.length; i++) {
        const P = PLAN[i];
        if (r() >= (P.chance ?? 1)) continue;
        const dir = P.either && r() < 0.5 ? -1 : 1;
        let best = null, bestFault = Infinity;
        for (let t = 0; t < TRIES && bestFault > 0; t++) {
            const u = u0 + flow * dir * U(P.along);
            const [x, z] = fromRiver(u, riverCenterV(u) + side * P.bank * U(P.off));
            const angle = P.angle ? heading + side * U(P.angle) : riverAngle(u) + (r() < 0.5 ? -1 : 1) * U(P.turn);
            const c = { name: P.name, x, z, r: P.r * scale * (0.88 + 0.24 * r()), angle, weight: P.weight * (0.85 + 0.3 * r()) };
            const bad = fault(c);
            if (bad < bestFault) { best = c; bestFault = bad; }
        }
        if (bestFault === 0 || i < CORE) centers.push(best);
    }
    centers[0].weight = 1.0;

    // How far the outskirts reach (lib/city field.js): drawn from a compact
    // city to one spread far into the country, and then as far again as it
    // takes the town to cover MIN_AREA (districts drawn close together make
    // a small one).
    let sprawl = U([0.9, 1.25]);
    while (builtArea(centers, sprawl) < MIN_AREA && sprawl < 2) sprawl += 0.05;

    const SITE = {
        lines: planTram(centers, side),
        sprawl,
        seed: land.seed,
        land,
        half: WORLD_HALF,
        height: terrainHeight,
        water: riverSignedDist,
        waterTangent: (x, z) => riverTangent(toRiver(x, z)[0]),
        centers,
    };

    /** Parks: a scatter of green blocks, more of them outside the core. */
    SITE.isPark = (x, z, face, dens) => {
        const h = hash2(Math.round(x / 37), Math.round(z / 37), land.noise.park);
        return h < (dens > 0.6 ? 0.04 : 0.07);
    };

    /** Industry: the river's lower reach past downtown, and a belt where the noise is high and the city thin. */
    SITE.isIndustrial = (x, z, dens) => {
        const w = riverSignedDist(x, z);
        if (flow * (toRiver(x, z)[0] - u0) > 2300 && w < 700 && dens > 0.08) return true;
        return noise2(x - land.industry.x, z - land.industry.z, 1100, land.noise.industry) > 0.78 && dens < 0.45;
    };
    return SITE;
}

const MIN_AREA = 60;     // km² the town covers at least (a metropolis, not a town)

/** About how much dry land (km²) the town covers: within reach of a district (field.js's sprawl, half way out). */
export function builtArea(centers, sprawl) {
    const step = 150, lim = WORLD_HALF - 850;
    let n = 0;
    for (let z = -lim; z <= lim; z += step) {
        for (let x = -lim; x <= lim; x += step) {
            if (!centers.some((c) => Math.hypot(x - c.x, z - c.z) / c.r < 2.4 * sprawl)) continue;
            if (riverSignedDist(x, z) > 30 && terrainHeight(x, z) < 80) n++;
        }
    }
    return n * step * step / 1e6;
}

const TRAM_COLOURS = [[0.55, 0.06, 0.05], [0.05, 0.16, 0.42], [0.06, 0.30, 0.12], [0.62, 0.44, 0.05]];

/**
 * The tram lines (lib/city transit.js's `lines`) over the districts placed:
 *   a spine along downtown's bank, through every district on it in order
 *   down the river; one along the far bank likewise (two or more there);
 *   a crossing from downtown over to the nearest district across, on to
 *   the next beyond it; and a second crossing, from the spine's district
 *   nearest the far bank's other end over to it.
 */
function planTram(centers, side) {
    const at = centers.map((c) => {
        const [u, v] = toRiver(c.x, c.z);
        return { c, u, bank: Math.sign(v - riverCenterV(u)) === side ? 1 : -1 };
    });
    const near = at.filter((a) => a.bank === 1).sort((a, b) => a.u - b.u);
    const far = at.filter((a) => a.bank === -1).sort((a, b) => a.u - b.u);
    const dist = (a, b) => Math.hypot(a.c.x - b.c.x, a.c.z - b.c.z);
    const plans = [];
    if (near.length >= 2) plans.push(near);
    if (far.length >= 2) plans.push(far);
    if (far.length) {
        const dt = at[0];
        const first = far.reduce((b, a) => (dist(dt, a) < dist(dt, b) ? a : b));
        const rest = far.filter((a) => a !== first);
        plans.push(rest.length ? [dt, first, rest.reduce((b, a) => (dist(first, a) < dist(first, b) ? a : b))] : [dt, first]);
        // The second crossing: the far district least served by the first.
        const other = far.reduce((b, a) => (dist(first, a) > dist(first, b) ? a : b));
        const from = near.filter((a) => a !== dt).reduce((b, a) => (b == null || dist(a, other) < dist(b, other) ? a : b), null);
        if (from) plans.push([from, other]);
    }
    return plans.map((p, i) => ({ name: String(i + 1), colour: TRAM_COLOURS[i % TRAM_COLOURS.length], via: p.map((a) => a.c.name) }));
}

/**
 * Points placed about the river by downtown, whatever the seed laid it out
 * as: `at(along, across, y)` is [x, y, z] `along` metres up the river's
 * heading from downtown's reach and `across` from its centreline, toward
 * downtown's bank (negative: the far bank).
 */
export function riverView(site) {
    const dt = site.centers[0];
    const [du, dv] = toRiver(dt.x, dt.z);
    const s = Math.sign(dv - riverCenterV(du)) || 1;
    return {
        at(along, across, y) {
            const u = du + along;
            const [x, z] = fromRiver(u, riverCenterV(u) + s * across);
            return [x, y, z];
        },
    };
}

/**
 * The seed to grow: one just picked in the app (growSeed), else `--seed N`
 * on the command line, else the last one grown (localStorage), else
 * DEFAULT_SEED.
 */
export function chosenSeed() {
    const num = (s) => (s != null && s !== '' && Number.isFinite(Number(s)) ? Number(s) >>> 0 : null);
    let store = null;
    try { store = globalThis.localStorage ?? null; } catch (e) { /* no storage */ }
    let seed = num(store?.getItem('metropolis.seed.next'));
    if (seed != null) store.removeItem('metropolis.seed.next');
    if (seed == null) {
        const argv = globalThis.bro?.app?.argv ?? [];
        const i = argv.indexOf('--seed');
        if (i >= 0) seed = num(argv[i + 1]);
    }
    seed ??= num(store?.getItem('metropolis.seed')) ?? DEFAULT_SEED;
    try { store?.setItem('metropolis.seed', String(seed)); } catch (e) { /* no storage */ }
    return seed;
}

/**
 * Grow `seed` next: the page reloaded with it (chosenSeed). `carry` (any
 * plain data: the view, the time of day) is handed to the next page
 * (takeCarry), so it opens where this one was left and watches the city grow.
 */
export function growSeed(seed, carry = null) {
    try {
        localStorage.setItem('metropolis.seed.next', String(seed >>> 0));
        if (carry) localStorage.setItem('metropolis.carry', JSON.stringify(carry));
    } catch (e) { /* no storage */ }
    location.reload();
}

/** What the page before this one handed on (growSeed's `carry`), once; else null. */
export function takeCarry() {
    try {
        const s = localStorage.getItem('metropolis.carry');
        if (s == null) return null;
        localStorage.removeItem('metropolis.carry');
        return JSON.parse(s);
    } catch (e) {
        return null;
    }
}
