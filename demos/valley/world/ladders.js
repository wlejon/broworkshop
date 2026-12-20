// ladders.js — climbing: a recipe's ladders ([{ from, to, way }], kit.ladder) as
// they stand in the world, and how one on foot takes hold of one and goes on it.
/** m within which one takes hold of it, from its foot and from its top; how far off its rungs one's body is; how far on one steps at its top; and how fast one climbs, m/s. */
const REACH = 0.8, ABOVE = 0.95, OFF = 0.42, ONTO = 0.6, CLIMBS = 1.6;

const flat = (a, b) => [b[0] - a[0], b[2] - a[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
/** Where the ladder is at the height y. */
const at = ({ foot, top }, y) => { const t = Math.max(0, Math.min(1, (y - foot[1]) / (top[1] - foot[1]))); return foot.map((v, i) => v + t * (top[i] - v)); };

/** The ladders that stand within 2 m of [x, z]: { foot, top, way: [x, z], across it }. */
export function laddersAt({ recipes, world }, [x, z]) {
    const all = [];
    for (const [id, recipe] of Object.entries(recipes)) {
        const it = recipe.ladders && world.things[id];
        if (!it || it.shown === false) continue;
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw), P = ([a, y, b]) => [it.x + a * c + b * s, it.y + y, it.z + b * c - a * s];
        for (const { from, to, way } of recipe.ladders) {
            const foot = P(from), top = P(to), l = { foot, top, way: [way[0] * c + way[1] * s, way[1] * c - way[0] * s] };
            if (Math.min(Math.hypot(...flat(foot, [x, 0, z])), Math.hypot(...flat(top, [x, 0, z]))) < 2) all.push(l);
        }
    }
    return all;
}

/**
 * What one takes hold of who stands at `eye` with their feet at `feet` and goes `go` ([x, z], of length 1), or null:
 * a ladder with `into`, the way from it to what it leads up to. floorAt(x, z) is how high one would stand there.
 */
export function holdOf(ladders, eye, feet, go, floorAt) {
    for (const l of ladders) {
        const q = at(l, feet), to = flat(eye, q), far = Math.hypot(...to);
        if (feet > l.foot[1] - 0.6 && feet < l.top[1] - 0.4 && far < REACH && dot(go, to) > 0.5 * far) return { ...l, into: l.way.map((v) => v * (Math.sign(dot(to, l.way)) || 1)) };
        // (From above one goes over the edge on to it.)
        const over = flat(eye, l.top), off = Math.hypot(...over), into = l.way.map((v) => v * (-Math.sign(dot(over, l.way)) || 1));
        if (Math.abs(feet - l.top[1]) < 0.4 && off < ABOVE && dot(go, over) > 0.4 * off && dot(go, into) < -0.4 && floorAt(l.top[0] - into[0] * 0.7, l.top[2] - into[1] * 0.7) < feet - 1) return { ...l, into };
    }
    return null;
}

/** dt s on the ladder `l`, going `on` (-1 down to 1 up, and faster than 1 in haste), one's feet having been at `feet`: { x, z, feet, off: whether one is off it }. */
export function climbed(l, feet, on, dt) {
    const y = feet + CLIMBS * on * dt, q = at(l, y);
    if (on > 0 && y >= l.top[1]) return { x: l.top[0] + ONTO * l.into[0], z: l.top[2] + ONTO * l.into[1], feet: l.top[1], off: true };
    return { x: q[0] - OFF * l.into[0], z: q[2] - OFF * l.into[1], feet: Math.max(y, l.foot[1]), off: on < 0 && y <= l.foot[1] };
}
