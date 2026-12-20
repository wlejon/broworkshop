// lantern.js — a lantern that shines as one does: a candle in an open cage of
// iron under a little roof, with its light in the middle of it and nothing in
// the way, on a post of its own or hung by its ring from whatever is there.
const KNOWN = ['on', 'at', 'yaw', 'high', 'of', 'tint', 'size', 'color', 'bright', 'reach', 'name', 'glow'];

/**
 * Make the lantern `o` with `kit`; `inside` is the part it is made in, or
 * null. On a post, `at` is the post's foot, [x, z]; hung, [x, y, z] is where
 * its ring is. It is a part of its own unless it is made in one, named `name`.
 * Returns { name, flame: [x, y, z] }.
 */
export function lantern(kit, o, want, say, { inside, taken }) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`lantern: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`lantern has no option ${k}; it has ${KNOWN.join(', ')}`);
    const size = want.number(o.size ?? 0.36, "lantern's size", 0.05, 4);
    // (Three numbers say where its ring is; but told how high it is, or put on the ground, it is on a post.)
    const low = !inside && o.at?.length === 3 && o.at.every(Number.isFinite) && o.at[1] - 1.2 * size < kit.ground(o.at[0], o.at[2]);
    const on = o.on ?? (inside || (o.at?.length === 3 && o.high === undefined && !low) ? 'hang' : 'post'), yaw = want.number(o.yaw ?? 0, "lantern's yaw", -100, 100), s = size / 0.36;
    if (on !== 'post' && on !== 'hang') throw new TypeError(`lantern's on must be 'post' or 'hang', not ${say(on)}`);
    if (on === 'hang' && low) throw new Error(`a hung lantern's at is where its ring is, and this is ${(o.at[1] - kit.ground(o.at[0], o.at[2])).toFixed(1)} m above the ground: hang it higher, or leave out on for one on a post`);
    if (on === 'post' && inside) throw new Error(`a lantern on a post is not made inside a part (${inside}): hang it there`);
    const glow = { color: o.color ?? o.glow ?? [1, 0.7, 0.4], bright: want.number(o.bright ?? 1, "lantern's bright", 0, 20), reach: want.number(o.reach ?? 12 * Math.sqrt(s), "lantern's reach", 0.1, 60) };
    let ring;
    if (on === 'hang') ring = want.at(o.at ?? [0, 0, 0], "lantern's at");
    else {
        const at = o.at ?? [0, 0], x = want.number(at[0], "lantern's at x"), z = want.number(at.at(-1), "lantern's at z"), high = want.number(o.high ?? 2.3, "lantern's high", 0.5, 12), of = want.of(o.of, 'lantern', 'oak'), g = kit.ground(x, z), c = Math.cos(yaw), n = Math.sin(yaw), tint = o.tint ? { tint: o.tint } : {};
        // (Its arm reaches out to its front, +z.)
        const p = (out, y) => [x + out * n, y, z + out * c], thick = 0.11 * Math.sqrt(s), out = 0.2 * s + 0.24;
        kit.beam(p(0, g - 0.45), p(0, g + high), { wide: thick, yaw: 0, of, ...tint });
        kit.beam(p(-0.12, g + high - 0.1), p(out + 0.06, g + high - 0.1), { wide: thick * 0.7, of, ...tint });
        kit.beam(p(0.02, g + high - 0.48), p(out * 0.72, g + high - 0.13), { wide: thick * 0.5, of, ...tint });
        kit.rock(0.34, { at: p(0.03, g + 0.02), worn: 0.6, of: 'stone' });
        ring = p(out, g + high - 0.1 - thick * 0.3);
    }
    let name = o.name ?? 'lantern';
    for (let k = 2; taken(name); k++) name = `${o.name ?? 'lantern'} ${k}`;
    const make = (k, [x, y, z]) => {
        const at = (dx, dy, dz) => [x + dx * s, y + dy * s, z + dz * s], iron = { of: 'iron' };
        k.tube(Array.from({ length: 9 }, (_, i) => at(0.028 * Math.sin(i * 0.698), -0.028 + 0.028 * Math.cos(i * 0.698), 0)), 0.005 * s, { closed: true, ...iron });
        k.turned([[0.012, 0.1], [0.12, 0], [0.126, 0.006], [0.03, 0.105], [0.018, 0.14], [0, 0.145]].map(([r, h]) => [r * s, h * s]), { at: at(0, -0.195, 0), ...iron });
        k.turned([[0.066, 0], [0.07, 0.01], [0.066, 0.02], [0, 0.02]].map(([r, h]) => [r * s, h * s]), { at: at(0, -0.43, 0), ...iron });
        for (const a of [0.785, 2.356, 3.927, 5.498]) k.beam(at(0.062 * Math.cos(a), -0.415, 0.062 * Math.sin(a)), at(0.09 * Math.cos(a), -0.185, 0.09 * Math.sin(a)), { wide: Math.max(0.004, 0.009 * s), ...iron });
        k.turned([[0.026, 0], [0.024, 0.07], [0, 0.072]].map(([r, h]) => [r * s, h * s]), { at: at(0, -0.41, 0), of: 'plaster', tint: [0.9, 0.85, 0.72] });
        k.ball([0.036 * s, 0.062 * s, 0.036 * s], { at: at(0, -0.285, 0), of: 'glow', tint: glow.color });
        k.light({ at: at(0, -0.285, 0), ...glow });
    };
    if (inside) make(kit, ring); else kit.part(name, { at: ring }, (k) => make(k, [0, 0, 0]));
    return { name, flame: [ring[0], ring[1] - 0.285 * s, ring[2]] };
}
