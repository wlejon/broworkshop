// The site a Metropolis is grown on, as lib/city's `site`, from a seed: its
// land (land.js: terrain, the river) and the district cores the street field
// and density grow from.
//
// The districts are placed by the river, the way a city grows along one:
//   downtown   on a bank near the middle, densest, its grid square to the river
//   old town   across the river from it, an older grid at its own angle
//   midtown    upstream on downtown's bank, its grid a little turned
//   harbour    downstream, where the river is wide, square to it
//   and four outer districts, thinner, farther out on both banks.
// Each is drawn from its ranges and kept only where it is dry, low, inside
// the world and clear of the others; else drawn again.

import { WORLD_HALF, useLand, terrainHeight, riverCenterX, riverSignedDist } from "/app/world/terrain_field.js";
import { makeLand, rng } from "/app/world/land.js";
import { hash2, noise2 } from "/lib/city/field.js";

/** The seed a run grows from when none is asked for. */
export const DEFAULT_SEED = 1;

function riverTangent(z) {
    const e = 2;
    const dx = (riverCenterX(z + e) - riverCenterX(z - e)) / (2 * e);
    const l = Math.hypot(dx, 1);
    return [dx / l, 1 / l];
}

/** Angle (radians, atan2(z, x)) of the river's flow at z. */
function riverAngle(z) {
    const [tx, tz] = riverTangent(z);
    return Math.atan2(tz, tx);
}

// Each district: where along the river (`along`, metres downstream of
// downtown), which bank (`bank`: 1 downtown's, -1 across), how far from the
// river's centreline (`off`), its grid's turn from the river's (`turn`, or an
// absolute `angle`), its radius and its weight (density).
const PLAN = [
    { name: 'downtown',   along: [-300, 300],   bank: 1,  off: [560, 720],   turn: [0, 0],        r: 1300, weight: 1.0 },
    { name: 'oldtown',    along: [150, 450],    bank: -1, off: [820, 980],   turn: [0.4, 0.8],    r: 1100, weight: 0.62 },
    { name: 'midtown',    along: [-1900, -1550], bank: 1, off: [800, 1000],  turn: [0.2, 0.4],    r: 1100, weight: 0.7 },
    { name: 'harbor',     along: [1750, 2100],  bank: 1,  off: [620, 780],   turn: [0, 0],        r: 1000, weight: 0.55 },
    { name: 'eastside',   along: [-1700, -1300], bank: -1, off: [1300, 1700], angle: [-0.5, 0.5], r: 1200, weight: 0.42 },
    { name: 'southeast',  along: [2300, 2900],  bank: -1, off: [1500, 1900], angle: [0.5, 1.1],   r: 1300, weight: 0.38 },
    { name: 'westgate',   along: [-500, 700],   bank: 1,  off: [2700, 3200], angle: [-0.3, 0.4],  r: 1400, weight: 0.36 },
    { name: 'northfield', along: [-3600, -3100], bank: 1, off: [1000, 1400], angle: [-0.8, -0.3], r: 1300, weight: 0.33 },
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
    const side = r() < 0.5 ? -1 : 1;     // downtown's bank: -x or +x of the river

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
        let best = null, bestFault = Infinity;
        for (let t = 0; t < TRIES && bestFault > 0; t++) {
            const z = flow * U(P.along);
            const x = riverCenterX(z) + side * P.bank * U(P.off);
            const angle = P.angle ? side * U(P.angle) : riverAngle(z) + (r() < 0.5 ? -1 : 1) * U(P.turn);
            const c = { name: P.name, x, z, r: P.r, angle, weight: P.weight * (0.92 + 0.16 * r()) };
            const bad = fault(c);
            if (bad < bestFault) { best = c; bestFault = bad; }
        }
        if (bestFault === 0 || i < CORE) centers.push(best);
    }
    centers[0].weight = 1.0;

    const SITE = {
        seed: land.seed,
        land,
        half: WORLD_HALF,
        height: terrainHeight,
        water: riverSignedDist,
        waterTangent: (x, z) => riverTangent(z),
        centers,
    };

    /** Parks: a scatter of green blocks, more of them outside the core. */
    SITE.isPark = (x, z, face, dens) => {
        const h = hash2(Math.round(x / 37), Math.round(z / 37), land.noise.park);
        return h < (dens > 0.6 ? 0.04 : 0.07);
    };

    /** Industry: the river's lower reach, and a belt where the noise is high and the city thin. */
    SITE.isIndustrial = (x, z, dens) => {
        const w = riverSignedDist(x, z);
        if (flow * z > 2300 && w < 700 && dens > 0.08) return true;
        return noise2(x - land.industry.x, z - land.industry.z, 1100, land.noise.industry) > 0.78 && dens < 0.45;
    };
    return SITE;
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

/** Grow `seed` next: the page reloaded with it (chosenSeed). */
export function growSeed(seed) {
    try { localStorage.setItem('metropolis.seed.next', String(seed >>> 0)); } catch (e) { /* no storage */ }
    location.reload();
}
