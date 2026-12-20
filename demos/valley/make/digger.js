// digger.js — a digger: its tracks round their wheels, its house that goes round
// on them with the cab and the engine, and its arm of boom, stick and bucket,
// each moved by the ram that is seen to push it (world/levers.js).
import { known } from "/app/make/parts.js";

const KNOWN = ['long', 'tint', 'trim', 'engine'], SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the digger `o` with `kit`, its arm over +z; `round(name, r)` tells how large a wheel is. Returns how long its tracks are. */
export function digger(kit, o, want, say, { round }) {
    known(o, 'digger', KNOWN, say);
    const L = want.number(o.long ?? 3.2, "digger's long", 1.2, 9), u = L / 3.2, p = (x, y, z) => [x * u, y * u, z * u];
    const paint = { of: 'enamel', tint: o.tint ? want.color(o.tint, "digger's tint") : [0.85, 0.52, 0.03] }, trim = { of: 'enamel', tint: o.trim ? want.color(o.trim, "digger's trim") : [0.08, 0.08, 0.085] }, iron = { of: 'iron' }, steel = { of: 'steel' };
    const wheeled = (k, list, at, look) => k.turned(list.map(([r, y]) => [r * u, y * u]), { at: p(...at), roll: SIDE, ...look });

    // Its tracks: a belt with its bars, round a wheel at each end and over three small ones.
    const R = 0.38, far = 1.22, out = 0.88, wide = 0.46, belt = (t) => {
        const straight = 2 * far, bend = Math.PI * R, s = t * (2 * straight + 2 * bend);
        if (s < straight) return [far - s, 0, 0]; if (s < straight + bend) { const a = (s - straight) / R; return [-far - R * Math.sin(a), R - R * Math.cos(a), a]; }
        if (s < 2 * straight + bend) return [-far + s - straight - bend, 2 * R, Math.PI]; const a = (s - 2 * straight - bend) / R; return [far + R * Math.sin(a), R + R * Math.cos(a), Math.PI + a];
    };
    for (const s of [-1, 1]) {
        const ring = (q) => Array.from({ length: 49 }, (_, i) => { const [z, y] = belt(i / 48 % 1); return [z * (1 - q / (far + R)), R + (y - R) * (1 - q / R)]; });
        const [a, b] = [ring(0), ring(0.05)];
        for (const x of [-0.5, 0.5]) kit.sheet([a, b].map((r) => r.map(([z, y]) => p(s * out + x * wide, y, z))), { of: 'rubber', thick: 0.01 * u });
        for (const r of [a, b]) kit.sheet([-0.5, 0.5].map((x) => r.map(([z, y]) => p(s * out + x * wide, y, z))), { of: 'rubber', thick: 0.012 * u });
        for (let i = 0; i < 34; i++) { const [z, y, turn] = belt((i + 0.5) / 34); kit.box(p(wide + 0.03, 0.035, 0.07), { at: p(s * out, y + (y < R ? 1 : -1) * 0 + 0.008 * Math.cos(turn) * -1, z), tilt: turn, ...iron }); }
        for (const z of [-far, far]) {
            const name = `wheel ${s > 0 ? 'left' : 'right'} ${z > 0 ? 'front' : 'back'}`;
            kit.part(name, { at: p(s * out, R, z) }, (k) => {
                k.turned([[0, -0.15], [0.12, -0.15], [0.14, -0.06], [0.27, -0.05], [0.27, 0.05], [0.14, 0.06], [0.12, 0.15], [0, 0.15]].map(([r, y]) => [r * u, y * u]), { roll: SIDE, ...paint });
                for (let i = 0; i < 12; i++) { const a = TURN * i / 12; k.box(p(0.08, 0.07, 0.06), { at: p(0, 0.29 * Math.cos(a), 0.29 * Math.sin(a)), tilt: a, ...paint }); }
                for (let i = 0; i < 5; i++) { const a = TURN * i / 5; k.ball(0.022 * u, { at: p(s * 0.16, 0.08 * Math.cos(a), 0.08 * Math.sin(a)), ...steel }); }
            });
            round(name, R * u);
        }
        for (const z of [-0.6, 0, 0.6]) wheeled(kit, [[0, -0.14], [0.15, -0.14], [0.15, 0.14], [0, 0.14]], [s * out, 0.2, z], iron);
        kit.box(p(0.16, 0.2, 1.9), { at: p(s * out, 0.42, 0), ease: 0.03 * u, ...trim });
    }
    kit.box(p(1.5, 0.24, 1.0), { at: p(0, 0.5, 0), ease: 0.04 * u, ...trim });
    kit.turned([[0, 0.6], [0.55, 0.6], [0.55, 0.78], [0, 0.78]].map(([r, y]) => [r * u, y * u]), iron);

    // Its house: the deck, its engine under a hood with louvres, the weight behind, the cab at one side of the arm.
    const X = -0.28, cab = { x: 0.48, w: 0.42, y: 0.16, h: 1.62, z: -0.5, l: 1.18 };
    kit.engine({ fuel: 'diesel', cylinders: 4, litres: 3.4, gears: 2, muffled: 0.4, ...o.engine, at: p(0, 1.0, -0.9), hidden: true, mass: Math.max(300, Math.min(60000, Math.round(7500 * u ** 3))) });
    kit.part('house', { at: p(0, 0.8, 0), by: 'turn', secs: 11 }, (k) => {
        k.box(p(1.9, 0.14, 2.3), { at: p(0, 0.08, -0.22), ease: 0.03 * u, ...trim });
        k.box(p(1.86, 0.74, 0.85), { at: p(0, 0.52, -0.97), ease: 0.08 * u, ...paint });
        k.loft([[-1.72, 1.5, 0.62, 0.42], [-1.62, 1.8, 0.7, 0.42], [-1.36, 1.92, 0.72, 0.42]].map((q) => q.map((v) => v * u)), { square: 0.8, ...trim });
        for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(p(0.02, 0.035, 0.5), { at: p(s * 0.935, 0.36 + 0.09 * i, -0.97), ...trim });
        // (Beside the arm, away from the cab, its tank with steps up to it.)
        k.box(p(0.42, 0.5, 1.1), { at: p(-0.73, 0.4, 0.02), ease: 0.05 * u, ...paint });
        k.box(p(0.3, 0.03, 0.25), { at: p(-0.73, 0.67, 0.3), ...iron });
        k.tube([p(-0.92, 0.65, 0.5), p(-0.92, 1.15, 0.45), p(-0.92, 1.15, -0.5), p(-0.92, 0.8, -0.6)], 0.016 * u, steel);
        k.turned([[0.05, 0], [0.05, 0.4], [0.06, 0.42], [0.045, 0.44], [0, 0.44]].map(([r, y]) => [r * u, y * u]), { at: p(-0.5, 0.86, -0.85), ...iron });
        k.smoke({ at: p(-0.5, 1.34, -0.85), wide: 0.08 * u, tall: 1.3, thick: 0.3, dark: 0.6 });
        // What its boom turns in.
        for (const s of [-1, 1]) k.plate([[0.1, 0.1], [1.0, 0.1], [1.02, 0.36], [0.72, 0.72], [0.45, 0.72], [0.1, 0.4]].map(([z, y]) => [z * u, y * u]), { thick: 0.05 * u, at: p(X + s * 0.17, 0, 0), yaw: -SIDE, ...paint });
        const { x, w, y, h, z, l } = cab, P = (a, b, c) => p(x + a * w, y + b * h, z + c * l);
        k.box(p(2 * w + 0.06, 0.09, l + 0.1), { at: P(0, 1, 0.5), ease: 0.04 * u, ...paint });
        k.box(p(2 * w, 0.42 * h, 0.05), { at: P(0, 0.21, 0), ...paint });
        for (const s of [-1, 1]) {
            k.box(p(0.05, 0.36 * h, l), { at: P(s, 0.18, 0.5), ...paint });
            for (const c of [0, 0.55, 1]) k.beam(P(s, 0, c), P(s, 1, c === 1 ? 0.94 : c), { wide: 0.05 * u, ...paint });
        }
        k.box(p(2 * w, 0.16 * h, 0.05), { at: P(0, 0.08, 1), ...paint });
        k.seat({ at: P(0, 0.02, 0.32), high: 0.42 * u, wide: 0.46 * u, back: 0.5 * u, tint: [0.07, 0.07, 0.08] });
        for (const s of [-0.6, 0.6]) { k.tube([P(s, 0.02, 0.66), P(s, 0.4, 0.7)], 0.014 * u, steel); k.ball(0.034 * u, { at: P(s, 0.42, 0.7), of: 'rubber' }); }
        for (const s of [-0.75, 0.75]) { wheeled(k, [[0, -0.03], [0.07, -0.03], [0.08, 0.03], [0, 0.03]], [x + s * w, y + h + 0.1, z + l], trim); k.ball(p(0.065, 0.065, 0.02), { at: p(x + s * w, y + h + 0.1, z + l + 0.07), of: 'glow', tint: [1, 0.93, 0.75] }); }
    });
    kit.spot('driver', p(cab.x, 0.8 + cab.y + 0.03, cab.z + 0.4 * cab.l), { seat: 0.42 * u, part: 'house' });
    kit.part('glass', { at: p(0, 0.8, 0), on: 'house' }, (k) => {
        const { x, w, y, h, z, l } = cab, P = (a, b, c) => p(x + 0.98 * a * w, y + b * h, z + c * l), pane = { of: 'pane', thick: 0.008, smooth: false };
        k.sheet([[P(-1, 0.16, 1), P(1, 0.16, 1)], [P(-1, 0.97, 0.95), P(1, 0.97, 0.95)]], pane);
        k.sheet([[P(-1, 0.43, 0.01), P(1, 0.43, 0.01)], [P(-1, 0.97, 0.01), P(1, 0.97, 0.01)]], pane);
        for (const s of [-1, 1]) k.sheet([[P(s, 0.36, 0), P(s, 0.36, 1)], [P(s, 0.97, 0), P(s, 0.97, 0.95)]], pane);
    });

    // Its arm. Each piece is cut from plate along its middle line, [z, y, how deep], from where it turns.
    const limb = (k, line, thick) => {
        const side = (s) => line.map(([z, y, d], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(z - s * d / 2 * (b[1] - a[1]) / l) * u, (y + s * d / 2 * (b[0] - a[0]) / l) * u]; });
        k.plate([...side(-1), ...side(1).reverse()], { thick: thick * u, yaw: -SIDE, ...paint });
    };
    const pin = (k, [z, y], long, r = 0.055) => k.tube([p(-long, y, z), p(long, y, z)], r * u, steel);
    const boom = [1.35, 0.6], tip = [3.1, 3.5], wrist = [1.42, 4.2];
    kit.part('boom', { at: p(X, ...boom), on: 'house', by: 'raise', tilt: [0.95, -0.42], secs: 3.6 }, (k) => {
        limb(k, [[0, 0, 0.2], [0.45, 0.75, 0.36], [0.95, 1.32, 0.44], [1.6, 1.62, 0.36], [2.3, 1.72, 0.28], [2.9, 1.75, 0.18]], 0.2);
        pin(k, [0, 0], 0.2, 0.07); pin(k, [2.9, 1.75], 0.17);
    });
    kit.part('stick', { at: p(X, ...tip), on: 'boom', by: 'reach', tilt: [0.7, -1.0], secs: 2.8 }, (k) => {
        limb(k, [[-0.28, 0.42, 0.16], [0.02, 0.02, 0.34], [0.36, -0.8, 0.22], [0.7, -1.68, 0.14]], 0.16);
        for (const s of [-1, 1]) k.plate([[-0.14, -0.16], [0.16, -0.12], [0.14, 0.16], [-0.1, 0.18]].map(([z, y]) => [z * u, y * u]), { thick: 0.02 * u, at: p(s * 0.1, 0, 0), yaw: -SIDE, ...paint });
    });
    kit.part('bucket', { at: p(X, ...wrist), on: 'stick', by: 'grip', tilt: [-1.45, 0], secs: 1.1 }, (k) => {
        const cup = [[-0.02, 0.06], [0.2, -0.02], [0.3, -0.25], [0.24, -0.5], [0.04, -0.68], [-0.24, -0.72], [-0.6, -0.56]], half = 0.36;
        k.sheet([-half, half].map((x) => cup.map(([z, y]) => p(x, y, z))), { ...trim, thick: 0.035 * u });
        for (const s of [-1, 1]) k.plate(cup.map(([z, y]) => [z * u, y * u]), { thick: 0.03 * u, at: p(s * half, 0, 0), yaw: -SIDE, ...trim });
        for (const x of [-0.3, -0.1, 0.1, 0.3]) k.beam(p(x, -0.57, -0.57), p(x, -0.5, -0.74), { wide: 0.07 * u, thick: 0.035 * u, ...steel });
        pin(k, [0, 0], 0.14); pin(k, [0.2, 0.08], 0.12, 0.04);
        for (const s of [-1, 1]) k.plate([[-0.1, -0.1], [0.28, -0.08], [0.25, 0.14], [0, 0.1]].map(([z, y]) => [z * u, y * u]), { thick: 0.03 * u, at: p(s * 0.12, 0, 0), yaw: -SIDE, ...trim });
    });
    kit.spot('scoop', p(X, wrist[0] - 0.7, wrist[1] - 0.2), { part: 'bucket' });
    kit.part('earth', { at: p(X, ...wrist), on: 'bucket', full: 'load' }, (k) => {
        for (let i = 0; i < 70; i++) { const a = 2.4 * i, q = Math.sqrt(i / 70); k.rock((0.12 + 0.09 * kit.chance()) * u, { at: p(0.31 * q * Math.sin(a), -0.5 + 0.28 * (1 - q * q) + 0.05 * kit.chance(), -0.17 + 0.27 * q * Math.cos(a)), of: 'earth', worn: 0.3 }); }
    });

    // Its rams, each a cylinder on the one piece and a rod on the next, that point at each other.
    const ram = (n, on, a, other, b, x = 0) => {
        const way = [b[0] - a[0], b[1] - a[1]], A = p(X + x, ...a), B = p(X + x, ...b), along = (t) => p(0, t * way[0], t * way[1]);
        kit.part(`ram ${n}`, { at: A, on, aims: [other, B] }, (k) => { k.tube([along(0), along(0.6)], 0.062 * u, trim); k.ball(0.075 * u, { at: [0, 0, 0], ...trim }); });
        kit.part(`rod ${n}`, { at: B, on: other, aims: [on, A] }, (k) => { k.tube([along(0), along(-0.72)], 0.034 * u, steel); k.ball(0.06 * u, { at: [0, 0, 0], ...steel }); });
    };
    ram(1, 'house', [1.02, 1.0], 'boom', [2.28, 1.62]);
    ram(2, 'boom', [3.2, 1.95], 'stick', [3.52, 3.22]);
    ram(3, 'stick', [3.1, 3.74], 'bucket', [1.5, 4.4]);
    return L;
}
