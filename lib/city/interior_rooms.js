// lib/city/interior_rooms.js — the furniture interior.js puts in a flat's
// rooms and an office's: a chair, and one room of a flat (a bedroom, a
// living room or a kitchen by its hash), and their colours.

export const WOOD = [[0.36, 0.24, 0.14], [0.46, 0.33, 0.20], [0.26, 0.18, 0.12]];
export const FABRIC = [[0.30, 0.34, 0.42], [0.45, 0.20, 0.16], [0.36, 0.40, 0.30], [0.55, 0.50, 0.42], [0.20, 0.22, 0.24]];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// A chair at (x, z) local, its sitter facing (fx, fz) (a unit axis): four
// legs, the seat, the back behind the sitter.
export function chair(g, x, z, y0, fx, fz, col) {
    const h = 0.22, L = 0.025, legC = [0.18, 0.18, 0.19];
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) g.box(x + a * (h - L) - L, y0, z + b * (h - L) - L, x + a * (h - L) + L, y0 + 0.43, z + b * (h - L) + L, legC, 1 | 2 | 16 | 32);
    g.box(x - h, y0 + 0.43, z - h, x + h, y0 + 0.48, z + h, col);
    const bx = x - fx * (h - 0.03), bz = z - fz * (h - 0.03);
    const ax = Math.abs(fz) * h + Math.abs(fx) * 0.03, az = Math.abs(fx) * h + Math.abs(fz) * 0.03;
    g.box(bx - ax, y0 + 0.48, bz - az, bx + ax, y0 + 0.95, bz + az, col);
    g.add('chair');
}

// One room of a flat: a bedroom, a living room or a kitchen, by its hash.
export function room(g, panel, lights, world, r, R) {
    const { x0, x1, z0, z1, fy0, fy1, back, on } = r;
    const w = x1 - x0, d = z1 - z0;
    if (w < 1.8 || d < 1.8) return;
    // The window wall is at z1 for the front band, z0 for the back.
    const inZ = back ? z1 : z0, sg = back ? -1 : 1;
    const kind = R();
    const wood = WOOD[Math.floor(R() * WOOD.length)], fab = FABRIC[Math.floor(R() * FABRIC.length)];
    const cx = (x0 + x1) / 2;
    const zIn = (t) => inZ + sg * t;   // t metres from the inner wall toward the window
    const bx = (a0, a1, y0, y1, t0, t1, col, faces) => {
        const za = zIn(t0), zb = zIn(t1);
        g.box(a0, fy0 + y0, Math.min(za, zb), a1, fy0 + y1, Math.max(za, zb), col, faces);
    };
    // A rug.
    bx(cx - w * 0.3, cx + w * 0.3, 0.005, 0.015, d * 0.3, d * 0.75, mix3(fab, [0.8, 0.78, 0.72], 0.4), 4);
    g.add('rug');
    if (kind < 0.4 && w > 2.6 && d > 3.2) {
        // Bedroom: the bed's head on the inner wall, nightstands, a wardrobe.
        bx(cx - 0.8, cx + 0.8, 0, 0.45, 0.05, 2.1, wood);
        bx(cx - 0.78, cx + 0.78, 0.45, 0.62, 0.1, 2.05, [0.86, 0.85, 0.82]);
        bx(cx - 0.78, cx + 0.78, 0.62, 0.7, 0.15, 0.6, [0.9, 0.9, 0.88]);
        bx(cx - 0.78, cx + 0.78, 0.62, 0.66, 0.7, 2.05, fab);
        bx(cx - 0.8, cx + 0.8, 0, 1.05, 0.0, 0.08, wood);
        bx(cx - 1.35, cx - 0.9, 0, 0.55, 0.05, 0.5, wood);
        bx(cx + 0.9, cx + 1.35, 0, 0.55, 0.05, 0.5, wood);
        g.add('bed'); g.add('nightstand'); g.add('nightstand');
        if (w > 3.4) { bx(x0 + 0.05, x0 + 0.65, 0, 2.0, d * 0.55, Math.min(d - 0.4, d * 0.55 + 1.6), wood); g.add('wardrobe'); }
    } else if (kind < 0.75) {
        // Living room: a sofa on a side wall, a low table, a shelf, a television.
        bx(x0 + 0.05, x0 + 0.95, 0, 0.42, d * 0.25, d * 0.25 + 2.1, fab);
        bx(x0 + 0.05, x0 + 0.3, 0.42, 0.85, d * 0.25, d * 0.25 + 2.1, fab);
        bx(x0 + 1.4, x0 + 2.0, 0, 0.4, d * 0.3, d * 0.3 + 1.0, wood);
        bx(x1 - 0.4, x1 - 0.05, 0, 0.5, d * 0.25, d * 0.25 + 1.6, wood);
        bx(x1 - 0.12, x1 - 0.08, 0.8, 1.5, d * 0.3, d * 0.3 + 1.2, [0.03, 0.03, 0.035]);
        bx(cx - 0.6, cx + 0.6, 0, 1.9, 0.02, 0.38, wood);
        for (let k = 0; k < 4; k++) bx(cx - 0.55, cx + 0.55, 0.4 + k * 0.42, 0.42 + k * 0.42, 0.04, 0.36, mix3(wood, [0.9, 0.85, 0.7], 0.3));
        g.add('sofa'); g.add('coffee table'); g.add('sideboard'); g.add('television'); g.add('bookcase');
    } else {
        // Kitchen: units and a counter along the inner wall, a table and chairs.
        bx(x0 + 0.1, x1 - 0.1, 0, 0.9, 0.02, 0.62, [0.85, 0.84, 0.80]);
        bx(x0 + 0.1, x1 - 0.1, 0.9, 0.94, 0.0, 0.64, [0.25, 0.25, 0.27]);
        bx(x0 + 0.1, x1 - 0.1, 1.5, 2.2, 0.02, 0.36, [0.85, 0.84, 0.80]);
        g.add('kitchen units'); g.add('wall cupboards'); g.add('table');
        const tz = d * 0.6;
        bx(cx - 0.6, cx + 0.6, 0.72, 0.76, tz - 0.4, tz + 0.4, wood);
        bx(cx - 0.05, cx + 0.05, 0, 0.72, tz - 0.05, tz + 0.05, wood);
        for (const [ox, oz] of [[-0.85, 0], [0.85, 0], [0, -0.65], [0, 0.65]]) {
            if (tz + oz + 0.25 > d - 0.1) continue;
            const fz = -Math.sign(oz) * sg;
            chair(g, cx + ox, zIn(tz + oz), fy0, -Math.sign(ox), oz ? fz : 0, wood);
        }
    }
    // A plant by the window, sometimes.
    if (R() < 0.5) {
        const px = R() < 0.5 ? x0 + 0.35 : x1 - 0.35, pt = d - 0.45;
        bx(px - 0.16, px + 0.16, 0, 0.35, pt - 0.16, pt + 0.16, [0.45, 0.28, 0.18]);
        bx(px - 0.28, px + 0.28, 0.35, 0.95, pt - 0.28, pt + 0.28, [0.10, 0.22, 0.07]);
        g.add('plant');
    }
    // The ceiling lamp; a light when the facade shows the room lit.
    const lz = (z0 + z1) / 2;
    panel(cx, lz, 0.22, 0.22);
    lights.push({ p: world(cx, fy1 - 0.35, lz), lit: on, office: false });
}
