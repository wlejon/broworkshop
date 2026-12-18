// wild.js — the beasts as they are with one another: a hunter (the leopard)
// stalks the nearest of the prey now and then, low and slow, its head down,
// and when it is near enough it rushes; the prey that see it near (or the
// bear, which they keep clear of too) bolt away from it at a gallop, stop
// further off to watch it, and go home once it has gone. The cows trot off
// rather than gallop; one lying does not get up. Before they bolt, those that
// see a hunter stalking a little further off stop and stare at it; one calling
// turns its neighbours' heads.

/** How each kind is with the rest: 'hunter', 'prey', 'big' (kept clear of), or none. */
export const ROLES = { leopard: 'hunter', bear: 'big', hind: 'prey', stag: 'prey', horse: 'prey', cow: 'prey', hare: 'prey', courser: 'prey', strider: 'prey', puff: 'prey', faun: 'prey', hexa: 'prey' };

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** How a hunter goes: m/s stalking and rushing, how near it rushes from, how long it rushes (s). */
const STALK = 0.55, RUSH = 5.2, RUSH_FROM = 5.5, RUSH_FOR = 4;
/**
 * How near prey let a hunter come before they bolt (m: stalking low it comes
 * nearer unseen than rushing), or the bear; how long they run (s), at what pace.
 */
const WARY = { stalk: 4.5, rush: 12, big: 5 }, BOLT_FOR = 3.5, BOLT = { cow: 2.6 }, GALLOP = 4.8;

/**
 * Whether `b` goes about with the others this step (and if it does, how: its
 * going, turn, look and head set), of `each` the beasts, `steer` how main.js
 * turns one toward a place at a pace, dt s. Each keeps its own state on it (`wild`).
 */
export function wild(b, each, steer, dt) {
    const role = ROLES[b.kind.id], w = (b.wild ??= { state: 'free', t: 0, next: 45 + 30 * Math.random() });
    w.t += dt;
    if (role === 'hunter') return hunt(b, w, each, steer, dt);
    if (role === 'prey' && !b.kind.lies) return flee(b, w, each, steer);
    return false;
}

function hunt(b, w, each, steer, dt) {
    const crouch = (k) => { b.creature.height = -0.09 * k; };
    if (w.state === 'free') {
        w.next -= dt;
        if (w.next > 0) { crouch(0); return false; }
        // The nearest of the prey on its feet, not too far.
        const prey = each.filter((o) => ROLES[o.kind.id] === 'prey' && !o.kind.lies && dist(o, b) < 24).sort((p, q) => dist(p, b) - dist(q, b))[0];
        if (!prey) { w.next = 10; return false; }
        Object.assign(w, { state: 'stalk', prey, t: 0 });
    }
    const prey = w.prey, far = dist(prey, b);
    if (w.state === 'stalk') {
        // Low, slow, its head down and its eyes on it.
        crouch(1);
        b.down = 0.3; b.look = 0;
        steer(b, [prey.x, prey.z], STALK);
        if (far < RUSH_FROM) Object.assign(w, { state: 'rush', t: 0 });
        else if (w.t > 40 || far > 15) Object.assign(w, { state: 'home', t: 0 });
        return true;
    }
    if (w.state === 'rush') {
        crouch(0.3);
        b.down = 0;
        steer(b, [prey.x + 1.2 * Math.sin(prey.yaw) * prey.speed, prey.z + 1.2 * Math.cos(prey.yaw) * prey.speed], RUSH);
        if (w.t > RUSH_FOR || far < 1.1) Object.assign(w, { state: 'home', t: 0 });
        return true;
    }
    // Back to its own place, at a walk, done for a while.
    crouch(0);
    b.down = 0.1;
    if (steer(b, b.home, 0.95) || w.t > 60) Object.assign(w, { state: 'free', next: 35 + 40 * Math.random() });
    return true;
}

function flee(b, w, each, steer) {
    // What frightens it: a hunter stalking or rushing, or the bear; the nearest
    // within its wariness sets it off, and it runs from all of them at once,
    // each the more the nearer (so it does not bolt from the one into the other).
    let from = null, near = Infinity, ax = 0, az = 0;
    for (const o of each) {
        const r = ROLES[o.kind.id], d = Math.max(0.5, dist(o, b)), wary = r === 'big' ? WARY.big : r === 'hunter' ? WARY[o.wild?.state] : 0;
        if (!wary) continue;
        if (d < wary && d < near) { from = o; near = d; }
        if (d < 2 * Math.max(wary, WARY.big)) { ax += (b.x - o.x) / (d * d); az += (b.z - o.z) / (d * d); }
    }
    // (Free, it heeds what goes on about it: a hunter stalking a little beyond its wariness, it
    // stops, lifts its head and stares at it; another calling near, it looks round at it.)
    if (!from && w.state === 'free') {
        let heed = null, most = 0;
        for (const o of each) {
            if (o === b) continue;
            const d = dist(o, b), stalker = ROLES[o.kind.id] === 'hunter' && o.wild?.state === 'stalk' && d < 2.2 * WARY.stalk;
            const k = stalker ? 2 : (o.calling ?? 0) > 0 && d < 14 ? 1 : 0;
            if (k > most) { heed = o; most = k; }
        }
        w.heed = heed;
        if (heed) {
            const a = Math.atan2(heed.x - b.x, heed.z - b.z) - b.yaw;
            b.look = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(a), Math.cos(a))));
            if (most === 2) { b.going = b.turn = 0; b.down = 0; b.to = null; return true; }
        }
    }
    if (from && w.state !== 'bolt') Object.assign(w, { state: 'bolt', t: 0, from });
    if (from) w.from = from;
    if (w.state === 'bolt') {
        // Away from them, and on, a little toward home so as not to run off the world.
        const f = w.from;
        if (!ax && !az) { ax = b.x - f.x; az = b.z - f.z; }
        const l = Math.hypot(ax, az) || 1;
        const hx = b.home[0] - b.x, hz = b.home[1] - b.z, hl = Math.hypot(hx, hz) || 1, k = 0.35 * smooth(6, 16, hl);
        b.down = 0; b.look = 0; b.calling = 0;
        steer(b, [b.x + 6 * (ax / l * (1 - k) + hx / hl * k), b.z + 6 * (az / l * (1 - k) + hz / hl * k)], BOLT[b.kind.id] ?? GALLOP);
        if (w.t > BOLT_FOR && !from) Object.assign(w, { state: 'watch', t: 0 });
        return true;
    }
    if (w.state === 'watch') {
        // Stood, its head up, turned to look at where it was.
        const f = w.from, a = Math.atan2(f.x - b.x, f.z - b.z) - b.yaw;
        b.going = b.turn = 0; b.down = 0;
        b.look = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(a), Math.cos(a))));
        if (w.t > 5 && dist(f, b) > 8) Object.assign(w, { state: 'home', t: 0 });
        return true;
    }
    if (w.state === 'home') {
        b.down = 0.1; b.look = 0;
        if (steer(b, b.home, 0.9) || w.t > 50) Object.assign(w, { state: 'free', t: 0 });
        return true;
    }
    return false;
}
