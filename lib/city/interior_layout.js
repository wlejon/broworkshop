// lib/city/interior_layout.js — a mass's record and its facade's layout as
// interior.js and the city's other readers of it need them, each the same
// as facade.bk draws it: the bays and windows of a style, the hash that
// lights a room, the floors, each face's frame and its openings (windows
// and the door). interior.js exports these too.

import { MASS_FLOATS, STYLE } from "./buildings.js";

export function massRecord(data, i) {
    const o = i * MASS_FLOATS, D = data;
    const seed = D[o + 10];
    return {
        i, cx: D[o], y0: D[o + 1], cz: D[o + 2], yaw: D[o + 3], hw: D[o + 4], h: D[o + 5], hd: D[o + 6],
        floorH: D[o + 7], groundH: D[o + 8], plinth: D[o + 9], seed, style: Math.round(D[o + 11]),
        roof: D[o + 12], roofH: D[o + 13], flags: Math.round(D[o + 14]), hue: D[o + 15],
        id: Math.floor(seed * 1048576),
    };
}

// facade.bk's layout_for: bay width, window across the bay and up the floor.
export function layoutFor(style, ground, shop) {
    if (ground && shop) return { bay: 4.2, wx0: 0.06, wx1: 0.94, wy0: 0.05, wy1: 0.72 };
    switch (style) {
        case STYLE.glass: return { bay: 1.55, wx0: 0.03, wx1: 0.97, wy0: 0.22, wy1: 0.98 };
        case STYLE.office: return { bay: 3.0, wx0: 0.14, wx1: 0.86, wy0: 0.30, wy1: 0.86 };
        case STYLE.brick: return { bay: 3.2, wx0: 0.26, wx1: 0.74, wy0: 0.28, wy1: 0.80 };
        case STYLE.stone: return { bay: 3.6, wx0: 0.28, wx1: 0.72, wy0: 0.22, wy1: 0.84 };
        case STYLE.stucco: return { bay: 3.4, wx0: 0.22, wx1: 0.78, wy0: 0.26, wy1: 0.82 };
        case STYLE.rowhouse: return { bay: 2.4, wx0: 0.24, wx1: 0.76, wy0: 0.28, wy1: 0.82 };
        case STYLE.siding: return { bay: 2.9, wx0: 0.28, wx1: 0.72, wy0: 0.30, wy1: 0.78 };
        case STYLE.plaster: return { bay: 3.0, wx0: 0.27, wx1: 0.73, wy0: 0.30, wy1: 0.80 };
        default: return { bay: 6.0, wx0: 0.05, wx1: 0.95, wy0: 0.70, wy1: 0.92 };
    }
}

// facade.bk's hash3 (scene::hash2 over the floats' bits), for which rooms are lit.
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const bits = (x) => { f32[0] = x; return u32[0]; };
function hash2(x, y) {
    let h = (Math.imul(x, 1973) + Math.imul(y, 9277)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return ((h ^ (h >>> 15)) & 1023) / 1024;
}
export function hash3(a, b, c) {
    const ia = Math.imul(bits(a), 0x9e3779b1) >>> 0;
    return hash2((ia ^ Math.imul(bits(c), 0x85ebca77)) >>> 0, bits(b));
}

/** Whether the facade shows bay `bay` of floor `fl` lit at night (facade.bk's lit). */
export function bayLit(M, bay, fl, ground) {
    const id = M.id;
    const bshare = 0.25 + 1.5 * hash3(id, 7, 1) * hash3(id, 11, 2);
    let p = 0.3 * bshare;
    if (M.style === STYLE.glass || M.style === STYLE.office) p = (hash3(fl, 3, id) < 0.3 ? 0.7 : 0.06) * bshare;
    if (ground && (M.flags & 2)) p = 0.85;
    // (Multiplied in f32, as facade.bk does: the hash takes the bits, and a
    // double's product rounded after differs from f32's in the last bit for
    // some bays, lighting different windows than the facade's.)
    const F32 = Math.fround;
    return hash3(F32(F32(bay) * F32(1.7)), F32(F32(fl) * F32(2.3)), F32(id + 5)) < p;
}

/** The mass's floors: { fl, y0, y1, ground } in local heights, the ground floor first. */
export function floorsOf(M) {
    const out = [{ fl: 0, y0: 0, y1: Math.min(M.groundH, M.h), ground: true }];
    for (let fl = 1, y = M.groundH; y + 2.2 <= M.h + 0.01; fl++, y += M.floorH) {
        out.push({ fl, y0: y, y1: Math.min(M.h, y + M.floorH), ground: false });
    }
    return out;
}

// A face's frame: face 0 front (+z), 1 back (-z), 2 right (+x), 3 left (-x);
// u across it as facade.bk measures it, W its width.
export function faceFrame(M, face) {
    const { hw, hd } = M;
    if (face === 0) return { W: 2 * hw, at: (u, d) => [u - hw, hd - d], n: [0, -1] };
    if (face === 1) return { W: 2 * hw, at: (u, d) => [hw - u, -hd + d], n: [0, 1] };
    if (face === 2) return { W: 2 * hd, at: (u, d) => [hw - d, hd - u], n: [-1, 0] };
    return { W: 2 * hd, at: (u, d) => [-hw + d, u - hd], n: [1, 0] };
}

/** Face `face`'s openings on floor F (the facade's windows, and the door): [{ u0, u1, y0, y1, door }]. */
export function openingsOf(M, face, F) {
    const { W } = faceFrame(M, face);
    const shop = (M.flags & 2) !== 0;
    const L = layoutFor(M.style, F.ground, shop);
    const nb = Math.max(1, Math.floor(W / L.bay + 0.501)), bw = W / nb;   // (building.bk's margin)
    // (A garage's front is its closed up-and-over door, facade.bk's: no openings.)
    if (face === 0 && (M.flags & 32)) return { list: [], nb, bw };
    const fh = F.ground ? M.groundH : M.floorH;
    const out = [];
    const doorBay = Math.floor(nb * 0.5);
    const hasDoor = face === 0 && F.ground && !shop && (M.flags & 1) !== 0 && M.style !== STYLE.industrial;
    for (let b = 0; b < nb; b++) {
        if (hasDoor && b === doorBay) {
            out.push({ u0: (b + 0.3) * bw, u1: (b + 0.7) * bw, y0: 0, y1: 0.62 * fh, door: true, bay: b });
            continue;
        }
        let u0 = (b + L.wx0) * bw, u1 = (b + L.wx1) * bw;
        if (M.style !== STYLE.glass) { u0 = Math.max(u0, 0.6); u1 = Math.min(u1, W - 0.6); }
        let y0 = F.y0 + L.wy0 * fh, y1 = F.y0 + L.wy1 * fh;
        if (M.style !== STYLE.glass) y1 = Math.min(y1, M.h - 0.9);
        y1 = Math.min(y1, F.y1);   // (a top floor cut short by the roof: glass to the roof's edge)
        if (M.style === STYLE.industrial && F.ground && face === 0 && Math.abs((u0 + u1) / 2 - W / 2) < 2.6 + (u1 - u0) / 2 && y0 < 4.5) continue;
        if (u1 - u0 < 0.25 || y1 - y0 < 0.3) continue;
        out.push({ u0, u1, y0, y1, door: false, bay: b });
    }
    return { list: out, nb, bw };
}
