// hits.js — what bro.dynamics says happens: a box stands on the ground, a ball
// is thrown level at its face, and three seconds later the box has tipped if
// its up axis leans past 45 degrees. Many scenes share one world, set far
// apart on one ground, so one step advances them all.

export const FEATURES = ['w', 'h', 'm', 'mu', 'mb', 'vb', 'y'];
export const BALL_R = 0.08;
export const DEPTH = 0.5;
const SPACING = 12;

/** The scenes the hunch is fitted over, and a shifted set beyond them. */
export const RANGES = {
    usual: { w: [0.2, 1.0], h: [0.3, 2.0], m: [1, 50], mu: [0.2, 1.0], mb: [0.5, 10], vb: [1, 15], yFrac: [0.1, 0.95] },
    big: { w: [1.0, 1.8], h: [2.0, 3.5], m: [50, 500], mu: [0.2, 1.0], mb: [10, 60], vb: [8, 25], yFrac: [0.1, 0.95] },
};

export function rng(seed) {
    let s = seed >>> 0 || 1;
    const next = () => {
        s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
        return s / 4294967296;
    };
    return {
        next,
        uniform: (a, b) => a + (b - a) * next(),
        logUniform: (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * next()),
    };
}

export function sampleScene(r, ranges) {
    const h = r.uniform(...ranges.h);
    const yLo = Math.max(BALL_R + 0.02, ranges.yFrac[0] * h);
    const yHi = Math.max(yLo + 0.01, ranges.yFrac[1] * h);
    return {
        w: r.uniform(...ranges.w), h, m: r.logUniform(...ranges.m), mu: r.uniform(...ranges.mu),
        mb: r.logUniform(...ranges.mb), vb: r.uniform(...ranges.vb), y: r.uniform(yLo, yHi),
    };
}

/**
 * Builds the scenes into `world` at `origins` ([x, z] each): a box and a ball
 * apiece. The box's friction is mu²: the ground's is 1 and Box3D mixes the
 * two by their geometric mean. Returns [{box, ball}].
 */
export function placeScenes(world, scenes, origins, add) {
    const put = add || ((kind, spec) => (kind === 'box' ? world.addBox(spec) : world.addSphere(spec)));
    return scenes.map((s, i) => {
        const [cx, cz] = origins[i];
        const box = put('box', {
            position: [cx, s.h / 2, cz], half: [s.w / 2, s.h / 2, DEPTH / 2],
            mass: s.m, friction: s.mu * s.mu, restitution: 0,
        }, s);
        const ball = put('ball', {
            position: [cx - s.w / 2 - BALL_R - 0.02, s.y, cz], radius: BALL_R,
            mass: s.mb, friction: 0.3, restitution: 0.5, velocity: [s.vb, 0, 0], bullet: true,
        }, s);
        return { box, ball };
    });
}

/** How far a box leans from upright: 1 - its up axis' height (0 upright, 1 on its side). */
export function lean(world, box) {
    const p = world.pose(box);
    return 2 * (p[3] * p[3] + p[5] * p[5]);
}
export const TIPPED = 1 - Math.SQRT1_2;

/** Simulates scenes headlessly; returns 1 for each that tipped, 0 for each that stood. */
export function simulate(scenes, seconds = 3) {
    const cols = Math.ceil(Math.sqrt(scenes.length));
    const extent = cols * SPACING;
    const world = bro.dynamics.createWorld();
    world.addBox({ position: [extent / 2, -1, extent / 2], half: [extent, 1, extent], mass: 0, friction: 1 });
    const origins = scenes.map((_, i) => [(i % cols) * SPACING, Math.floor(i / cols) * SPACING]);
    const placed = placeScenes(world, scenes, origins);
    const steps = Math.round(seconds * 120);
    for (let k = 0; k < steps; k++) world.step(1 / 120, 4);
    const out = placed.map(({ box }) => (lean(world, box) > TIPPED ? 1 : 0));
    world.destroy();
    return out;
}

/**
 * `n` scenes drawn from `ranges` and what happened to each: {scenes, labels,
 * xs (7 floats a scene, the rule's input), ys}.
 */
export function gather(n, ranges, seed) {
    const r = rng(seed);
    const scenes = [], labels = [];
    for (let done = 0; done < n; done += 400) {
        const batch = [];
        for (let i = 0; i < Math.min(400, n - done); i++) batch.push(sampleScene(r, ranges));
        const out = simulate(batch);
        scenes.push(...batch);
        labels.push(...out);
    }
    const xs = new Float32Array(n * 7);
    scenes.forEach((s, i) => FEATURES.forEach((f, k) => { xs[i * 7 + k] = s[f]; }));
    return { scenes, labels, xs, ys: Float32Array.from(labels) };
}
