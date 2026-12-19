// fence.js — a fence along a line over the ground: posts let into it, and
// rails, pickets or woven hazel between them, with a gate in it if one is wanted.
const KNOWN = ['kind', 'high', 'of', 'tint', 'gate'], KINDS = ['rails', 'pickets', 'wattle'];

/** Put up the fence along `line`, [x, z] points, with `kit`; a line that ends where it began goes all round. The gate is the part 'gate', hinged on its left post. */
export function fence(kit, line, o, want, say, { inside, taken }) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`fence: give its options in an object after its line, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`fence has no option ${k}; it has ${KNOWN.join(', ')}`);
    const kind = o.kind ?? 'rails';
    if (!KINDS.includes(kind)) throw new TypeError(`fence's kind must be 'rails', 'pickets' or 'wattle', not ${say(kind)}`);
    if (inside) throw new Error(`a fence is not made inside a part (${inside})`);
    if (!Array.isArray(line) || line.length < 2 || line.length > 60) throw new TypeError(`fence: its line must be 2 to 60 points [x, z] on the ground, not ${say(line)}`);
    const at = line.map((p, i) => { if (!Array.isArray(p) || p.length < 2) throw new TypeError(`fence's point ${i} must be [x, z], not ${say(p)}`); return [want.number(p[0], `fence's point ${i}'s x`), want.number(p.at(-1), `fence's point ${i}'s z`)]; });
    const high = want.number(o.high ?? 0.9, "fence's high", 0.2, 4), look = { of: want.of(o.of, 'fence', kind === 'pickets' ? 'paint' : 'oak'), ...(o.tint ?? (kind === 'pickets' && !o.of) ? { tint: o.tint ?? [0.92, 0.91, 0.87] } : {}) }, chance = kit.chance, G = 1.05;
    let gate = null;
    if (o.gate) {
        // (It opens where its line comes nearest to the place told.)
        const gx = want.number(o.gate[0], "fence's gate x"), gz = want.number(o.gate.at(-1), "fence's gate z");
        for (let i = 1; i < at.length; i++) { const [a, b] = [at[i - 1], at[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < G + 0.1) continue; const d = Math.max(G / 2, Math.min(l - G / 2, ((gx - a[0]) * (b[0] - a[0]) + (gz - a[1]) * (b[1] - a[1])) / l)), off = Math.hypot(a[0] + (b[0] - a[0]) * d / l - gx, a[1] + (b[1] - a[1]) * d / l - gz); if (!gate || off < gate.off) gate = { i, d, off }; }
        if (!gate) throw new RangeError(`fence: no side of it is long enough for a gate ${G} m wide`);
    }
    const posts = new Set(), thick = Math.min(0.1, 0.05 + 0.05 * high), round = kind !== 'pickets';
    const post = ([x, z], more = 0) => { const key = `${x.toFixed(2)},${z.toFixed(2)}`; if (posts.has(key)) return; posts.add(key); const y = kit.ground(x, z); kit.beam([x, y - 0.4, z], [x + (round ? 0.03 * (chance() - 0.5) : 0), y + high + 0.06 + more, z], { wide: thick * (round ? 0.9 + 0.25 * chance() : 1), ...look }); };
    /** What fills it from `a` to `b`, one bay. */
    const bay = (a, b, put = kit, up = (x, z) => kit.ground(x, z)) => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), P = (t, h, off = 0) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return [x - (b[1] - a[1]) / l * off, up(x, z) + h, z + (b[0] - a[0]) / l * off]; };
        if (kind === 'wattle') { for (let n = Math.max(4, Math.round(high / 0.055)), k = 0; k < n; k++) put.tube([0, 0.25, 0.5, 0.75, 1].map((t, i) => P(t, 0.05 + (k + 0.5) * (high - 0.08) / n, (i % 2 ? 0.035 : -0.035) * (k % 2 ? 1 : -1))), 0.021 + 0.005 * chance(), { ...look, of: o.of ?? 'bark' }); for (const t of [0.25, 0.5, 0.75]) put.beam(P(t, -0.15), P(t, high + 0.03), { wide: 0.035, round: true, ...look }); return; }
        const rails = kind === 'pickets' ? [0.25, 0.78] : high > 1.3 ? [0.22, 0.5, 0.78, 0.97] : [0.42, 0.88], tall = high * 0.05;
        for (const h of rails) put.beam(P(0, h * high + (round ? tall * (chance() - 0.5) : 0)), P(1, h * high + (round ? tall * (chance() - 0.5) : 0)), { wide: 0.04, thick: 0.08, ...look });
        if (kind === 'pickets') for (let n = Math.max(2, Math.round(l / 0.145)), i = 0; i < n; i++) { const t = (i + 0.5) / n, foot = P(t, 0.06, 0.035), w = 0.038, [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; put.plate([[-w, 0], [w, 0], [w, high - 0.1], [0, high - 0.03], [-w, high - 0.1]], { thick: 0.02, at: foot, yaw: Math.atan2(-dz, dx), ...look }); }
    };
    const run = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / (kind === 'wattle' ? 1.3 : 1.7))), P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (let i = 0; i < n; i++) { post(P(i / n)); post(P((i + 1) / n)); if (l > 0.12) bay(P(i / n), P((i + 1) / n)); } };
    for (let i = 1; i < at.length; i++) {
        const [a, b] = [at[i - 1], at[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), P = (d) => [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l];
        if (l < 1e-3) continue;
        if (gate?.i !== i) { run(a, b); continue; }
        const from = P(gate.d - G / 2), to = P(gate.d + G / 2);
        if (gate.d - G / 2 > 0.05) run(a, from);
        if (l - gate.d - G / 2 > 0.05) run(to, b);
        post(from, 0.12); post(to, 0.12);
        let name = 'gate';
        for (let k = 2; taken(name); k++) name = `gate ${k}`;
        const y = kit.ground(...from), end = [(b[0] - a[0]) / l * (G - 0.12), (b[1] - a[1]) / l * (G - 0.12)], s = 0.06 / G;
        kit.part(name, { at: [from[0], y, from[1]] }, (k) => { const A = [end[0] * s, end[1] * s], level = () => Math.max(0.03, kit.ground(...to) - y); bay(A, end, k, level); for (const e of [A, end]) k.beam([e[0], level() + 0.06, e[1]], [e[0], level() + high, e[1]], { wide: 0.05, ...look }); if (kind === 'rails') k.beam([A[0], level() + 0.42 * high, A[1]], [end[0], level() + 0.88 * high, end[1]], { wide: 0.035, thick: 0.06, ...look }); });
    }
    return { posts: posts.size };
}
