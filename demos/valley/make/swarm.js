// swarm.js — small things on the wing: bees, butterflies, dragonflies and
// fireflies, each about a place of its own. shaders/stuff.bk flies them; they
// are out by day, or by night if that is when they are (things.js).
import { random } from "/lib/nature/noise.js";

/** Each kind: what stuff.bk flies it as, when it is out, its colours, its body's half sizes and its wings (m), each [x out, y up, z along] from its root round. */
const KINDS = {
    bees: { of: 'bee', when: 'day', tints: [[0.85, 0.55, 0.1]], body: [0.007, 0.007, 0.013], wing: [[0, 0.004, 0.006], [0.02, 0.006, 0.004], [0.024, 0.006, -0.006], [0.01, 0.004, -0.006]], clear: [0.8, 0.82, 0.85] },
    butterflies: { of: 'butterfly', when: 'day', tints: [[0.95, 0.55, 0.12], [0.96, 0.94, 0.85], [0.4, 0.55, 0.92], [0.95, 0.85, 0.3]], body: [0.003, 0.003, 0.016], wing: [[0, 0.002, 0.008], [0.03, 0.002, 0.028], [0.042, 0.002, 0.014], [0.02, 0.002, -0.002], [0.03, 0.002, -0.022], [0.012, 0.002, -0.026], [0, 0.002, -0.006]] },
    dragonflies: { of: 'bee', when: 'day', tints: [[0.15, 0.5, 0.65], [0.2, 0.6, 0.35]], body: [0.004, 0.004, 0.034], wing: [[0, 0.003, 0.02], [0.05, 0.004, 0.026], [0.052, 0.004, 0.016], [0.006, 0.003, 0.01], [0.048, 0.003, 0.004], [0.046, 0.003, -0.008], [0, 0.003, 0.002]], clear: [0.75, 0.82, 0.85] },
    fireflies: { of: 'firefly', when: 'night', tints: [[0.7, 1, 0.08]], body: [0.016, 0.016, 0.016], wing: null },
};
const KNOWN = ['kind', 'many', 'at', 'wide', 'high', 'spots', 'tint', 'size', 'name'];

/** Let out the swarm `o`: it is a part of its own, named as its kind is. */
export function swarm(kit, o, want, say, add, { inside, taken, born }) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`swarm: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`swarm has no option ${k}; it has ${KNOWN.join(', ')}`);
    if (inside) throw new Error(`a swarm is a part of its own, and is not made inside one (${inside})`);
    const kind = o.kind ?? 'bees', K = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
    if (!K) throw new TypeError(`swarm's kind must be one of ${Object.keys(KINDS).join(', ')}, not ${say(kind)}`);
    const many = Math.round(want.number(o.many ?? 12, "swarm's many", 1, 150)), at = o.at ?? [0, 0], x0 = want.number(at[0], "swarm's at x"), z0 = want.number(at.at(-1), "swarm's at z"), wide = want.number(o.wide ?? 4, "swarm's wide", 0, 60), high = want.number(o.high ?? 0.9, "swarm's high", 0, 20), size = want.number(o.size ?? 1, "swarm's size (times the usual)", 0.3, 5);
    const spots = o.spots?.length ? o.spots.map((p, i) => want.at(p, `swarm's spot ${i}`)) : null, colour = kind === 'fireflies' ? want.light : want.color, tints = (o.tint ? [o.tint] : K.tints).map((t) => colour(t, "swarm's tint")), chance = kit.chance, homes = tints.map(() => []);
    for (let i = 0; i < many; i++) {
        const r = wide / 2 * Math.sqrt(chance()), a = 6.283 * chance(), x = x0 + r * Math.sin(a), z = z0 + r * Math.cos(a), s = spots?.[Math.floor(chance() * spots.length) % spots.length];
        homes[i % tints.length].push((s ? [s[0], s[1] + 0.12, s[2]] : [x, kit.ground(x, z) + high * (0.6 + 0.8 * chance()), z]).map((v) => Math.round(v * 1e3) / 1e3));
    }
    let name = o.name ?? kind;
    for (let k = 2; taken(name); k++) name = `${o.name ?? kind} ${k}`;
    kit.part(name, { at: [0, 0, 0] }, () => { for (const [i, own] of homes.entries()) if (own.length) add('swarm', { of: K.of, tint: tints[i] }, { kind, homes: own, size, seed: Math.floor(chance() * 1e6) }); });
    born(name, K.when);
    return { name };
}

/** The shapes of a swarm, one for each of it: where a corner lies in its own body is its q, by which it is flown. */
export function swarmOf({ kind, homes, size, tint, seed }, tintOf) {
    const { body, wing, clear } = KINDS[kind], rnd = random(seed + 1), all = [];
    for (const home of homes) {
        const k = 1.3 * size * (0.85 + 0.3 * rnd()), bodyOf = { tint, p: [], n: [], q: [], i: [] }, put = (s, q, n) => { const v = q.map((c) => c * k); s.q.push(...v); s.p.push(...v.map((c, i) => c + home[i])); s.n.push(...n); return s.p.length / 3 - 1; };
        for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const b = j / 4 * Math.PI, a = i / 6 * 6.2832, d = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)]; put(bodyOf, d.map((c, n) => c * body[n]), d); if (j && i) { const v = bodyOf.p.length / 3 - 1; bodyOf.i.push(v, v - 1, v - 8, v, v - 8, v - 7); } }
        all.push(bodyOf);
        if (!wing) continue;
        // (Its wings are of the same piece, and beat together.)
        const wings = clear ? { tint: tintOf(clear), p: [], n: [], q: [], i: [] } : bodyOf;
        for (const s of [-1, 1]) { const from = wings.p.length / 3; for (const [x, y, z] of wing) put(wings, [s * (x + body[0] * 0.5), y, z], [0, 1, 0]); for (let i = 1; i + 1 < wing.length; i++) wings.i.push(from, from + i, from + i + 1); }
        if (wings !== bodyOf) { wings.twin = true; all.push(wings); }
    }
    return all;
}
