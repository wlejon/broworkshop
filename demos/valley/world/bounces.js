// bounces.js — what throws one up who comes down on it: things with the role
// `bounces` (roles.js), a trampoline, a great mushroom, a jelly. Who steps on to
// one stands on it; who leaps there goes higher each time, to as high as it throws.
const G = 9.8, USUAL = 3, LEAST = 1.5, GROWS = 1.3, KEEPS = 0.75;

/** The thing that one whose feet are at [x, y, z] stands on and that bounces, or null. `sizeOf(id)` is how { long, high } it is. */
export function bouncerAt({ things, world }, [x, y, z], sizeOf) {
    for (const [id, t] of Object.entries(things)) {
        const it = t.does?.bounces && world.things[id];
        if (!it || it.shown === false) continue;
        const { long, high } = sizeOf(id);
        // (On it, and neither on the ground beside it nor on what is over it.)
        if (Math.hypot(x - it.x, z - it.z) < 0.5 * long && y > it.y + Math.min(0.15, 0.5 * high) && y < it.y + high + 0.3) return id;
    }
    return null;
}

/** How fast one goes up again who comes down at `fast` m/s on what throws one `high` m; `leap` is how fast one leaps oneself, if one means to now, or 0. Null: one stays there. */
export function thrownUp(fast, high = USUAL, leap = 0) {
    const most = Math.sqrt(2 * G * high);
    if (leap) return Math.min(most, Math.max(leap, fast) * GROWS);
    return fast > LEAST ? Math.min(most, fast * KEEPS) : null;
}
