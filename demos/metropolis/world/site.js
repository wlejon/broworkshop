// The site a Metropolis is grown on, as lib/city's `site`, from a seed: its
// land (land.js: rolling country, no water) and the district cores the
// street field and density grow from.
//
// A city grows only where the land will carry one. How well a place would
// (`suitability`): how much of a district's ground is gentle enough to lay
// streets and lots on (under an 8% grade), less as the ground about it rises
// and falls more (its relief). Downtown goes to the best place in the world
// (the middle a little preferred); where even that falls short of CITY_MIN,
// no city grows on the seed at all (`unfit` says why). The other districts
// are drawn about downtown, each at its own distance and bearing, and kept
// only where its own ground is good enough (DISTRICT_MIN) and clear of the
// others: a rough land grows a downtown and a few districts, a gentle one a
// sprawling metropolis.

import { WORLD_HALF, useLand, terrainHeight, terrainSlope, smoothstep } from "/app/world/terrain_field.js";
import { makeLand, rng } from "/app/world/land.js";
import { hash2, noise2 } from "/lib/city/field.js";

/** The seed a run grows from when none is asked for. */
export const DEFAULT_SEED = 1;

/** The grade streets and lots are laid on (rise over run), at most. */
export const BUILDABLE_SLOPE = 0.08;
/** The suitability downtown's place needs for a city to grow at all. */
export const CITY_MIN = 0.6;
/** ... and each other district's. */
export const DISTRICT_MIN = 0.45;

// The districts after downtown: how far from it (`d`, metres), their radius
// and weight (density), and the `chance` each is drawn at all.
const PLAN = [
    { name: 'downtown',   r: 1300, weight: 1.0 },
    { name: 'midtown',    d: [1500, 2300], r: 1100, weight: 0.7 },
    { name: 'oldtown',    d: [1400, 2200], r: 1100, weight: 0.62 },
    { name: 'market',     d: [1800, 2800], r: 1000, weight: 0.55 },
    { name: 'eastside',   d: [2400, 3400], r: 1200, weight: 0.42, chance: 0.85 },
    { name: 'southeast',  d: [2600, 3800], r: 1300, weight: 0.38, chance: 0.75 },
    { name: 'westgate',   d: [2800, 4000], r: 1400, weight: 0.36, chance: 0.75 },
    { name: 'northfield', d: [3000, 4200], r: 1300, weight: 0.33, chance: 0.7 },
];
const TRIES = 32;
const SPACING = 1300;    // metres between any two district centres, at least
const EDGE = 0.55;       // a district's centre at least this many radii inside the world's edge

/**
 * How well the ground about (x, z), `r` metres out, would carry a district,
 * in [0, 1]: the share of it under BUILDABLE_SLOPE, times how little it
 * rises and falls (none past 90 m of relief). Sampled on rings: the middle,
 * then at 0.3, 0.6 and 0.9 of `r`.
 */
export function suitability(x, z, r) {
    let ok = 0, n = 0, lo = Infinity, hi = -Infinity;
    const lim = WORLD_HALF - 200;
    const at = (px, pz) => {
        n++;
        if (Math.abs(px) > lim || Math.abs(pz) > lim) return;
        const h = terrainHeight(px, pz);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
        if (terrainSlope(px, pz, 30) < BUILDABLE_SLOPE) ok++;
    };
    at(x, z);
    // (Each ring turned half a step from the one inside it.)
    for (const [f, k, turn] of [[0.3, 6, 0], [0.6, 12, 0.5], [0.9, 18, 0]])
        for (let i = 0; i < k; i++) {
            const a = (i + turn) * 2 * Math.PI / k;
            at(x + Math.cos(a) * f * r, z + Math.sin(a) * f * r);
        }
    if (!(hi >= lo)) return 0;
    return (ok / n) * (1 - smoothstep(30, 90, hi - lo));
}

/** The site for `seed`. Sets the land terrain_field.js reads (useLand). */
export function makeSite(seed = DEFAULT_SEED) {
    const land = makeLand(seed);
    useLand(land);
    const r = rng(seed ^ 0x51ed2701);
    const U = ([a, b]) => a + (b - a) * r();
    const scale = U([0.85, 1.15]);       // the city's size: its districts' radii

    // Downtown: the best place over a grid of the world, the middle
    // preferred (the city sprawls kilometres about it, and the world ends
    // at WORLD_HALF: a place 3 km out must be 0.15 fitter), then the best
    // about it on a finer one.
    const R0 = PLAN[0].r * scale;
    const lim = WORLD_HALF - EDGE * R0 - 1600;
    const score = (x, z) => suitability(x, z, R0) - 0.28 * Math.hypot(x, z) / WORLD_HALF;
    let best = { x: 0, z: 0, s: -Infinity };
    for (let z = -lim; z <= lim; z += 450)
        for (let x = -lim; x <= lim; x += 450) {
            const s = score(x, z);
            if (s > best.s) best = { x, z, s };
        }
    for (let z = best.z - 300; z <= best.z + 300; z += 100)
        for (let x = best.x - 300; x <= best.x + 300; x += 100) {
            if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
            const s = score(x, z);
            if (s > best.s) best = { x, z, s };
        }
    const fit = suitability(best.x, best.z, R0);

    const SITE = {
        lines: [],
        sprawl: 1,
        seed: land.seed,
        land,
        half: WORLD_HALF,
        height: terrainHeight,
        // No water on this land: every point is far from it.
        water: () => 1e4,
        waterTangent: () => [1, 0],
        centers: [],
        /** Why no city grows here (null: one does): the best place's suitability. */
        unfit: null,
        suitability: fit,
    };
    SITE.isPark = (x, z, face, dens) => {
        const h = hash2(Math.round(x / 37), Math.round(z / 37), land.noise.park);
        return h < (dens > 0.6 ? 0.04 : 0.07);
    };
    /** Industry: a belt where the noise is high and the city thin. */
    SITE.isIndustrial = (x, z, dens) =>
        noise2(x - land.industry.x, z - land.industry.z, 1100, land.noise.industry) > 0.76 && dens < 0.45;

    if (fit < CITY_MIN) {
        SITE.unfit = { suitability: fit, x: best.x, z: best.z,
            reason: `the land is too rough for a city: its best ground is ${Math.round(100 * fit)}% fit (a city needs ${Math.round(100 * CITY_MIN)}%)` };
        return SITE;
    }

    // The districts: downtown's grid at the seed's angle, the others' turned from it.
    const angle0 = U([0, Math.PI / 2]);
    const centers = [{ name: 'downtown', x: best.x, z: best.z, r: R0, angle: angle0, weight: 1.0, fit }];
    for (const P of PLAN.slice(1)) {
        if (r() >= (P.chance ?? 1)) continue;
        const R = P.r * scale * (0.88 + 0.24 * r());
        let pick = null;
        for (let t = 0; t < TRIES; t++) {
            const a = U([0, 2 * Math.PI]), d = U(P.d);
            const x = best.x + Math.cos(a) * d, z = best.z + Math.sin(a) * d;
            const edge = WORLD_HALF - EDGE * R;
            if (Math.abs(x) > edge || Math.abs(z) > edge) continue;
            if (centers.some((c) => Math.hypot(c.x - x, c.z - z) < SPACING)) continue;
            const s = suitability(x, z, R);
            if (!pick || s > pick.fit) pick = { x, z, fit: s };
        }
        if (!pick || pick.fit < DISTRICT_MIN) continue;
        centers.push({ name: P.name, x: pick.x, z: pick.z, r: R, fit: pick.fit,
            angle: angle0 + (r() < 0.5 ? -1 : 1) * U([0.1, 0.6]), weight: P.weight * (0.85 + 0.3 * r()) });
    }
    SITE.centers = centers;

    // How far the outskirts reach (lib/city field.js): drawn from a compact
    // city to one spread far into the country, and then as far again as it
    // takes the town to cover MIN_AREA of buildable ground, up to twice.
    let sprawl = U([0.9, 1.25]);
    while (builtArea(centers, sprawl) < MIN_AREA && sprawl < 2) sprawl += 0.05;
    SITE.sprawl = sprawl;
    SITE.lines = planTram(centers);
    return SITE;
}

const MIN_AREA = 50;     // km² of buildable ground the town covers at least, where the land has it

/** About how much buildable land (km²) the town covers: within reach of a district (field.js's sprawl, half way out). */
export function builtArea(centers, sprawl) {
    const step = 150, lim = WORLD_HALF - 850;
    let n = 0;
    for (let z = -lim; z <= lim; z += step) {
        for (let x = -lim; x <= lim; x += step) {
            if (!centers.some((c) => Math.hypot(x - c.x, z - c.z) / c.r < 2.4 * sprawl)) continue;
            if (terrainSlope(x, z, 30) < BUILDABLE_SLOPE) n++;
        }
    }
    return n * step * step / 1e6;
}

const TRAM_COLOURS = [[0.55, 0.06, 0.05], [0.05, 0.16, 0.42], [0.06, 0.30, 0.12], [0.62, 0.44, 0.05]];

/**
 * The tram lines (lib/city transit.js's `lines`) over the districts placed:
 * a cross-town line through downtown between the two districts most nearly
 * opposite each other about it; then the rest, nearest first, a line from
 * downtown out to each and on to the next beyond it.
 */
function planTram(centers) {
    const [dt, ...rest] = centers;
    if (!rest.length) return [];
    const bearing = (c) => Math.atan2(c.z - dt.z, c.x - dt.x);
    const plans = [];
    let pair = null, wide = 0;
    for (let i = 0; i < rest.length; i++)
        for (let j = i + 1; j < rest.length; j++) {
            const d = Math.abs(((bearing(rest[i]) - bearing(rest[j]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
            if (Math.PI - d > wide) { wide = Math.PI - d; pair = [rest[i], rest[j]]; }
        }
    let left = rest;
    if (pair && wide > 2.2) {
        plans.push([pair[0], dt, pair[1]]);
        left = rest.filter((c) => !pair.includes(c));
    }
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    left = [...left].sort((a, b) => dist(dt, a) - dist(dt, b));
    while (left.length && plans.length < TRAM_COLOURS.length) {
        const a = left.shift();
        const b = left.length ? left.reduce((p, c) => (dist(a, c) < dist(a, p) ? c : p)) : null;
        if (b && dist(a, b) < 3000) {
            left = left.filter((c) => c !== b);
            plans.push([dt, a, b]);
        } else {
            plans.push([dt, a]);
        }
    }
    return plans.map((p, i) => ({ name: String(i + 1), colour: TRAM_COLOURS[i % TRAM_COLOURS.length], via: p.map((c) => c.name) }));
}

/**
 * Points placed about downtown, whatever the seed laid it out as:
 * `at(along, across, y)` is [x, y, z] `along` metres down downtown's grid
 * axis from its middle and `across` metres to its left (where no city
 * grew: about the best place there was, square to the world).
 */
export function siteView(site) {
    const dt = site.centers[0] ?? { x: site.unfit?.x ?? 0, z: site.unfit?.z ?? 0, angle: 0 };
    const c = Math.cos(dt.angle), s = Math.sin(dt.angle);
    return {
        at(along, across, y) {
            return [dt.x + c * along - s * across, y, dt.z + s * along + c * across];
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
