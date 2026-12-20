// slides.js — what one goes down by one's weight: a recipe's slides
// ([{ line, wire }], kit.slide) as they stand in the world; how one on foot comes
// on to one at its top, sitting in it or hanging from its wire; and how one goes
// on it, the faster the steeper.
const G = 9.8, ONTO = 0.95, LEAST = 1.2, MOST = 18;
/** How it holds one back, and how far over one's feet its line is. */
const HOLDS = { slide: 0.13, wire: 0.05 }, HANGS = 2.1;

/** The slides whose tops are within 2 m of [x, z]: { id, line: their points in the world, wire }. */
export function slidesAt({ recipes, world }, [x, z]) {
    const all = [];
    for (const [id, recipe] of Object.entries(recipes)) {
        const it = recipe.slides && world.things[id];
        if (!it || it.shown === false) continue;
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw), P = ([a, y, b]) => [it.x + a * c + b * s, it.y + y, it.z + b * c - a * s];
        for (const { line, wire } of recipe.slides) if (Math.hypot(...P(line[0]).map((v, i) => (i === 1 ? 0 : v - [x, 0, z][i]))) < 2) all.push({ id, line: line.map(P), wire });
    }
    return all;
}

/** What one comes on to who stands at `eye`, their feet at `feet`, and goes `go` ([x, z], of length 1): a ride, { id, line, wire, at: which piece of it, on: how far along that, m, fast }, or null. */
export function rideFrom(slides, eye, feet, go) {
    for (const s of slides) {
        const [a, b] = s.line, to = [a[0] - eye[0], a[2] - eye[2]], far = Math.hypot(...to), way = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...way) || 1;
        // (On toward it, or over its edge the way it goes.)
        if (far < ONTO && Math.abs(a[1] - (s.wire ? HANGS : 0) - feet) < 0.6 && (go[0] * to[0] + go[1] * to[1] > 0.6 * far || (go[0] * way[0] + go[1] * way[1]) / l > 0.6)) return { ...s, at: 0, on: 0, fast: LEAST };
    }
    return null;
}

/** dt s on the ride `r`, which goes on by it: { x, z, feet, sits: whether one sits in it, way: the way it goes there, radians as a yaw, up: how steeply, off: whether it is over }. */
export function ridden(r, dt) {
    const { line } = r, piece = () => { const a = line[r.at], b = line[r.at + 1], v = b.map((c, i) => c - a[i]); return { a, v, l: Math.hypot(...v) || 1e-6 }; };
    let p = piece();
    const flat = Math.hypot(p.v[0], p.v[2]) / p.l;
    r.fast = Math.max(LEAST, Math.min(MOST, r.fast + G * (-p.v[1] / p.l - HOLDS[r.wire ? 'wire' : 'slide'] * flat) * dt));
    r.on += r.fast * dt;
    let off = false;
    while (r.on >= p.l) { if (r.at + 2 >= line.length) { off = true; r.on = p.l; break; } r.on -= p.l; r.at++; p = piece(); }
    const [x, y, z] = p.a.map((c, i) => c + p.v[i] * r.on / p.l);
    return { x, z, feet: y - (r.wire ? HANGS : 0), sits: !r.wire, way: Math.atan2(p.v[0], p.v[2]), up: r.fast * p.v[1] / p.l, off };
}
