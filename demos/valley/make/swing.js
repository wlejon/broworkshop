// swing.js — what goes to and fro (the role sways): a garden swing of one seat
// or a row of them, each a part 'swing', 'swing 2'..., which hangs from its
// beam by ropes and sways about x; and the swing boat of a fair, a ship on two
// arms between trestles, the part 'boat', which sways about z.
import { known } from "/app/make/parts.js";

const on = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/** Make the garden swing `o` with `kit`; one looks along +z from it. Returns { beam: how high it hangs, seats }. */
export function swing(kit, o, want, say) {
    known(o, 'swing', ['high', 'seats', 'wide', 'of', 'tint', 'seatTint', 'rope'], say);
    const H = want.number(o.high ?? 2.5, "swing's high", 1.2, 9), many = o.seats ?? 1, q = Math.sqrt(H / 2.5);
    if (!Number.isInteger(many) || many < 1 || many > 5) throw new RangeError(`swing's seats must be a whole number from 1 to 5, not ${say(many)}`);
    const wide = want.number(o.wide ?? 0.56, "swing's wide", 0.3, 2.4), each = wide + 0.5, half = many * each / 2 + 0.16, stride = 0.36 * H;
    const wood = { of: o.of ?? 'oak', ...(o.tint ? { tint: o.tint } : {}) }, plank = { of: 'pine', tint: o.seatTint ?? [0.62, 0.16, 0.1] }, rope = { of: 'cloth', tint: o.rope ?? [0.6, 0.48, 0.3] }, iron = { of: 'iron' };
    const under = [-half, 0, half].flatMap((x) => [-stride, 0, stride].map((z) => kit.ground(x, z))), base = Math.max(...under), beam = base + H, d = 0.13 * q;

    kit.beam([-half - 0.28, beam, 0], [half + 0.28, beam, 0], { wide: 1.15 * d, round: true, ...wood });
    for (const s of [-1, 1]) {
        const foot = (g) => [s * (half + 0.22), kit.ground(s * (half + 0.22), g * stride) - 0.3, g * stride], near = (g, t) => { const f = foot(g); return f.map((v, i) => v + ([s * half, beam + 0.02, g * 0.05][i] - v) * t); };
        for (const g of [-1, 1]) kit.beam(near(g, 0), near(g, 1.03), { wide: d, round: true, ...wood });
        kit.beam(near(-1, 0.36), near(1, 0.36), { wide: 0.75 * d, round: true, ...wood });
        // Lashed where they cross.
        for (const k of [-1, 0, 1]) kit.tube(on(0, 1.82 * Math.PI, 14).map((a) => [s * half + k * 0.028 * q, beam + 0.02 + 0.82 * d * Math.cos(a), 0.95 * d * Math.sin(a)]), 0.013 * q, { closed: true, ...rope });
    }
    const low = base + 0.46 * Math.min(1, H / 2), drop = beam - low;
    for (let i = 0; i < many; i++) {
        const x = (i - (many - 1) / 2) * each, name = i ? `swing ${i + 1}` : 'swing', w = wide / 2;
        kit.part(name, { at: [x, beam, 0] }, (k) => {
            for (const s of [-1, 1]) {
                const u = s * (w - 0.07);
                k.tube(on(0, 1.8 * Math.PI, 9).map((a) => [u, 0.66 * d * Math.cos(a), 0.66 * d * Math.sin(a)]), 0.011, { closed: true, ...iron });
                k.tube([[u, -0.6 * d, 0], [u, -0.5 * drop, 0], [u, -drop - 0.035, 0]], 0.013, rope);
                k.ball([0.026, 0.03, 0.026], { at: [u, -drop - 0.06, 0], ...rope });
            }
            k.box([wide, 0.034, 0.25], { at: [0, -drop - 0.017, 0], ease: 0.012, ...plank });
        });
        kit.spot(`seat ${i + 1}`, [x, low - 0.45, 0], { seat: 0.45, part: name });
    }
    return { beam, seats: many };
}

/** Make the swing boat `o` with `kit`, its side to +z. Returns { hub, long, seats }. */
export function swingboat(kit, o, want, say) {
    known(o, 'swingboat', ['long', 'high', 'tint', 'trim', 'frame'], say);
    const L = want.number(o.long ?? 7, "swingboat's long", 4, 16), H = want.number(o.high ?? 1.05 * L, "swingboat's high", 0.8 * L, 1.8 * L), W = 0.26 * L, half = L / 2;
    const paint = { of: 'enamel', tint: o.tint ?? [0.55, 0.07, 0.06] }, trim = { of: 'gold', ...(o.trim ? { of: 'enamel', tint: o.trim } : {}) }, frame = { of: 'enamel', tint: o.frame ?? [0.86, 0.84, 0.78] }, deck = { of: 'pine' }, wood = { of: 'oak', tint: [0.36, 0.22, 0.13] };
    const side = W / 2 + 0.42, stride = 0.5 * H, under = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => kit.ground(a * stride, b * side))), base = Math.max(...under), hub = base + H, t = 0.05 * Math.sqrt(H);

    // Its trestles, and the axle between them.
    for (const s of [-1, 1]) {
        const z = s * side;
        for (const g of [-1, 1]) {
            const x = g * stride, low = kit.ground(x, z) - 0.35;
            kit.beam([x, low, z], [0, hub + 0.02, z], { wide: 2 * t, ...frame });
            kit.box([0.6, 0.22, 0.6], { at: [x, kit.ground(x, z) + 0.02, z], of: 'stone' });
        }
        // (A place on the leg to the side `g`, `k` of the way up it.)
        const leg = (g, k) => { const low = kit.ground(g * stride, z) - 0.35; return [g * stride * (1 - k), low + (hub + 0.02 - low) * k, z]; };
        kit.beam(leg(-1, 0.3), leg(1, 0.3), { wide: 1.5 * t, ...frame });
        for (let i = 0; i <= 8; i++) for (const g of [-1, 1]) { const [x, y] = leg(g, 0.14 + 0.09 * i); kit.ball(0.05, { at: [x, y, z + s * (t + 0.02)], of: 'glow', tint: i % 2 ? [1, 0.5, 0.1] : [1, 0.8, 0.45] }); }
        kit.turned([[0, 0], [0.34, 0], [0.34, 0.06], [0.2, 0.12], [0, 0.14]], { at: [0, hub, z + s * (t - 0.02)], tilt: s * Math.PI / 2, ...trim });
    }
    kit.beam([0, hub, -side - 0.05], [0, hub, side + 0.05], { wide: 2.2 * t, round: true, of: 'iron' });

    const seats = [], rows = Math.max(1, Math.floor((half - 0.9) / 0.85));
    kit.part('boat', { at: [0, hub, 0] }, (k) => {
        const floor = 0.62 + base - hub + 0.5, keel = floor - 0.45, rise = 0.2 * L;
        // Her hull: ribs from keel to gunwale, up at both her ends and drawn together there.
        const at = (u, v, s) => {
            const a = Math.abs(u), w = W / 2 * Math.sqrt(Math.max(0, 1 - a ** 3.2)) * (0.35 + 0.65 * Math.sin(0.5 * Math.PI * Math.min(1, v * 1.25 + 0.05))), top = floor + 0.55 + rise * a ** 2.4, bottom = keel + 0.75 * rise * a ** 2.8;
            return [u * half * (1 + 0.09 * v * a), bottom + (top - bottom) * v, s * w];
        };
        const N = 24, shell = (u0, u1) => [...on(1, 0, 8).map((v) => [v, -1]), ...on(0, 1, 8).map((v) => [v, 1])].map(([v, s]) => on(u0, u1, N).map((u) => at(u, v, s)));
        k.sheet(shell(-1, 1), { ...paint, thick: 0.05 });
        for (const s of [-1, 1]) {
            k.tube(on(-1, 1, N).map((u) => at(u, 1.01, s * 1.02)), 0.05, trim);
            k.tube(on(-0.97, 0.97, N).map((u) => at(u, 0.62, s * 1.02)), 0.022, trim);
            for (const u of on(-0.6, 0.6, 5)) { const [x, y, z] = at(u, 0.82, s); k.ball([0.1, 0.1, 0.03], { at: [x, y, z + s * 0.02], ...trim }); }
        }
        // A head at each end, curled over.
        for (const g of [-1, 1]) {
            const [x, y] = at(g, 1, 1), r = 0.075 * L;
            k.tube(on(0, 1, 14).map((q) => { const a = 1.5 * Math.PI * q, c = r * (1 - 0.62 * q); return [x + g * (0.02 + r * 0.1 + c * Math.sin(a) * 0.7), y + r * 0.9 - c * Math.cos(a) * 0.9, 0]; }), on(0.1, 0.045, 14).map((v) => v * Math.sqrt(L / 7)), trim);
        }
        // Her floor, level but for her ends, and benches across it, all to face her middle.
        /** How far to each side there is room in her at `y`, so far along. */
        const room = (u, y) => { const low = at(u, 0, 1)[1], high = at(u, 1, 1)[1]; return at(u, Math.max(0, Math.min(1, (y - low) / (high - low))), 1)[2] - 0.05; };
        for (const u of on(-0.56, 0.56, Math.round(0.56 * L / 0.24))) { const w = room(u, floor - 0.03); if (w > 0.1) k.box([0.23, 0.04, 2 * w], { at: [u * half, floor, 0], ...deck }); }
        for (let r = 0; r < rows; r++) for (const g of [-1, 1]) {
            const x = g * (0.55 + 0.85 * r), u = x / half, up = Math.max(floor, at(u, 0, 1)[1] + 0.1), w = 2 * Math.min(room(u, up + 0.38), room(u + g * 0.2 / half, up + 0.5));
            k.box([0.38, 0.06, w], { at: [x, up + 0.44, 0], ...wood, ease: 0.015 });
            k.box([0.06, 0.4, w], { at: [x + g * 0.2, up + 0.68, 0], roll: -g * 0.14, ...paint });
            for (const s of [-1, 1]) k.box([0.3, 0.44, 0.05], { at: [x, up + 0.22, s * Math.max(0.1, Math.min(w / 2 - 0.12, room(u, up + 0.05) - 0.04))], ...wood });
            // (What they hold on to, from gunwale to gunwale before them.)
            const [bx, by, bz] = at((x - g * 0.4) / half, 1, 1);
            k.tube([[bx, by, -bz], [bx, by + 0.1, 0.1 - bz], [bx, by + 0.12, 0], [bx, by + 0.1, bz - 0.1], [bx, by, bz]], 0.018, trim);
            const n = w > 1.3 ? 2 : 1;
            for (let i = 0; i < n; i++) seats.push([x, up, n === 2 ? (i ? 1 : -1) * w / 4 : 0, g]);
        }
        // What she hangs by: an arm from the axle to her gunwale before and behind, on both her sides.
        for (const s of [-1, 1]) for (const g of [-1, 1]) { const p = at(g * 0.46, 0.97, s); k.beam([0, 0, s * (W / 2 + 0.1)], [p[0], p[1], p[2] + s * 0.03], { wide: 1.3 * t, round: true, of: 'steel' }); }
        k.turned([[0.12, 0], [0.24, 0], [0.24, W + 0.36], [0.12, W + 0.36]], { at: [0, 0, -W / 2 - 0.18], tilt: Math.PI / 2, of: 'iron' });
    });
    seats.slice(0, 20).forEach(([x, y, z, g], i) => kit.spot(`seat ${i + 1}`, [x, hub + y, z], { yaw: -g * Math.PI / 2, seat: 0.48, part: 'boat' }));

    // A stage to get in from, with its steps.
    const sz = side + 0.75, sg = Math.max(...[-0.9, 0.9].flatMap((x) => [sz - 0.4, sz + 0.4].map((z) => kit.ground(x, z)))) + 0.32;
    kit.box([2, 0.06, 0.9], { at: [0, sg, sz], ...deck });
    for (const x of [-0.9, 0.9]) for (const z of [sz - 0.38, sz + 0.38]) kit.beam([x, kit.ground(x, z) - 0.2, z], [x, sg, z], { wide: 0.1, ...wood });
    kit.box([1.4, 0.05, 0.3], { at: [0, (sg + kit.ground(0, sz + 0.62)) / 2, sz + 0.62], ...deck });
    for (const x of [-0.6, 0.6]) kit.beam([x, kit.ground(x, sz + 0.62) - 0.2, sz + 0.62], [x, (sg + kit.ground(0, sz + 0.62)) / 2, sz + 0.62], { wide: 0.08, ...wood });
    return { hub, long: L, seats: Math.min(20, seats.length) };
}
