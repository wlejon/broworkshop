// lib/city/interior_shop.js — a ground floor of shops, or a shed, furnished
// for interior.js: a shop's shelving in rows behind the front, stocked, a
// counter and till by the door and display tables behind the window; where
// a shop's sign names a place to eat or drink (signs.bk's names, by the same
// hashes), its tables and chairs and a counter along its back instead; a
// shed's pallet racking and crates. Every panel of the ceiling a lamp.

// Packaging: cartons, labels, bottles (linear).
const GOODS = [[0.62, 0.12, 0.08], [0.08, 0.22, 0.55], [0.85, 0.65, 0.12], [0.12, 0.42, 0.18], [0.8, 0.78, 0.72], [0.45, 0.22, 0.42], [0.9, 0.42, 0.08], [0.15, 0.15, 0.16], [0.55, 0.62, 0.7], [0.7, 0.55, 0.4]];
const PALLET_LOAD = [[0.62, 0.48, 0.3], [0.55, 0.42, 0.26], [0.8, 0.8, 0.78], [0.2, 0.35, 0.6], [0.7, 0.62, 0.45]];
// signs.bk's names that are cafés, restaurants and bars (CAFE, PIZZA, DINER, NOODLES, BAR,
// TEA ROOM, SUSHI, TACOS), of its NAMES.
const EATERIES = new Set([1, 9, 13, 19, 23, 24, 25, 31]);
const NAMES = 32;
const TABLE_TOPS = [[0.45, 0.32, 0.2], [0.82, 0.8, 0.76], [0.12, 0.12, 0.13], [0.6, 0.47, 0.32]];

/** Whether the shop front at u (m along the front face) is a place to eat (signs.bk's shop_sign). */
export function eateryAt(M, u, bw, nb, hash3) {
    const bay = Math.max(0, Math.min(nb - 1, Math.floor(u / bw)));
    const F32 = Math.fround;
    const span = 2 + Math.floor(F32(hash3(M.id, 17, 3) * 3));
    const unit = Math.floor(bay / span);
    return EATERIES.has(Math.min(Math.floor(F32(hash3(unit, M.id, 43) * NAMES)), NAMES - 1));
}

/**
 * Furnish floor box `b` ({ ix0, ix1, iz0, iz1, fy0, fy1, ch }, the front at iz1) of mass `M` as
 * `use` ('shop' or 'shed'): `g` the floor's builder, `lights` its point lights, `panel(x, z, w, d)`
 * a ceiling lamp, `world(x, y, z)` local to world, `litRoom`/`glowRoom` interior.js's, `R` its
 * random, `bw`/`nb` the front's bays, `hash3` interior.js's (facade.bk's), `fabric` its colours.
 */
export function furnishShop(use, { g, lights, M, b, R, panel, world, litRoom, glowRoom, bw, nb, hash3, fabric }) {
    const { ix0, ix1, iz0, iz1, fy0, fy1, ch } = b;
    const shed = use === 'shed';
    const eat = (x) => !shed && eateryAt(M, x + M.hw, bw, nb, hash3);
    if (litRoom(ix0, ix1, iz0, iz1)) glowRoom(ix0, ix1, iz0, iz1);
    // Shelving in rows behind the front.
    for (let x = ix0 + 2; x < ix1 - 2; x += shed ? 4.5 : 2.6) {
        if (eat(x - 0.5) || eat(x + 0.5)) continue;
        for (let z = iz0 + (shed ? 2 : 1.5); z < iz1 - 4.5; z += shed ? 6 : 99) {
            const z1 = Math.min(iz1 - (shed ? 2 : 4.2), z + (shed ? 4.5 : 99));
            const h = shed ? Math.min(ch - 0.6, 4.2) : 1.7;
            const rows = shed ? 3 : 4, frameC = shed ? [0.30, 0.38, 0.55] : [0.82, 0.82, 0.80];
            // Bays of uprights, a shelf at every level, a spine down the middle.
            const bay = shed ? 2.7 : 1.2;
            for (let zz = z; zz <= z1 + 1e-3; zz += bay) g.box(x - 0.45, fy0, Math.min(zz, z1) - 0.03, x + 0.45, fy0 + h, Math.min(zz, z1) + 0.03, shed ? [0.85, 0.45, 0.1] : frameC);
            if (!shed) g.box(x - 0.02, fy0, z, x + 0.02, fy0 + h, z1, frameC, 1 | 2);
            g.box(x - 0.45, fy0, z, x + 0.45, fy0 + 0.12, z1, frameC, 1 | 2 | 4);
            g.add(shed ? 'racking' : 'shelving');
            for (let k = 1; k <= rows; k++) {
                const y = fy0 + 0.12 + (k - 1) / rows * (h - 0.12);
                if (k > 1) g.box(x - 0.45, y - 0.03, z, x + 0.45, y, z1, frameC, 1 | 2 | 4 | 8);
                const top = Math.min(y + (h - 0.12) / rows - 0.06, fy0 + h - 0.02);
                if (shed) {
                    // Pallets: a load on a pallet, a gap here and there.
                    for (let zz = z + 0.15; zz + 1.1 < z1; zz += 1.3) {
                        if (R() < 0.15) continue;
                        g.box(x - 0.4, y, zz, x + 0.4, y + 0.14, zz + 1.1, [0.55, 0.40, 0.22], 1 | 2 | 4 | 16 | 32);
                        g.box(x - 0.38, y + 0.14, zz + 0.02, x + 0.38, y + 0.14 + (top - y - 0.14) * (0.5 + R() * 0.45), zz + 1.08, PALLET_LOAD[Math.floor(R() * PALLET_LOAD.length)], 1 | 2 | 4 | 16 | 32);
                        g.add('pallet');
                    }
                    continue;
                }
                // Goods: products shoulder to shoulder on both faces, each its own height and colour.
                for (const side of [-1, 1]) {
                    for (let zz = z + 0.05; zz < z1 - 0.1;) {
                        const wz = 0.12 + R() * 0.28, run = Math.min(zz + wz * (1 + Math.floor(R() * 4)), z1 - 0.05);
                        const col = GOODS[Math.floor(R() * GOODS.length)], hh = (top - y) * (0.35 + R() * 0.55);
                        if (R() > 0.08) g.box(side < 0 ? x - 0.43 : x + 0.05, y, zz, side < 0 ? x - 0.05 : x + 0.43, y + hh, run, col, (side < 0 ? 2 : 1) | 4 | 16 | 32);
                        zz = run + 0.02;
                    }
                }
                g.add('goods');
            }
        }
    }
    if (!shed) {
        // A counter and till by the door, display tables behind the window.
        if (!eat(ix0 + 2)) {
            g.box(ix0 + 0.8, fy0, iz1 - 3.2, ix0 + 3.2, fy0 + 1.05, iz1 - 2.5, [0.32, 0.22, 0.14]); g.add('counter');
            g.box(ix0 + 1.4, fy0 + 1.05, iz1 - 3.0, ix0 + 1.8, fy0 + 1.3, iz1 - 2.7, [0.1, 0.1, 0.11]); g.add('till');
        }
        for (let x = ix0 + 4.5; x < ix1 - 1.5; x += 3.2) {
            if (eat(x)) continue;
            g.box(x - 0.6, fy0, iz1 - 2.0, x + 0.6, fy0 + 0.8, iz1 - 1.2, [0.55, 0.42, 0.3]);
            g.box(x - 0.45, fy0 + 0.8, iz1 - 1.85, x + 0.45, fy0 + 0.95, iz1 - 1.35, fabric[(Math.floor(x) % fabric.length + fabric.length) % fabric.length]);
            g.add('display table');
        }
        eateries({ g, M, ix0, ix1, iz0, iz1, fy0, eat, R });
    } else {
        // A forklift's worth of crates on the floor.
        for (let x = ix0 + 3; x < ix1 - 3; x += 7) { g.box(x - 0.6, fy0, iz1 - 1.8, x + 0.6, fy0 + 1.2, iz1 - 0.6, [0.5, 0.36, 0.2]); g.add('crates'); }
    }
    for (let x = ix0 + 1.5; x < ix1 - 1; x += shed ? 6 : 3) {
        for (let z = iz0 + 1.5; z < iz1 - 1; z += shed ? 6 : 3) {
            panel(x, z, shed ? 0.2 : 0.5, shed ? 1.2 : 0.5);
            // Every panel a light (placeLights keeps the ones nearest the eye).
            // (A shed's are high-bay lamps, hung low enough and reaching far enough to light its floor.)
            lights.push(shed ? { p: world(x, Math.min(fy1 - 0.3, fy0 + 5.5), z), lit: true, office: true, range: 13, power: 700 } : { p: world(x, fy1 - 0.3, z), lit: true, office: true });
        }
    }
}

/** The eateries' floor: tables of two or four in a grid, their chairs, a counter along the back. */
function eateries({ g, M, ix0, ix1, iz0, iz1, fy0, eat, R }) {
    // Each run of eatery x along the front, its own place.
    let run0 = null;
    const runs = [];
    for (let x = ix0; x <= ix1 + 0.5; x += 0.5) {
        const e = x <= ix1 && eat(x);
        if (e && run0 === null) run0 = x;
        if (!e && run0 !== null) { runs.push([run0, x - 0.5]); run0 = null; }
    }
    for (const [x0, x1] of runs) {
        if (x1 - x0 < 2.5) continue;
        const top = TABLE_TOPS[Math.floor(R() * TABLE_TOPS.length)];
        const chair = R() < 0.5 ? [0.2, 0.14, 0.09] : [0.55, 0.12, 0.1];
        // The counter along the back, a shelf of bottles or cups behind it.
        g.box(x0 + 0.6, fy0, iz0 + 0.9, x1 - 0.6, fy0 + 1.05, iz0 + 1.55, [0.3, 0.2, 0.13]); g.add('counter');
        g.box(x0 + 0.6, fy0 + 1.3, iz0 + 0.05, x1 - 0.6, fy0 + 1.34, iz0 + 0.35, [0.5, 0.38, 0.26]);
        for (let x = x0 + 0.8; x < x1 - 0.8; x += 0.16) {
            if (R() < 0.3) continue;
            g.box(x, fy0 + 1.34, iz0 + 0.12, x + 0.08, fy0 + 1.34 + 0.18 + R() * 0.14, iz0 + 0.25, GOODS[Math.floor(R() * GOODS.length)]);
        }
        g.add('bottles');
        for (let x = x0 + 1.3; x < x1 - 0.9; x += 2.2) {
            for (let z = iz0 + 3.2; z < iz1 - 1.0; z += 2.1) {
                if (R() < 0.12) continue;
                // A table on its pedestal, a chair each side (and at its ends, some).
                g.box(x - 0.04, fy0, z - 0.04, x + 0.04, fy0 + 0.72, z + 0.04, [0.15, 0.15, 0.16]);
                g.box(x - 0.4, fy0 + 0.72, z - 0.4, x + 0.4, fy0 + 0.76, z + 0.4, top);
                g.add('table');
                const seats = R() < 0.4 ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]];
                for (const [sx, sz] of seats) {
                    const cx = x + sx * 0.62, cz = z + sz * 0.62;
                    g.box(cx - 0.21, fy0, cz - 0.21, cx + 0.21, fy0 + 0.45, cz + 0.21, chair);
                    const bx = cx + sx * 0.19, bz = cz + sz * 0.19;
                    g.box(bx - (sx ? 0.03 : 0.21), fy0 + 0.45, bz - (sz ? 0.03 : 0.21), bx + (sx ? 0.03 : 0.21), fy0 + 0.88, bz + (sz ? 0.03 : 0.21), chair);
                    g.add('chair');
                }
            }
        }
    }
}
