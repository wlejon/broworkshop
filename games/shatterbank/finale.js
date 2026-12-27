// finale.js — how a night is seen once it is over: the gold that is left comes together
// in one heap on the floor, the guards stand behind it as they have grown, and before it
// everybody who kept it, each with what they did most of.
import { WIDE, TILES, TOLL, MIRROR, GUARDS, force } from "./floor.js";
import { DEEPNESS, coin, guard, person, thief } from "./shapes.js";

/** What somebody can have done most: how much of it, from how much on it counts, and how it is said. The rarer come first. */
const FEATS = [
    [(d) => d.most, 8, (n) => `smashed ${n} gold at one blow`],
    [(d) => d.smashed, 4, (n) => `gave the guards ${n} gold`],
    [(d) => d.deeds, 1, (n) => `did ${n} ${n === 1 ? 'thing' : 'things'}`],
];
/** By seat, what each did. Nobody is told the same as somebody else, as long as there is something else to tell. */
export function feats(players) {
    const left = players.filter((p) => p.on), out = new Map();
    for (const [of, least, say] of FEATS) {
        const p = left.reduce((a, o) => (!a || of(o.did) > of(a.did) ? o : a), null);
        if (!p || of(p.did) < least) continue;
        out.set(p.i, say(of(p.did))); left.splice(left.indexOf(p), 1);
    }
    for (const p of left) out.set(p.i, p.did.deeds ? FEATS[2][2](p.did.deeds) : 'came along');
    return out;
}

/** Where columns of coins can stand in a heap, from its middle outwards: [x, y, how far], in coins' widths. */
const SPOTS = [];
for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const x = i + (j % 2 ? 0.5 : 0), y = j * 0.87; SPOTS.push([x, y, Math.hypot(x, y)]); }
SPOTS.sort((a, b) => a[2] - b[2]);
/** n coins as a heap: how many lie at each spot. It is as steep whatever its size. */
export function heap(n) {
    let top = 0, all = [];
    for (let sum = 0; sum < n; ) { top++; all = SPOTS.map(([x, y, d]) => Math.max(0, Math.round(top - d * 5 + ((x * 5 + y * 9) % 3 | 0)))); sum = all.reduce((a, k) => a + k, 0); }
    // (What is too much is missing at the edge, where the last ones roll.)
    for (let over = all.reduce((a, k) => a + k, 0) - n, k = all.length - 1; over > 0; k = k ? k - 1 : all.length - 1) if (all[k]) { all[k]--; over--; }
    return all;
}

/** Shows the end of a night. `plate` and `text` write as the view does; `age` counts pictures since the night was over. */
export function ending(g, s, { me, glad = true, age, u, ox, oy, foot, plate, colours }) {
    const mx = ox + WIDE * u / 2, d = u * DEEPNESS, my = oy + d * 3.55, piles = [];
    for (let t = 0; t < TILES; t++) if (s.floor.gold[t]) piles.push([t, s.floor.gold[t]]);
    // Each pile sets out a little after the one before it, coin by coin.
    let there = Math.min(s.late || 0, s.sum), k = 0; const flying = [], lying = [];
    for (const [t, n] of piles) for (let i = 0; i < n; i++, k++) {
        const f = (age - 25 - k * 90 / Math.max(90, s.sum)) / 32;
        if (f >= 1) there++; else if (f > 0) flying.push([t, i, f]); else lying.push([t, i]);
    }
    if (!piles.length) there = s.sum;
    // The guards, behind; those of one night are never so many that they do not fit.
    const guards = s.floor.guards, wide = Math.min(1.25, (WIDE - 1) / Math.max(1, guards.length));
    guards.forEach((o, i) => {
        const f = Math.min(1, age / 60), go = f * f * (3 - 2 * f), [ax, ay] = foot(o.at), bx = mx + (i - (guards.length - 1) / 2) * wide * u, by = oy + d * 1.35, x = ax + (bx - ax) * go, y = ay + (by - ay) * go;
        guard(g, x, y, u * 1.1, o, 0);
        plate(o.kind === MIRROR ? `Mirror +${1 + o.grown}` : `${GUARDS[o.kind].name} ${force(s.floor, o)}`, x, y + u * 0.15, { size: Math.max(12, u * 0.115), colour: '#fff', back: '#221c2ad0' });
    });
    // The heap, from the back to the front.
    const r = u * 0.13, high = heap(there), order = SPOTS.map((p, i) => [p, high[i]]).filter((o) => o[1]).sort((a, b) => a[0][1] - b[0][1]);
    if (order.length) { const far = Math.max(...order.map(([p]) => p[2])) + 1; for (const [f, x] of [[1.05, 0.9], [1, 0.6], [0.95, 0.3]]) { g.fillStyle = '#1b162028'; g.beginPath(); g.ellipse(mx + r * x, my + r * 0.2, far * r * 1.72 * f, far * r * 0.82 * f, 0, 0, 2 * Math.PI); g.fill(); } }
    for (const [[x, y], n] of order) for (let j = 0; j < n; j++) coin(g, mx + x * r * 2 + ((j * 7 + Math.round(x * 4)) % 5 - 2) * r * 0.07, my + y * r - j * r * 0.29, r, j + Math.round(x + y), j === n - 1);
    for (const [t, i] of lying) { const [x, y] = foot(t); coin(g, x + ((i / 8 | 0) % 3 - 1) * r * 2, y - (i % 8) * r * 0.29 - (i / 24 | 0) * r, r, i, i % 8 === 7); }
    for (const [t, i, f] of flying) { const [x, y] = foot(t); coin(g, x + (mx - x) * f + Math.sin(i * 2.4) * u * 0.18 * Math.sin(f * Math.PI), y + (my - u * 0.15 - y) * f - Math.sin(f * Math.PI) * u * (0.55 + (i % 4) * 0.08), r, i, true); }
    // A lost night: the bank is bare, and the last of them goes off with it.
    if (!s.sum) { const f = Math.min(1, age / 240); if (f < 1) thief(g, mx + f * WIDE * u * 0.62, my, u, TOLL, { sack: 20, hop: (age / 24) % 1 }); }
    // Everybody, before it.
    const on = s.players.filter((p) => p.on), did = feats(on), gap = Math.min(2.6, (WIDE + 0.2) / Math.max(1, on.length)), y = oy + d * 5.75;
    on.forEach((p, i) => {
        const x = mx + (i - (on.length - 1) / 2) * gap * u, joy = s.won && glad && age > 60 ? Math.abs(Math.sin((age + i * 13) * 0.07)) * Math.max(0.25, 1 - (age - 60) / 400) : 0;
        person(g, x, y, u * 1.3, colours[p.i], joy);
        plate([...(p.past || []), p.i === me ? 'you' : p.name].filter(Boolean).join(', then ').replace(/^you$/, 'You'), x, y + u * 0.27, { size: Math.max(14, u * 0.15), colour: colours[p.i] });
        plate(did.get(p.i), x, y + u * 0.27 + Math.max(22, u * 0.22), { size: Math.max(12, u * 0.112), colour: '#f3ede0' });
    });
}
