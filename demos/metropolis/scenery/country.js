// The open country's woods, the JS twin of shaders/country.bk: the same
// integer hashes, so the trees stood near the eye are where the ground
// shader paints the woods' canopy farther off.

/** pcg2d over an integer cell: two values in [0, 1) (country.bk hash22). */
export function hash22(cx, cz) {
    let x = (Math.imul(cx | 0, 1664525) + 1013904223) >>> 0;
    let y = (Math.imul(cz | 0, 1664525) + 1013904223) >>> 0;
    x = (x + Math.imul(y, 1664525)) >>> 0;
    y = (y + Math.imul(x, 1664525)) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    y = (y ^ (y >>> 16)) >>> 0;
    x = (x + Math.imul(y, 1664525)) >>> 0;
    y = (y + Math.imul(x, 1664525)) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    y = (y ^ (y >>> 16)) >>> 0;
    return [(x >>> 8) / 16777216, (y >>> 8) / 16777216];
}

export function vnoise2(px, pz) {
    const ix = Math.floor(px), iz = Math.floor(pz);
    const fx = px - ix, fz = pz - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash22(ix, iz)[0], b = hash22(ix + 1, iz)[0];
    const c = hash22(ix, iz + 1)[0], d = hash22(ix + 1, iz + 1)[0];
    const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
    return ab + (cd - ab) * uz;
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much of the open land at (x, z) is wood, 0 .. 1 (country.bk woods). */
export function woods(x, z) {
    const n = vnoise2(x * 0.0036 + 11.3, z * 0.0036 + 4.7);
    const outer = sstep(1200, 3200, Math.hypot(x, z)) * 0.22;
    return Math.max(0, sstep(0.46, 0.76, n + outer));
}
