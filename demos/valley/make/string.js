// string.js — what is strung over a feast or a path: paper lanterns, lit by
// night, or flags, on lines that hang as lines do between posts of their own.
const KNOWN = ['line', 'high', 'hang', 'many', 'tints', 'size', 'posts', 'of'], HANGS = ['lanterns', 'flags'];
const TINTS = { lanterns: [[1, 0.62, 0.3], [1, 0.42, 0.3], [1, 0.8, 0.45]], flags: [[0.75, 0.15, 0.12], [0.9, 0.7, 0.15], [0.15, 0.4, 0.65], [0.2, 0.5, 0.25], [0.9, 0.88, 0.8]] };

/** String what `o` says with `kit` over the [x, z] points of its `line`. Returns { top: how high its posts are, at: [[x, y, z], ...] where each thing hangs }. */
export function string(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`string: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`string has no option ${k}; it has ${KNOWN.join(', ')}`);
    if (!Array.isArray(o.line) || o.line.length < 2 || o.line.length > 12) throw new TypeError("string's line must be 2 to 12 points [x, z], a post at each");
    const line = o.line.map((p, i) => [want.number(p?.[0], `string's line ${i + 1}'s x`), want.number(p?.at?.(-1), `string's line ${i + 1}'s z`)]), hang = o.hang ?? 'lanterns';
    if (!HANGS.includes(hang)) throw new TypeError(`string's hang is ${HANGS.join(' or ')}, not ${say(hang)}`);
    const lamps = hang === 'lanterns', size = want.number(o.size ?? (lamps ? 0.34 : 0.3), "string's size", 0.08, 1.5), of = want.of(o.of, 'string', 'oak'), tints = o.tints ?? TINTS[hang];
    if (!Array.isArray(tints) || !tints.length) throw new TypeError("string's tints must be a list of colours, [[r, g, b], ...]");
    tints.forEach((t) => want.light(t, "string's tint"));
    const spans = line.slice(1).map((b, i) => [line[i], b, Math.hypot(b[0] - line[i][0], b[1] - line[i][1])]), far = spans.reduce((s, [, , l]) => s + l, 0);
    if (spans.some(([, , l]) => l < 0.8 || l > 25)) throw new RangeError(`string's posts are to be 0.8 to 25 m apart, and these are ${spans.map(([, , l]) => l.toFixed(1)).join(', ')}`);
    const many = Math.round(want.number(o.many ?? far / (lamps ? 0.85 : 0.42), "string's many", 1, 120)), ground = line.map(([x, z]) => kit.ground(x, z));
    // (Level, its lowest lantern over the heads of those under it: `high` is from the highest ground.)
    const top = Math.max(...ground) + want.number(o.high ?? 3.3, "string's high", 1, 12), at = [], rnd = kit.chance;
    if (o.posts !== false) line.forEach(([x, z], i) => {
        kit.beam([x, ground[i] - 0.4, z], [x, top + 0.06, z], { wide: 0.1, round: true, of });
        kit.ball(0.075, { at: [x, top + 0.1, z], of });
    });
    let n = 0;
    for (const [[ax, az], [bx, bz], l] of spans) {
        const sag = 0.07 * l, on = (t) => [ax + (bx - ax) * t, top - sag * 4 * t * (1 - t), az + (bz - az) * t], mine = Math.max(1, Math.round(many * l / far)), yaw = Math.atan2(-(bz - az), bx - ax);
        kit.tube(Array.from({ length: 17 }, (_, i) => on(i / 16)), 0.009, { of: 'hide', tint: [0.3, 0.25, 0.18] });
        for (let i = 0; i < mine; i++) {
            const [x, y, z] = on((i + 0.5) / mine), tint = tints[n++ % tints.length];
            if (lamps) {
                const r = 0.5 * size * (0.9 + 0.2 * rnd()), tall = r * (rnd() < 0.5 ? 1.25 : 0.9), low = y - 0.1 - 0.08 * rnd() - tall;
                kit.beam([x, y, z], [x, low + tall, z], { wide: 0.006, of: 'iron' });
                // (Ribbed, as paper over hoops is, open at its foot with a ring of wood there and at its head.)
                kit.turned(Array.from({ length: 25 }, (_, k) => { const a = -1.32 + 2.64 * k / 24; return [r * Math.cos(a) * (1 - 0.035 * (k % 2)), tall * Math.sin(a)]; }), { at: [x, low, z], of: 'silk', tint });
                for (const e of [-1, 1]) kit.turned([[0, -0.012], [0.28 * r, -0.012], [0.28 * r, 0.012], [0, 0.012]], { at: [x, low + e * 0.98 * tall, z], of: 'oak', tint: [0.2, 0.12, 0.08] });
                at.push([x, low, z]);
            } else {
                const w = 0.5 * size;
                kit.plate([[-w, 0], [w, 0], [0, -1.5 * size]], { at: [x, y, z], yaw, tilt: 0.25 * (rnd() - 0.5), thick: 0.006, of: 'cloth', tint });
                at.push([x, y, z]);
            }
        }
    }
    // Their light: of four of them, from under each.
    if (lamps) { const lit = Math.min(4, at.length); for (let i = 0; i < lit; i++) { const [x, y, z] = at[Math.floor((i + 0.5) * at.length / lit)]; kit.light({ at: [x, y - 0.75 * size, z], color: [1, 0.66, 0.36], bright: 0.8, reach: 9 }); } }
    return { top, at };
}
