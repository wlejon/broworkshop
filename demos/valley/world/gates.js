// gates.js — portals: things with the role `takes` (roles.js). Whoever goes in at
// the place 'gate' of one, or through its middle, is where that takes them.
/** How near its middle one has to pass, of how wide it is, and at least, m; how high over its foot or under it; and how far before where one comes out one stands, m. */
const WITHIN = 0.34, LEAST = 0.55, HIGH = 2.2, BEFORE = 1.3;

/** [x, z] as the gate `it` of `recipe` has it: x across it, z before it. */
function own(it, recipe, [x, z]) {
    const at = recipe.spots?.gate, yaw = it.yaw + (at?.yaw ?? 0), c = Math.cos(it.yaw), s = Math.sin(it.yaw), [gx, , gz] = at?.at ?? [0, 0, 0], dx = x - it.x - gx * c - gz * s, dz = z - it.z - gz * c + gx * s;
    return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
}

/** The gate that one who was at `from` and is at `to`, [x, z], with their feet at `y`, has gone in at: its id, or null. `wide(id)` is how wide that is. */
export function enteredAt({ things, recipes, world }, from, to, y, wide) {
    for (const [id, t] of Object.entries(things)) {
        const it = t.does?.takes && world.things[id], recipe = recipes[id];
        if (!it || !recipe || it.shown === false || Math.hypot(it.x - to[0], it.z - to[1]) > 12 || Math.abs(it.y - y) > HIGH) continue;
        const [, a] = own(it, recipe, from), [x, b] = own(it, recipe, to);
        if (Math.abs(x) < Math.max(LEAST, WITHIN * wide(id)) && (a > 0) !== (b > 0) && Math.abs(a - b) < 4) return id;
    }
    return null;
}

/** Where the gate `id` takes one: { at: [x, z], yaw: which way one comes out, or null, to: the gate there, or null }; null if it takes one nowhere. */
export function leadsTo({ things, recipes, world }, id, long = 0) {
    const here = world.things[id], { to } = things[id].does.takes;
    if (Array.isArray(to)) return { at: to, yaw: null, to: null };
    // (With nothing said it takes one to the nearest other there is.)
    const other = to ?? Object.keys(things).filter((o) => o !== id && things[o].does?.takes && world.things[o]).sort((a, b) => Math.hypot(world.things[a].x - here.x, world.things[a].z - here.z) - Math.hypot(world.things[b].x - here.x, world.things[b].z - here.z))[0], it = other && world.things[other];
    if (!it) return null;
    const gate = recipes[other]?.spots?.gate, yaw = it.yaw + (gate?.yaw ?? 0), [gx, , gz] = gate?.at ?? [0, 0, 0], c = Math.cos(it.yaw), s = Math.sin(it.yaw), far = BEFORE + 0.5 * long + (things[other].does?.takes ? 0 : 2);
    return { at: [it.x + gx * c + gz * s + far * Math.sin(yaw), it.z + gz * c - gx * s + far * Math.cos(yaw)], yaw, to: other };
}
