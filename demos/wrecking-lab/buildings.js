// buildings.js — what the lab builds, as World.addStructure members and ties.
//
// Each builder returns { members, ties, kinds, focus: [x, y, z], dist }: `kinds`
// names each member's part ('footing', 'column', 'slab', 'wall', 'core') for
// the colours.

function maker() {
    const members = [], ties = [], kinds = [];
    return {
        members, ties, kinds,
        add(kind, center, half, extra) {
            // (Reinforced concrete gives half a metre before it parts, as the city's does.)
            members.push({ center, half, give: 0.5, ...(extra || {}) });
            kinds.push(kind);
            return members.length - 1;
        },
        tie(a, b) { if (a >= 0 && b >= 0 && a !== b) ties.push([a, b]); },
    };
}

/**
 * A framed building: columns on a grid, a slab a bay, and a facade of wall
 * panels a bay wide round each storey, with every third panel left out as an
 * opening on the storeys above the ground.
 */
export function frame({ bays = [3, 3], bay = 6, storeys = 10, storey = 3.6, slab = 0.3, wall = 0.25 } = {}) {
    const m = maker();
    const [nx, nz] = bays;
    const W = nx * bay, D = nz * bay;
    const foot = m.add('footing', [0, -0.4, 0], [W / 2 + 1, 0.4, D / 2 + 1], { anchored: true });
    let below = null;      // the slabs of the storey below, by bay
    let colsBelow = null;
    for (let k = 0; k < storeys; k++) {
        const y0 = k * storey, y1 = y0 + storey - slab;      // clear height y0..y1, slab y1..y1+slab
        const side = Math.min(0.9, 0.45 + 0.03 * (storeys - k));
        const cols = [];
        for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
            const x = -W / 2 + ix * bay, z = -D / 2 + iz * bay;
            const cx = Math.min(Math.max(x, -W / 2 + side / 2), W / 2 - side / 2);
            const cz = Math.min(Math.max(z, -D / 2 + side / 2), D / 2 - side / 2);
            const c = m.add('column', [cx, (y0 + y1) / 2, cz], [side / 2, (y1 - y0) / 2, side / 2], { crush: 4e7 });
            cols.push(c);
            if (colsBelow) m.tie(colsBelow[ix * (nz + 1) + iz], c);
            if (below) {
                for (const [dx, dz] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
                    const bx = ix + dx, bz = iz + dz;
                    if (bx >= 0 && bx < nx && bz >= 0 && bz < nz) m.tie(below[bx * nz + bz], c);
                }
            } else {
                m.tie(foot, c);
            }
        }
        const slabs = [];
        for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
            const s = m.add('slab', [-W / 2 + (ix + 0.5) * bay, y1 + slab / 2, -D / 2 + (iz + 0.5) * bay], [bay / 2, slab / 2, bay / 2]);
            slabs.push(s);
            for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m.tie(cols[(ix + dx) * (nz + 1) + iz + dz], s);
            if (ix > 0) m.tie(slabs[(ix - 1) * nz + iz], s);
            if (iz > 0) m.tie(slabs[ix * nz + iz - 1], s);
        }
        const panel = (center, half, ix, iz) => {
            const p = m.add('wall', center, half, { sigma: 2e6 });
            m.tie(slabs[ix * nz + iz], p);
            m.tie(below ? below[ix * nz + iz] : foot, p);
            return p;
        };
        const open = (i) => k > 0 && i % 3 === 1;
        for (let ix = 0; ix < nx; ix++) {
            const x = -W / 2 + (ix + 0.5) * bay;
            for (const [z, iz, at] of [[-D / 2 + wall / 2, 0, 0], [D / 2 - wall / 2, nz - 1, 1]]) {
                if (open(ix + at + k)) continue;
                panel([x, (y0 + y1) / 2, z], [bay / 2 - side / 2, (y1 - y0) / 2, wall / 2], ix, iz);
            }
        }
        for (let iz = 0; iz < nz; iz++) {
            const z = -D / 2 + (iz + 0.5) * bay;
            for (const [x, ix, at] of [[-W / 2 + wall / 2, 0, 0], [W / 2 - wall / 2, nx - 1, 1]]) {
                if (open(iz + at + k + 1)) continue;
                panel([x, (y0 + y1) / 2, z], [wall / 2, (y1 - y0) / 2, bay / 2 - side / 2], ix, iz);
            }
        }
        below = slabs;
        colsBelow = cols;
    }
    const H = storeys * storey;
    return { members: m.members, ties: m.ties, kinds: m.kinds, focus: [0, H * 0.45, 0], dist: Math.max(H * 1.5, W * 2.4) };
}

/** A free-standing wall on a footing. */
export function wall({ width = 24, height = 9.6, thick = 0.3 } = {}) {
    const m = maker();
    const foot = m.add('footing', [0, -0.4, 0], [width / 2 + 1, 0.4, 1.2], { anchored: true });
    m.tie(foot, m.add('wall', [0, height / 2, 0], [width / 2, height / 2, thick / 2], { give: 0.06, sigma: 1.2e6 }));
    return { members: m.members, ties: m.ties, kinds: m.kinds, focus: [0, height * 0.45, 0], dist: width * 1.3 };
}

/**
 * Twin-Pier Arch Bridge: unreinforced cut-stone masonry piers, stepped arch haunches,
 * continuous elevated deck span, and twin pylon towers. Stands 100% solid under gravity
 * (safety factor on vertical pier compression), yet severing a main pier base snaps the
 * end bearing seat and triggers dramatic progressive multi-span collapse (whereas hitting
 * deck center punches only a localized bay).
 */
export function bridge() {
    const m = maker();
    const nBays = 8;
    const bayW = 5.5;
    const W = nBays * bayW; // 44 m (-22 .. +22)
    const deckY = 12.6;
    const deckHalfH = 0.45;
    const deckHalfZ = 3.2;

    // Anchored footings beneath end abutments (-22, +22) and twin main piers (-11, +11)
    const footL = m.add('footing', [-22, -0.4, 0], [2.2, 0.4, 4.0], { anchored: true });
    const footP1 = m.add('footing', [-11, -0.4, 0], [2.4, 0.4, 4.0], { anchored: true });
    const footP2 = m.add('footing', [11, -0.4, 0], [2.4, 0.4, 4.0], { anchored: true });
    const footR = m.add('footing', [22, -0.4, 0], [2.2, 0.4, 4.0], { anchored: true });

    // Stone end abutment bearing seats (snap first when adjacent pier is knocked out!)
    const abutL = m.add('core', [-21.5, deckY * 0.5, 0], [0.9, deckY * 0.5, deckHalfZ], { give: 0.012, crush: 2.0e7, sigma: 1.1e5 });
    const abutR = m.add('core', [21.5, deckY * 0.5, 0], [0.9, deckY * 0.5, deckHalfZ], { give: 0.012, crush: 2.0e7, sigma: 1.1e5 });
    m.tie(footL, abutL);
    m.tie(footR, abutR);

    // Twin main brittle cut-stone masonry piers at x = -11 and x = +11 (3 tiers + pier cap)
    const pierCaps = [];
    const pierUpperCols = [];
    const pierXs = [-11, 11];
    const pierFeet = [footP1, footP2];
    const tiers = 3;
    const tierH = (deckY - 0.9) / tiers; // 3.9 m each -> top at 11.7 m

    for (let p = 0; p < 2; p++) {
        const px = pierXs[p];
        let prevCol = -1;
        for (let t = 0; t < tiers; t++) {
            const cy = t * tierH + tierH * 0.5;
            const col = m.add('column', [px, cy, 0], [0.85, tierH * 0.5, 1.55], { give: 0.012, crush: 1.2e7, sigma: 1.4e5 });
            if (prevCol >= 0) m.tie(prevCol, col);
            else m.tie(pierFeet[p], col);
            prevCol = col;
        }
        pierUpperCols.push(prevCol);
        // Pier cap beam (y = 11.7..12.6)
        const cap = m.add('core', [px, deckY - 0.45, 0], [1.1, 0.45, deckHalfZ], { give: 0.012, crush: 1.5e7, sigma: 1.5e5 });
        m.tie(prevCol, cap);
        pierCaps.push(cap);
    }

    // Continuous 8-bay bridge deck (y = 12.6..13.5): reinforced central steel-girder span (bays 2..5)
    // absorbs direct center hits locally, while brittle stone approach bays (0..1, 6..7) & twin stone
    // piers snap progressively once a load-bearing pier is knocked out!
    const deck = [];
    for (let i = 0; i < nBays; i++) {
        const x = -W / 2 + (i + 0.5) * bayW;
        const centerSpan = i >= 2 && i <= 5;
        const mat = centerSpan
            ? { give: 0.50, crush: 3.5e7, sigma: 3.8e6 }
            : { give: 0.014, crush: 2.5e7, sigma: 1.8e5 };
        const s = m.add('slab', [x, deckY + deckHalfH, 0], [bayW / 2, deckHalfH, deckHalfZ], mat);
        deck.push(s);
        if (i > 0) m.tie(deck[i - 1], s);
    }
    // Tie deck to abutments and pier caps
    m.tie(abutL, deck[0]);
    m.tie(abutR, deck[nBays - 1]);
    m.tie(pierCaps[0], deck[1]);
    m.tie(pierCaps[0], deck[2]);
    m.tie(pierCaps[1], deck[5]);
    m.tie(pierCaps[1], deck[6]);

    // Stepped arch haunch ribs transferring span load down into the twin piers
    for (let p = 0; p < 2; p++) {
        const px = pierXs[p];
        const cap = pierCaps[p];
        const uCol = pierUpperCols[p];
        for (const side of [-1, 1]) {
            const bayIdx = p === 0 ? (side < 0 ? 1 : 2) : (side < 0 ? 5 : 6);
            const haunch = m.add('column', [px + side * 2.4, deckY - 1.8, 0], [1.5, 0.75, 1.55], { give: 0.012, crush: 1.5e7, sigma: 1.5e5 });
            m.tie(uCol, haunch);
            m.tie(cap, haunch);
            m.tie(haunch, deck[bayIdx]);
        }
    }

    // Side parapet walls along the bridge deck + twin upper stone pylons over the piers
    for (let i = 0; i < nBays; i++) {
        const x = -W / 2 + (i + 0.5) * bayW;
        const pMat = (i >= 2 && i <= 5)
            ? { give: 0.50, crush: 2.8e7, sigma: 3.2e6 }
            : { give: 0.015, crush: 1.8e7, sigma: 3.5e5 };
        for (const z of [-deckHalfZ + 0.2, deckHalfZ - 0.2]) {
            const pWall = m.add('wall', [x, deckY + 2 * deckHalfH + 0.7, z], [bayW / 2 - 0.15, 0.7, 0.18], pMat);
            m.tie(deck[i], pWall);
        }
    }
    for (let p = 0; p < 2; p++) {
        const px = pierXs[p];
        const dA = deck[p === 0 ? 1 : 5], dB = deck[p === 0 ? 2 : 6];
        const topCols = [];
        for (const z of [-2.4, 2.4]) {
            const py1 = m.add('column', [px, deckY + 2 * deckHalfH + 3.0, z], [0.6, 3.0, 0.6], { give: 0.012, crush: 1.4e7, sigma: 1.4e5 });
            m.tie(dA, py1);
            m.tie(dB, py1);
            m.tie(pierCaps[p], py1);
            topCols.push(py1);
        }
        const archTop = m.add('core', [px, deckY + 2 * deckHalfH + 6.45, 0], [0.65, 0.45, 3.0], { give: 0.012, crush: 1.4e7, sigma: 1.4e5 });
        m.tie(topCols[0], archTop);
        m.tie(topCols[1], archTop);
    }

    return { members: m.members, ties: m.ties, kinds: m.kinds, focus: [0, 9.5, 0], dist: 62 };
}

export const BUILDS = {
    tower: () => frame({ bays: [3, 3], storeys: 14 }),
    block: () => frame({ bays: [5, 2], storeys: 5 }),
    wall: () => wall(),
    bridge: () => bridge(),
};
