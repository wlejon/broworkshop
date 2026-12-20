// play.js — a trampoline, which throws up who leaps on it (the role bounces), and
// a flying carpet, one sits on and flies (the role drives).
import { known } from "/app/make/parts.js";

const TURN = 2 * Math.PI;

/** Make the trampoline `o` with `kit`, its step at +z. Returns how high its mat is. */
export function trampoline(kit, o, want, say) {
    known(o, 'trampoline', ['wide', 'tint', 'trim'], say);
    const W = want.number(o.wide ?? 3.6, "trampoline's wide", 1.2, 12), R = W / 2, many = Math.max(8, 2 * Math.round(1.6 * W)), pad = { of: 'cloth', tint: o.tint ? want.tint(o.tint, "trampoline's tint") : [0.1, 0.3, 0.75] }, trim = { of: 'cloth', tint: o.trim ? want.tint(o.trim, "trampoline's trim") : [0.95, 0.75, 0.1] }, steel = { of: 'steel' };
    const ring = (r, a) => [r * Math.sin(a), r * Math.cos(a)], g = Math.max(...Array.from({ length: 12 }, (_, i) => kit.ground(...ring(R, TURN * i / 12)))), H = g + 0.62, mat = R - 0.36;
    // The mat, with its cross stitched on it, sprung from a ring of tube that stands on legs.
    kit.turned([[0, H - 0.015], [mat, H - 0.015], [mat, H], [0, H]], { of: 'cloth', tint: [0.07, 0.07, 0.08] });
    for (const yaw of [0, Math.PI / 2]) kit.box([0.55, 0.004, 0.05], { at: [0, H + 0.001, 0], yaw, ...trim });
    kit.tube(Array.from({ length: 48 }, (_, i) => { const [x, z] = ring(R - 0.06, TURN * i / 48); return [x, H - 0.03, z]; }), 0.026, { closed: true, ...steel });
    const springs = 4 * many;
    for (let i = 0; i < springs; i++) { const a = TURN * i / springs, [x, z] = ring(mat - 0.02, a), [u, v] = ring(R - 0.06, a); kit.tube([[x, H - 0.012, z], [u, H - 0.03, v]], 0.009, steel); }
    for (let i = 0; i < many; i++) {
        const a = TURN * i / many, b = TURN * (i + 1) / many, [x, z] = ring(R - 0.06, a), half = (a + b) / 2, rows = [R - 0.3, R - 0.16, R + 0.02].map((r, k) => Array.from({ length: 5 }, (_, j) => { const [u, v] = ring(r, a + (b - a) * j / 4); return [u, H + [0.012, 0.04, 0.012][k], v]; }));
        // (Pads over the springs, of two colours by turns.)
        kit.sheet(rows, { thick: 0.02, ...(i % 2 ? trim : pad) });
        if (i % 2 === 0) kit.tube([[x, H - 0.03, z], [1.03 * x, kit.ground(1.03 * x, 1.03 * z) - 0.05, 1.03 * z]], 0.024, steel);
        else { const [u, v] = ring(R - 0.06, half); kit.ball(0.012, { at: [u, H - 0.03, v], ...steel }); }
    }
    // Steps to it, as many as the slope before it asks for.
    for (let i = 1, y = H, z = R + 0.28; i < 12 && y - kit.ground(0, z) > 0.4; i++, z += 0.36) {
        y -= 0.33;
        kit.box([0.8, 0.05, 0.36], { at: [0, y, z], of: 'pine', ease: 0.012 });
        for (const s of [-1, 1]) for (const k of [-1, 1]) kit.beam([s * 0.35, Math.min(y - 0.05, kit.ground(s * 0.35, z + 0.13 * k) - 0.15), z + 0.13 * k], [s * 0.35, y, z + 0.13 * k], { wide: 0.045, of: 'pine' });
    }
    return H;
}

/** Make the carpet `o` with `kit`, its front +z, hanging over the ground in the wave it flies with; one sits at 'rider'. */
export function carpet(kit, o, want, say) {
    known(o, 'carpet', ['long', 'wide', 'tint', 'trim', 'band'], say);
    const L = want.number(o.long ?? 2.6, "carpet's long", 1, 12), W = want.number(o.wide ?? Math.max(0.75, 0.62 * L), "carpet's wide", 0.7, 8), look = (tint, as, what) => ({ of: 'cloth', tint: tint ? want.tint(tint, `carpet's ${what}`) : as });
    const field = look(o.tint, [0.5, 0.05, 0.07], 'tint'), gold = look(o.trim, [0.85, 0.62, 0.2], 'trim'), band = look(o.band, [0.06, 0.11, 0.32], 'band'), cream = { of: 'cloth', tint: [0.85, 0.78, 0.62] };
    // (It lies in a wave from end to end, its front curled up and its sides a little.)
    const base = Math.max(0, kit.ground(0, 0)) + 0.34, lies = (x, z) => base + 0.05 * Math.sin(5.2 * z / L * 2) + 0.34 * Math.max(0, z / L - 0.28) ** 1.4 * L + 0.05 * Math.abs(2 * x / W) ** 3;
    /** A piece of it over x from a to b and z from c to d, `up` over its foot. */
    const piece = (a, b, c, d, up, look) => {
        const n = Math.max(2, Math.ceil((d - c) / L * 24)), m = b - a > 0.3 * W ? 10 : 3;
        kit.sheet(Array.from({ length: n + 1 }, (_, i) => { const z = c + (d - c) * i / n; return Array.from({ length: m + 1 }, (_, j) => { const x = a + (b - a) * j / m; return [x, lies(x, z) + up, z]; }); }), { thick: 0.008, ...look });
    };
    const w = W / 2, l = L / 2, e = 0.06 * W;
    piece(-w, w, -l, l, 0, field);
    for (const [from, to, up, as] of [[0.3, 1.3, 0.006, gold], [1.3, 3, 0.006, band], [3, 3.4, 0.006, gold]]) {
        const a = from * e, b = to * e;
        for (const s of [-1, 1]) { piece(...[s * (w - a), s * (w - b)].sort((p, q) => p - q), -l + a, l - a, up, as); piece(-w + b, w - b, ...[s * (l - a), s * (l - b)].sort((p, q) => p - q), up, as); }
    }
    // Its figures: diamonds along the band, and one within another in the middle.
    const patch = (x, z, r, q, up, look) => kit.sheet(Array.from({ length: 2 * Math.max(2, Math.ceil(q / L / 0.024)) + 1 }, (_, i) => i / Math.max(2, Math.ceil(q / L / 0.024)) - 1).map((t) => { const half = Math.max(0.002, (1 - Math.abs(t)) * r); return [-1, 0, 1].map((k) => [x + k * half, lies(x + k * half, z + t * q) + up, z + t * q]); }), { thick: 0.008, smooth: false, ...look });
    const along = Math.round(L / 0.2), across = Math.round(W / 0.2);
    for (const s of [-1, 1]) { for (let i = 1; i < along; i++) patch(s * (w - 2.15 * e), -l + L * i / along, 0.5 * e, 0.06, 0.012, i % 2 ? cream : gold); for (let i = 2; i < across - 1; i++) patch(-w + W * i / across, s * (l - 2.15 * e), 0.05, 0.5 * e, 0.012, i % 2 ? cream : gold); }
    for (const [k, up, as] of [[1, 0.006, gold], [0.88, 0.011, band], [0.6, 0.016, cream], [0.5, 0.021, field], [0.2, 0.026, gold]]) patch(0, 0, k * 0.27 * W, k * 0.3 * L, up, as);
    for (const s of [-1, 1]) for (const t of [-1, 1]) patch(s * 0.2 * W, t * 0.27 * L, 0.05 * W, 0.05 * L, 0.006, cream);
    // Fringes at its ends, and a tassel at each corner.
    const threads = Math.round(W / 0.045);
    for (const s of [-1, 1]) for (let i = 0; i <= threads; i++) { const x = -w + W * i / threads, y = lies(x, s * l); kit.tube([[x, y, s * (l - 0.01)], [x, y - 0.02, s * (l + 0.05)], [x, y - 0.07, s * (l + 0.085)]], 0.006, cream); }
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const at = [s * (w + 0.01), lies(w, t * l) - 0.02, t * (l + 0.01)];
        kit.ball(0.028, { at, ...gold });
        kit.turned([[0, -0.17], [0.034, -0.17], [0.02, -0.05], [0.012, 0]], { at: [at[0], at[1] - 0.015, at[2]], ...gold });
    }
    kit.spot('rider', [0, lies(0, -0.1 * L), -0.1 * L], { seat: 0.02 });
}
