// tracks.js — what a digger and a tank go on: a belt with its bars, on either
// side, round a wheel at each end that turns as it goes and over small ones
// between.
const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/**
 * Make both with `kit`, `u` times as large as told: R, how far the belt's round ends are from their middle; far, how far
 * before and behind those middles are; out, how far to each side it runs, wide; bars, how many; mids: { r, at: [z, ...] },
 * the small wheels; hull, whether a beam runs between them. round(name, r) tells how large a wheel is.
 */
export function tracks(kit, u, { R, far, out, wide, bars, mids, hull = true }, { paint, trim, iron, steel }, round) {
    const p = (x, y, z) => [x * u, y * u, z * u], k1 = R / 0.38;
    const belt = (t) => {
        const straight = 2 * far, bend = Math.PI * R, s = t * (2 * straight + 2 * bend);
        if (s < straight) return [far - s, 0, 0];
        if (s < straight + bend) { const a = (s - straight) / R; return [-far - R * Math.sin(a), R - R * Math.cos(a), a]; }
        if (s < 2 * straight + bend) return [-far + s - straight - bend, 2 * R, Math.PI];
        const a = (s - 2 * straight - bend) / R;
        return [far + R * Math.sin(a), R + R * Math.cos(a), Math.PI + a];
    };
    for (const s of [-1, 1]) {
        const ring = (q) => Array.from({ length: 49 }, (_, i) => { const [z, y] = belt(i / 48 % 1); return [z * (1 - q / (far + R)), R + (y - R) * (1 - q / R)]; });
        const [a, b] = [ring(0), ring(0.05)];
        for (const x of [-0.5, 0.5]) kit.sheet([a, b].map((r) => r.map(([z, y]) => p(s * out + x * wide, y, z))), { of: 'rubber', thick: 0.01 * u });
        for (const r of [a, b]) kit.sheet([-0.5, 0.5].map((x) => r.map(([z, y]) => p(s * out + x * wide, y, z))), { of: 'rubber', thick: 0.012 * u });
        for (let i = 0; i < bars; i++) { const [z, y, turn] = belt((i + 0.5) / bars); kit.box(p(wide + 0.03, 0.035, 0.07), { at: p(s * out, y - 0.008 * Math.cos(turn), z), tilt: turn, ...iron }); }
        for (const z of [-far, far]) {
            const name = `wheel ${s > 0 ? 'left' : 'right'} ${z > 0 ? 'front' : 'back'}`;
            kit.part(name, { at: p(s * out, R, z) }, (k) => {
                k.turned([[0, -0.15], [0.12, -0.15], [0.14, -0.06], [0.27, -0.05], [0.27, 0.05], [0.14, 0.06], [0.12, 0.15], [0, 0.15]].map(([r, y]) => [r * k1 * u, y * u]), { roll: SIDE, ...paint });
                for (let i = 0; i < 12; i++) { const a = TURN * i / 12; k.box(p(0.08, 0.07 * k1, 0.06), { at: p(0, 0.29 * k1 * Math.cos(a), 0.29 * k1 * Math.sin(a)), tilt: a, ...paint }); }
                for (let i = 0; i < 5; i++) { const a = TURN * i / 5; k.ball(0.022 * u, { at: p(s * 0.16, 0.08 * Math.cos(a), 0.08 * Math.sin(a)), ...steel }); }
            });
            round(name, R * u);
        }
        for (const z of mids.at) {
            kit.turned([[0, -0.14], [mids.r, -0.14], [mids.r, 0.14], [0, 0.14]].map(([r, y]) => [r * u, y * u]), { at: p(s * out, mids.r + 0.05, z), roll: SIDE, ...iron });
            // (The larger have a face.)
            if (mids.r > 0.2) kit.turned([[0.7 * mids.r, 0], [0.55 * mids.r, 0.03], [0.28 * mids.r, 0.03], [0.26 * mids.r, 0.07], [0, 0.07]].map(([r, y]) => [r * u, y * u]), { at: p(s * (out + 0.14), mids.r + 0.05, z), roll: -s * SIDE, ...paint });
        }
        if (hull) kit.box(p(0.16, 0.2, 2 * far - 0.54), { at: p(s * out, R + 0.04, 0), ease: 0.03 * u, ...trim });
    }
}
