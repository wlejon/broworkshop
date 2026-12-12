// The front gardens (shaders/yards.bk): each house's drive, paved from the
// sidewalk to its garage (or up beside it), and the path to its door and the
// step at its foot (over some doors a little gabled hood, by some a pair of
// potted box balls; a realtor's sign on a few lawns); and along
// the street front of the lot, and back along one side, a clipped hedge, a
// painted picket fence or a low wall with its coping, each lot its own (some
// open to the street), with gaps for the drive and the path; and the back
// garden closed by a boarded fence or a tall hedge across its end and down the
// side it shares with the next lot; a mailbox on its post at most drives' mouths,
// and the wheelie bins by their house ends (a basketball hoop past them on some
// of the longer drives); behind most houses a paved patio (on some a table and
// chairs under a parasol), a garden shed in a back corner of the deeper
// gardens, and a trampoline or a swing set on the lawn of some of them. Laid
// in panels a couple of metres long, every panel one instance
// placed from its record: the hedges lumpy and leafy, the fences' pickets and
// the walls' brick, stone or render drawn by the shader, lit at night by the
// street lamps as the ground under them is. A strike takes what is in its
// crater and flattens what the blast reaches, away from it (as the street
// furniture falls, scenery/street_props.js).
import { nearestRoad } from "./street_props.js";
import { layoutFor } from "/lib/city/interior.js";

const fs = require('fs');
const REC = 16;           // floats a record (yards.bk recs: four vec4)
const NEVER = 1e9;
// Each kind: its panel's length (m), how far it is drawn (m), how long it takes to go over (s).
const KINDS = {
    hedge:  { panel: 2.0, fade: 260, fall: 1.4, mat: 0 },
    picket: { panel: 2.4, fade: 150, fall: 0.8, mat: 1 },
    wall:   { panel: 2.5, fade: 200, fall: 0.6, mat: 2, stiff: 0.6 },
    board:  { panel: 2.4, fade: 240, fall: 1.0, mat: 6 },
    drive:  { fade: 240, fall: 0.5, pave: true, stiff: 0 },
    path:   { fade: 160, fall: 0.5, pave: true, stiff: 0 },
    mailbox: { fade: 110, fall: 0.5 },
    bin:    { fade: 110, fall: 0.6 },
    patio:  { fade: 160, fall: 0.5, pave: true, stiff: 0 },
    shed:   { fade: 200, fall: 1.0, stiff: 0.4 },
    parasol: { fade: 130, fall: 0.7 },
    trampoline: { fade: 180, fall: 0.7, stiff: 0.3 },
    swing:  { fade: 180, fall: 0.8, stiff: 0.5 },
    hoop:   { fade: 200, fall: 0.9, stiff: 0.8 },
    hood:   { fade: 160, fall: 0.6, stiff: 0.5, hung: true },
    sale:   { fade: 120, fall: 0.6 },
    pot:    { fade: 110, fall: 0.5 },
};
const GARDEN = 6.0;       // how far into the lot the side runs, doubled (m)
const WALK = 3.4;         // the back of the sidewalk from the kerb (m)

function hash(a, b) {
    let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca77);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * The panels by kind: [{ x, z, yaw, len, h, d, seed }], from the house lots alone: each house's
 * drive (to its garage, or up beside it) and the path to its door, paved; and, for most, the
 * garden's edge with gaps for the two.
 */
export function placeYards(city) {
    const out = { hedge: [], picket: [], wall: [], board: [], drive: [], path: [], mailbox: [], bin: [], patio: [], shed: [], parasol: [], trampoline: [], swing: [], hoop: [], hood: [], sale: [], pot: [] };
    // Each house lot's masses (lib/city/buildings.js: the house first; its garage the
    // low one with the near-flat roof).
    const MD = city.masses.data, MF = 16, byLot = new Map();
    for (const b of city.masses.buildings) if (b.zone === 'house') byLot.set(b.lot, b);
    city.lots.forEach((L, li) => {
        if (L.zone !== 'house') return;
        const B = byLot.get(li);
        if (!B) return;
        const c = Math.cos(L.yaw), s = Math.sin(L.yaw), hw = L.w / 2, hd = L.d / 2;
        // (Lot frame: +z toward the street, x along its front.)
        const toWorld = (lx, lz) => [L.x + c * lx + s * lz, L.z - s * lx + c * lz];
        const toLot = (X, Z) => [c * (X - L.x) - s * (Z - L.z), s * (X - L.x) + c * (Z - L.z)];
        const mass = (i) => {
            const o = (B.first + i) * MF, [lx, lz] = toLot(MD[o], MD[o + 2]);
            return { lx, lz, hw: MD[o + 4], h: MD[o + 5], hd: MD[o + 6], roofH: MD[o + 13], yaw: MD[o + 3], style: Math.round(MD[o + 11]) };
        };
        const house = mass(0);
        let garage = null, porch = null;
        for (let i = 1; i < B.count; i++) {
            const m = mass(i);
            if (Math.abs(m.roofH - 0.3) < 0.01 && Math.abs(m.h - 2.7) < 0.01) garage = m;
            if (Math.abs(m.roofH - 0.7) < 0.01 && Math.abs(m.h - 2.6) < 0.01) porch = m;
        }
        // The front door (facade.bk's: the ground floor's middle bay, floor(nb / 2)), across the lot.
        const doorX = (m) => {
            const nb = Math.max(1, Math.floor(2 * m.hw / layoutFor(m.style, true, false).bay + 0.501)), bw = 2 * m.hw / nb;
            return m.lx + ((Math.floor(nb * 0.5) + 0.5) * bw - m.hw) * Math.cos(m.yaw - L.yaw);
        };
        // (The lot is set back from the street: its front garden lies before it, out to the
        // back of the sidewalk, WALK from the kerb.)
        const [fx, fz] = toWorld(0, hd);
        const zw = hd + Math.min(Math.max(nearestRoad(city.ground, fx, fz).kerb - WALK, 0), 9);
        const houseFront = house.lz + house.hd;
        const seed = hash(li, 2);
        const slabs = (list, x, w, z0, z1, P) => {
            const len = z1 - z0;
            if (len < 1) return;
            const n = Math.max(1, Math.round(len / P));
            for (let i = 0; i < n; i++) {
                const [X, Z] = toWorld(x, z0 + (i + 0.5) * len / n);
                list.push({ x: X, z: Z, yaw: L.yaw + Math.PI / 2, len: len / n, h: 0.06, d: w, seed });
            }
        };
        // The drive: to the garage's door, else beside the house, on the side with room.
        // (Without a garage: past the house's side where there is room, a pad before it where not.)
        let driveX, driveEnd;
        if (garage) { driveX = garage.lx; driveEnd = garage.lz + garage.hd; }
        else {
            const room = (sd) => hw - (sd * house.lx + house.hw);
            const sd = room(1) >= room(-1) ? 1 : -1;
            const beside = room(sd) >= 3.6;
            driveX = beside ? sd * Math.min(Math.abs(house.lx + sd * (house.hw + 1.7)), hw - 1.7) : house.lx + sd * (house.hw - 1.6);
            driveEnd = houseFront - (beside ? 5 : 0);
        }
        const driveW = garage ? 3.0 : 2.8;
        slabs(out.drive, driveX, driveW, driveEnd, zw, 3.0);
        // The path to the front door (the porch's, where it has one), clear of the drive.
        const door = doorX(porch ?? house), doorZ = porch ? porch.lz + porch.hd : houseFront;
        const pathX = Math.abs(door - driveX) < 2.6 ? driveX - Math.sign(driveX - door || 1) * 2.6 : door;
        slabs(out.path, pathX, 1.2, doorZ, zw, 1.8);
        // The step up to the door, a cast slab across its foot.
        {
            const [x, z] = toWorld(door, doorZ + 0.22);
            out.path.push({ x, z, yaw: L.yaw + Math.PI / 2, len: 0.44, h: 0.17, d: 1.5, seed });
        }
        // A few for sale: the realtor's sign on the lawn by the sidewalk, away from the drive.
        if (hash(li, 51) < 0.03 && zw - houseFront > 4) {
            const sx = (driveX > house.lx ? -1 : 1) * Math.min(hw * 0.55, hw - 1.2);
            const [x, z] = toWorld(sx, zw - 1.4);
            out.sale.push({ x, z, yaw: L.yaw, len: 1.0, h: 1.6, d: 0.1, seed: hash(li, 52) });
        }
        // A pair of potted box balls either side of the step at some doors.
        if (hash(li, 53) < 0.2) {
            for (const sd of [-1, 1]) {
                const [x, z] = toWorld(door + sd * 1.0, doorZ + 0.35);
                out.pot.push({ x, z, yaw: L.yaw, len: 0.5, h: 0.95, d: 0.5, seed: hash(li, 54) });
            }
        }
        // Over the door of some of those without a porch, a little gabled hood on brackets.
        if (!porch && Math.abs(house.yaw - L.yaw) < 0.01 && hash(li, 49) < 0.35) {
            const [x, z] = toWorld(door, houseFront);
            out.hood.push({ x, z, yaw: L.yaw, len: 1.7, h: 2.75, d: 0.9, seed: hash(li, 50) });
        }
        // A mailbox on its post at the drive's mouth, on the path's side, out of the sidewalk;
        // the wheelie bins (one or two, each its own colour) by the drive's house end.
        const mbSide = pathX > driveX ? 1 : -1;
        const mailbox = hash(li, 11) < 0.6;
        if (mailbox) {
            const [x, z] = toWorld(driveX + mbSide * (driveW / 2 + 0.45), zw - 0.45);
            if (nearestRoad(city.ground, x, z).kerb >= WALK + 0.15) out.mailbox.push({ x, z, yaw: L.yaw + Math.PI / 2, len: 0.5, h: 1.15, d: 0.25, seed: hash(li, 12) });
        }
        if (hash(li, 13) < 0.65) {
            const bx = driveX + Math.sign(driveX - house.lx || 1) * (driveW / 2 + 0.45);
            const nBins = hash(li, 14) < 0.6 ? 2 : 1;
            for (let i = 0; i < nBins; i++) {
                const [x, z] = toWorld(bx, driveEnd + 0.6 + i * 0.85);
                out.bin.push({ x, z, yaw: L.yaw, len: 0.58, h: 1.07, d: 0.74, seed: hash(li, 15 + i) });
            }
        }
        // On some of the longer drives, a basketball hoop at its side past the bins, facing the street.
        if (zw - driveEnd > 7 && hash(li, 47) < 0.1) {
            const [x, z] = toWorld(driveX + Math.sign(driveX - house.lx || 1) * (driveW / 2 + 0.3), driveEnd + 2.7);
            out.hoop.push({ x, z, yaw: L.yaw, len: 1.2, h: 3.7, d: 1.4, seed: hash(li, 48) });
        }
        // Behind the house: a paved patio at its back door, and a shed in a back corner where
        // the garden is deep enough, its door to the house.
        const houseBack = house.lz - house.hd, garden = houseBack + hd;
        if (garden > 4.5 && hash(li, 31) < 0.65) {
            const w = Math.min(2 * house.hw * 0.7, 6);
            slabs(out.patio, house.lx, w, houseBack - 3.0, houseBack, 3.0);
            // On some, a table and chairs under a parasol, to one end of it.
            if (w > 4 && hash(li, 39) < 0.45) {
                const [x, z] = toWorld(house.lx + (hash(li, 40) < 0.5 ? -1 : 1) * (w / 2 - 1.3), houseBack - 1.5);
                out.parasol.push({ x, z, yaw: L.yaw + hash(li, 41) * 1.5, len: 2.4, h: 2.3, d: 2.4, seed: hash(li, 42) });
            }
        }
        if (garden > 9 && hash(li, 33) < 0.45) {
            const sd = hash(li, 34) < 0.5 ? -1 : 1, len = 2.2 + 0.8 * hash(li, 35), d = 1.6 + 0.6 * hash(li, 36);
            const [x, z] = toWorld(sd * (hw - 0.6 - len / 2), -hd + 0.6 + d / 2);
            out.shed.push({ x, z, yaw: L.yaw, len, h: 2.1 + 0.3 * hash(li, 37), d, seed: hash(li, 38) });
        }
        // In some of the deepest, a trampoline on the lawn, to the side away from the shed's corner.
        if (garden > 13 && hw > 4.5 && hash(li, 43) < 0.14) {
            const sd = hash(li, 34) < 0.5 ? 1 : -1;
            const [x, z] = toWorld(sd * Math.min(hw - 2.6, 3), (-hd + houseBack - 3.0) / 2);
            out.trampoline.push({ x, z, yaw: 0, len: 3.6, h: 0.9, d: 3.6, seed: hash(li, 44) });
        } else if (garden > 12 && hw > 4.2 && hash(li, 45) < 0.12) {
            // Or a swing set there, its beam across the lot.
            const sd = hash(li, 34) < 0.5 ? 1 : -1;
            const [x, z] = toWorld(sd * Math.min(hw - 2.3, 2.6), (-hd + houseBack - 3.0) / 2);
            out.swing.push({ x, z, yaw: L.yaw, len: 3.4, h: 2.2, d: 1.8, seed: hash(li, 46) });
        }

        // Panels of `kind` from (x0, z0) to (x1, z1) in the lot, none where a street's sidewalk is.
        const lay = (kind, x0, z0, x1, z1, yaw, h, d) => {
            const len = Math.hypot(x1 - x0, z1 - z0);
            if (len < 0.5) return;
            const n = Math.max(1, Math.round(len / KINDS[kind].panel));
            for (let i = 0; i < n; i++) {
                const t = (i + 0.5) / n;
                const [x, z] = toWorld(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
                if (nearestRoad(city.ground, x, z).kerb < WALK + 0.15) continue;
                out[kind].push({ x, z, yaw, len: len / n, h, d, seed });
            }
        };
        // The back garden: a close-boarded fence (or a tall hedge) across its end, and down the
        // side it shares with the next lot along, at the middle of the gap between them, to
        // the house's front.
        {
            const tall = hash(li, 6) < 0.22;
            const kind = tall ? 'hedge' : 'board';
            const h = tall ? 1.9 + 0.6 * hash(li, 7) : 1.75 + 0.1 * hash(li, 7);
            const d = tall ? 0.9 : 0.12;
            const xr = hw + 2.0, zr = -hd - 0.6;
            lay(kind, -hw - 2.0, zr, xr, zr, L.yaw, h, d);
            lay(kind, xr, zr + 0.6, xr, Math.min(houseFront - 1.0, hd - GARDEN * 0.5), L.yaw + Math.PI / 2, h, d);
        }

        // Low shrubs along most houses' fronts, clear of the door's path, the porch and a drive
        // pad before the house.
        if (hash(li, 21) < 0.6) {
            const sh = 0.55 + 0.4 * hash(li, 22), sd = 0.75, zs = houseFront + sd / 2 + 0.1;
            const cut = [[door - 1.0, door + 1.0], [driveX - driveW / 2 - 0.3, driveX + driveW / 2 + 0.3]];
            if (porch) cut.push([porch.lx - porch.hw - 0.2, porch.lx + porch.hw + 0.2]);
            let from = house.lx - house.hw + 0.2;
            for (const [a, b] of cut.sort((p, q) => p[0] - q[0])) {
                if (a > from) lay('hedge', from, zs, Math.min(a, house.lx + house.hw - 0.2), zs, L.yaw, sh, sd);
                from = Math.max(from, b);
            }
            if (house.lx + house.hw - 0.2 > from) lay('hedge', from, zs, house.lx + house.hw - 0.2, zs, L.yaw, sh, sd);
        }

        const k = hash(li, 1);
        const kind = k < 0.42 ? 'hedge' : k < 0.62 ? 'picket' : k < 0.75 ? 'wall' : null;
        if (!kind) return;
        const h = kind === 'hedge' ? 0.9 + 0.8 * hash(li, 3) : kind === 'picket' ? 0.95 + 0.2 * hash(li, 3) : 0.55 + 0.35 * hash(li, 3);
        const d = kind === 'hedge' ? 0.6 + 0.35 * hash(li, 4) : kind === 'picket' ? 0.07 : 0.3;
        const inset = d / 2 + 0.25;
        // (The drive's gap wide enough on the mailbox's side to take it.)
        const mbGap = mailbox ? 0.9 : 0.3;
        const gaps = [[driveX - driveW / 2 - (mbSide < 0 ? mbGap : 0.3), driveX + driveW / 2 + (mbSide > 0 ? mbGap : 0.3)], [pathX - 0.8, pathX + 0.8]];
        const runs = [];
        let from = -hw + inset;
        for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) {
            if (a > from) runs.push([from, a]);
            from = Math.max(from, b);
        }
        if (hw - inset > from) runs.push([from, hw - inset]);
        const zf = zw - inset;
        for (const [a, b] of runs) lay(kind, a, zf, b, zf, L.yaw, h, d);
        // Back along the side away from the drive, into the lot.
        const xs = (driveX > 0 ? -1 : 1) * (hw - inset);
        lay(kind, xs, hd - GARDEN * 0.5, xs, zf - inset, L.yaw + Math.PI / 2, h, d);
    });
    return out;
}

/** The panels' three shapes, each in its unit box: x along it -0.5..0.5, y up 0..1 (its foot sunk to -0.25), z across -0.5..0.5; uv.x its material. */
function shapes() {
    const make = () => ({ P: [], N: [], U: [], I: [] });
    const quad = (g, ps, n, mat) => {
        // (Wound counter-clockwise seen from outside, whatever order the corners came in.)
        const e1 = ps[1].map((v, j) => v - ps[0][j]), e2 = ps[2].map((v, j) => v - ps[0][j]);
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const q = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0 ? [ps[0], ps[3], ps[2], ps[1]] : ps;
        const o = g.P.length / 3;
        for (const p of q) { g.P.push(...p); g.N.push(...n); g.U.push(mat, 0); }
        g.I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const box = (g, x0, x1, y0, y1, z0, z1, mat) => {
        quad(g, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], mat);
        quad(g, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], mat);
        quad(g, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], mat);
        quad(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], mat);
        quad(g, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], mat);
    };
    const mesh = (g) => new bro.mesh.Mesh({ positions: new Float32Array(g.P), normals: new Float32Array(g.N), uvs: new Float32Array(g.U), indices: new Uint32Array(g.I) });

    // A hedge: its section rounded over the top, in strips along it (for the shader's lumps).
    const hedge = make();
    const sec = [[-0.5, -0.25], [-0.5, 0.35], [-0.5, 0.7], [-0.46, 0.86], [-0.33, 0.96], [-0.12, 1.0], [0.12, 1.0], [0.33, 0.96], [0.46, 0.86], [0.5, 0.7], [0.5, 0.35], [0.5, -0.25]];
    const sn = sec.map((p, i) => {
        const a = sec[Math.max(0, i - 1)], b = sec[Math.min(sec.length - 1, i + 1)];
        const tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty);
        // (Outward: the section runs clockwise in (z, y), from -z over the top to +z.)
        return [-ty / l, tz / l];
    });
    const SX = 8;
    for (let i = 0; i < SX; i++) {
        const xa = -0.5 + i / SX, xb = xa + 1 / SX;
        for (let j = 0; j + 1 < sec.length; j++) {
            const o = hedge.P.length / 3;
            for (const [x, k] of [[xa, j], [xb, j], [xb, j + 1], [xa, j + 1]]) {
                hedge.P.push(x, sec[k][1], sec[k][0]); hedge.N.push(0, sn[k][1], sn[k][0]); hedge.U.push(0, 0);
            }
            hedge.I.push(o, o + 2, o + 1, o, o + 3, o + 2);
        }
    }
    // Its ends: the section closed.
    for (const x of [-0.5, 0.5]) {
        const o = hedge.P.length / 3;
        for (const [z, y] of sec) { hedge.P.push(x, y, z); hedge.N.push(Math.sign(x), 0, 0); hedge.U.push(0, 0); }
        for (let j = 1; j + 1 < sec.length; j++) {
            if (x > 0) hedge.I.push(o, o + j, o + j + 1); else hedge.I.push(o, o + j + 1, o + j);
        }
    }

    // A picket fence: sixteen pickets on two rails behind them, each picket pointed.
    const picket = make();
    const NP = 16;
    for (let i = 0; i < NP; i++) {
        const x0 = -0.5 + (i + 0.2) / NP, x1 = -0.5 + (i + 0.8) / NP, xm = (x0 + x1) / 2;
        box(picket, x0, x1, -0.25, 0.9, -0.5, 0.0, 1);
        // (The point: two sloped faces over the front and back, and its sides.)
        quad(picket, [[x0, 0.9, -0.5], [xm, 1.0, -0.5], [xm, 1.0, 0.0], [x0, 0.9, 0.0]], [-0.707, 0.707, 0], 1);
        quad(picket, [[x1, 0.9, -0.5], [xm, 1.0, -0.5], [xm, 1.0, 0.0], [x1, 0.9, 0.0]], [0.707, 0.707, 0], 1);
        const o = picket.P.length / 3;
        picket.P.push(x0, 0.9, 0.0, x1, 0.9, 0.0, xm, 1.0, 0.0, x0, 0.9, -0.5, xm, 1.0, -0.5, x1, 0.9, -0.5);
        picket.N.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
        picket.U.push(1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0);
        picket.I.push(o, o + 1, o + 2, o + 3, o + 4, o + 5);
    }
    for (const y of [0.18, 0.68]) box(picket, -0.5, 0.5, y, y + 0.09, 0.0, 0.5, 1);

    // A low wall: its body, and a coping proud of it on top.
    const wall = make();
    box(wall, -0.5, 0.5, -0.25, 0.88, -0.5, 0.5, 2);
    box(wall, -0.5, 0.5, 0.88, 1.0, -0.62, 0.62, 3);
    // Paving, a slab its record's height proud of the ground and four times that below it
    // (its length along x, its width across z).
    const slab = (mat) => { const g = make(); box(g, -0.5, 0.5, -4, 1, -0.5, 0.5, mat); return mesh(g); };
    // A close-boarded fence panel: its boards (drawn) on the street's side, a post at its end,
    // two rails behind.
    const board = make();
    box(board, -0.5, 0.5, -0.25, 0.97, -0.1, 0.5, 6);
    box(board, 0.46, 0.5, -0.25, 1.0, -0.5, 0.5, 7);
    for (const y of [0.15, 0.78]) box(board, -0.5, 0.5, y, y + 0.06, -0.5, -0.1, 7);
    // A mailbox: a timber post, the box on it (its length out to the street).
    const mailbox = make();
    box(mailbox, -0.12, 0.12, -0.25, 0.80, -0.25, 0.25, 9);
    box(mailbox, -0.5, 0.5, 0.80, 1.0, -0.5, 0.5, 12);
    // A wheelie bin: its body, the lid over it (proud at the front), its two wheels at the back.
    const bin = make();
    box(bin, -0.5, 0.5, 0.0, 0.91, -0.47, 0.5, 13);
    box(bin, -0.52, 0.52, 0.91, 0.97, -0.5, 0.56, 13);
    for (const x of [-0.5, 0.36]) box(bin, x, x + 0.14, -0.02, 0.18, -0.56, -0.3, 13);
    // A garden shed: boarded walls, its door on the front (+z) in the fence's darker stain, a
    // felted roof over them, proud all round.
    const shed = make();
    box(shed, -0.5, 0.5, -0.05, 0.88, -0.5, 0.5, 6);
    box(shed, -0.17, 0.17, 0.0, 0.84, 0.5, 0.52, 7);
    box(shed, -0.55, 0.55, 0.88, 0.93, -0.56, 0.58, 14);
    // A patio set, its record 2.4 m across and 2.3 m up: a round table on the parasol's pole,
    // a chair either side, the canvas an eight-sided cone over them (its underside too).
    const set = make(), M = 1 / 2.4, Y = 1 / 2.3;
    box(set, -0.01, 0.01, 0, 0.95, -0.01, 0.01, 16);
    const tri = (g, a, b, c, mat) => {
        const e1 = b.map((v, j) => v - a[j]), e2 = c.map((v, j) => v - a[j]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const l = Math.hypot(...n), o = g.P.length / 3;
        for (const p of [a, b, c]) { g.P.push(...p); g.N.push(n[0] / l, n[1] / l, n[2] / l); g.U.push(mat, 0); }
        g.I.push(o, o + 1, o + 2);
    };
    const S = 8, ring = (r, y) => Array.from({ length: S + 1 }, (_, i) => [r * Math.cos(i * 2 * Math.PI / S), y, r * Math.sin(i * 2 * Math.PI / S)]);
    const rim = ring(0.5, 0.86), top = [0, 1, 0], under = ring(0.5, 0.858), hub = [0, 0.95, 0];
    for (let i = 0; i < S; i++) { tri(set, top, rim[i + 1], rim[i], 15); tri(set, hub, under[i], under[i + 1], 15); }
    const tr = 0.45 * M, ty = 0.72 * Y;
    for (let i = 0; i < S; i++) {
        const a = ring(tr, ty)[i], b = ring(tr, ty)[i + 1];
        tri(set, [0, ty, 0], b, a, 16);
        box(set, Math.min(a[0], b[0]), Math.max(a[0], b[0]) + 0.004, ty - 0.03 * Y, ty, Math.min(a[2], b[2]), Math.max(a[2], b[2]) + 0.004, 16);
    }
    box(set, -0.1 * M, 0.1 * M, 0, 0.04 * Y, -0.1 * M, 0.1 * M, 16);
    for (const sx of [-1, 1]) {
        const cx = sx * 0.72 * M, hw = 0.22 * M, lg = 0.015 * M;
        box(set, cx - hw, cx + hw, 0.43 * Y, 0.46 * Y, -hw, hw, 16);
        for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) box(set, cx + lx * (hw - lg) - lg, cx + lx * (hw - lg) + lg, 0, 0.43 * Y, lz * (hw - lg) - lg, lz * (hw - lg) + lg, 16);
        const bx = cx + sx * hw;
        box(set, bx - 0.02 * M, bx + 0.02 * M, 0.46 * Y, 0.9 * Y, -hw, hw, 16);
    }
    // A trampoline, its record 3.6 m across and 0.9 m up: the black mat, the pad round it over
    // the springs (sloping off a little), and six legs under the rim.
    const tramp = make(), TS = 20;
    const circle = (r, y) => Array.from({ length: TS + 1 }, (_, i) => [r * Math.cos(i * 2 * Math.PI / TS), y, r * Math.sin(i * 2 * Math.PI / TS)]);
    const t0 = circle(0.4, 1.0), t1 = circle(0.4, 1.005), t2 = circle(0.5, 0.97);
    for (let i = 0; i < TS; i++) {
        tri(tramp, [0, 1.0, 0], t0[i + 1], t0[i], 17);
        quad(tramp, [t1[i], t1[i + 1], t2[i + 1], t2[i]], [0, 1, 0], 18);
    }
    for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, x = 0.48 * Math.cos(a), z = 0.48 * Math.sin(a);
        box(tramp, x - 0.006, x + 0.006, 0, 0.97, z - 0.006, z + 0.006, 19);
    }
    // A swing set, its record 3.4 m along the beam, 2.2 m up and 1.8 m deep: the beam on an
    // A-frame of tube at either end, and two seats on their chains (laid out in metres, then
    // scaled to the record).
    const swing = make(), SW = [3.4, 2.2, 1.8];
    const tubeIn = (g, SC) => (a, b, r, mat) => {
        // A square tube from a to b, r its half-width, in metres in a shape scaled by SC.
        const d = b.map((v, j) => v - a[j]), l = Math.hypot(...d), t = d.map((v) => v / l);
        const up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        let u = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
        const ul = Math.hypot(...u); u = u.map((v) => v / ul);
        const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        const S = (p) => p.map((v, j) => v / SC[j]), off = (p, su, sw) => p.map((v, j) => v + (u[j] * su + w[j] * sw) * r);
        for (const [n, su0, sw0, su1, sw1] of [[u, 1, -1, 1, 1], [w, 1, 1, -1, 1], [u.map((v) => -v), -1, 1, -1, -1], [w.map((v) => -v), -1, -1, 1, -1]]) {
            quad(g, [S(off(a, su0, sw0)), S(off(b, su0, sw0)), S(off(b, su1, sw1)), S(off(a, su1, sw1))], n, mat);
        }
    };
    const tube = tubeIn(swing, SW), BY = 2.15;
    tube([-1.7, BY, 0], [1.7, BY, 0], 0.03, 19);
    for (const x of [-1.6, 1.6]) for (const z of [-0.85, 0.85]) tube([x, BY, 0], [x * 1.04, 0, z], 0.022, 19);
    for (const x of [-0.7, 0.7]) {
        for (const z of [-0.2, 0.2]) tube([x, BY - 0.02, z * 0.3], [x, 0.45, z], 0.006, 19);
        box(swing, (x - 0.24) / SW[0], (x + 0.24) / SW[0], 0.42 / SW[1], 0.45 / SW[1], -0.23 / SW[2], 0.23 / SW[2], 17);
    }
    // A basketball hoop on its pole at a drive's side, its record 1.2 m wide, 3.7 m up and
    // 1.4 m deep: the pole (z 0), its arm out to the backboard over the drive (+z), the board
    // white with its square, the orange rim at 3.05 m and the net under it.
    const hoop = make(), HP = [1.2, 3.7, 1.4], ht = tubeIn(hoop, HP);
    const hb = (x0, x1, y0, y1, z0, z1, mat) => box(hoop, x0 / HP[0], x1 / HP[0], y0 / HP[1], y1 / HP[1], z0 / HP[2], z1 / HP[2], mat);
    ht([0, 0, -0.5], [0, 3.2, -0.5], 0.05, 19);
    ht([0, 3.1, -0.5], [0, 3.3, 0.18], 0.03, 19);
    ht([0, 2.85, -0.5], [0, 3.1, 0.18], 0.025, 19);
    hb(-0.55, 0.55, 2.9, 3.65, 0.18, 0.21, 20);
    for (const [x0, x1, y0, y1] of [[-0.3, 0.3, 3.05, 3.08], [-0.3, 0.3, 3.45, 3.48], [-0.3, -0.27, 3.05, 3.48], [0.27, 0.3, 3.05, 3.48]]) hb(x0, x1, y0, y1, 0.21, 0.215, 21);
    const RN = 12, rimAt = (i, r, y) => [r * Math.cos(i * 2 * Math.PI / RN), y, 0.45 + r * Math.sin(i * 2 * Math.PI / RN)];
    for (let i = 0; i < RN; i++) {
        ht(rimAt(i, 0.23, 3.05), rimAt(i + 1, 0.23, 3.05), 0.01, 21);
        ht(rimAt(i, 0.23, 3.05), rimAt(i, 0.14, 2.65), 0.004, 20);
    }
    hb(-0.05, 0.05, 3.0, 3.06, 0.21, 0.24, 21);
    // A hood over a front door, its record 1.7 m wide, 2.75 m up and 0.9 m out from the wall:
    // a little gabled roof (felted) on two brackets, its fascia and the gable's face white.
    const hood = make(), HS = [1.7, 2.75, 0.9], hs = (p) => p.map((v, j) => v / HS[j]);
    // (Its timber white as mat 22, marked 22.25 as its felt is 14.25: the two drop when knocked.)
    const RY = 2.72, EY = 2.38, EX = 0.82, HZ = 0.85, HT = 22.25;
    for (const sx of [-1, 1]) {
        const nr = [sx * (RY - EY), EX, 0].map((v, _, a) => v / Math.hypot(a[0], a[1]));
        quad(hood, [hs([0, RY, 0]), hs([sx * EX, EY, 0]), hs([sx * EX, EY, HZ]), hs([0, RY, HZ])], nr, 14.25);
        quad(hood, [hs([0, RY - 0.06, 0]), hs([sx * EX, EY - 0.06, 0]), hs([sx * EX, EY - 0.06, HZ]), hs([0, RY - 0.06, HZ])], nr.map((v) => -v), HT);
        quad(hood, [hs([sx * EX, EY - 0.06, 0]), hs([sx * EX, EY, 0]), hs([sx * EX, EY, HZ]), hs([sx * EX, EY - 0.06, HZ])], [sx, 0, 0], HT);
        // (A bracket: from the wall below up under the eave's line.)
        const bx = sx * 0.62, b0 = hs([bx, 1.95, 0.0]), b1 = hs([bx, 2.38, 0.7]);
        const w = 0.03 / HS[0];
        quad(hood, [[b0[0] - w, b0[1], b0[2]], [b1[0] - w, b1[1], b1[2]], [b1[0] + w, b1[1], b1[2]], [b0[0] + w, b0[1], b0[2]]], [0, -0.7, 0.7], HT);
        quad(hood, [[b0[0] - w, b0[1], b0[2]], [b1[0] - w, b1[1], b1[2]], [b1[0] - w, b1[1] + 0.04 / HS[1], b1[2]], [b0[0] - w, b0[1] + 0.04 / HS[1], b0[2]]], [-1, 0, 0], HT);
        quad(hood, [[b0[0] + w, b0[1], b0[2]], [b1[0] + w, b1[1], b1[2]], [b1[0] + w, b1[1] + 0.04 / HS[1], b1[2]], [b0[0] + w, b0[1] + 0.04 / HS[1], b0[2]]], [1, 0, 0], HT);
    }
    // A realtor's sign on the lawn, its record 1.0 m wide, 1.6 m up and 0.1 deep: a white post
    // and its arm, the board hung from it in the agent's colour (the shader's by the seed).
    const sale = make(), SS = [1.0, 1.6, 0.1], sb = (x0, x1, y0, y1, z0, z1, mat) => box(sale, x0 / SS[0], x1 / SS[0], y0 / SS[1], y1 / SS[1], z0 / SS[2], z1 / SS[2], mat);
    sb(-0.45, -0.39, 0, 1.55, -0.03, 0.03, 22);
    sb(-0.45, 0.42, 1.43, 1.49, -0.03, 0.03, 22);
    for (const x of [-0.2, 0.25]) sb(x - 0.005, x + 0.005, 1.25, 1.43, -0.003, 0.003, 19);
    sb(-0.32, 0.38, 0.8, 1.25, -0.012, 0.012, 23);
    sb(-0.28, 0.34, 0.98, 1.08, -0.014, 0.014, 22);
    // A terracotta pot by a door, its record 0.5 m across and 0.95 m up: the pot tapering to
    // its foot under a rolled rim, and a clipped box ball in it (the hedges' leaves, mat 0).
    const pot = make(), PS = [0.5, 0.95, 0.5], ps = (p) => p.map((v, j) => v / PS[j]), PN = 12;
    const ringAt = (r, y, i) => [r * Math.cos(i * 2 * Math.PI / PN), y, r * Math.sin(i * 2 * Math.PI / PN)];
    for (const [r0, y0, r1, y1] of [[0.14, 0, 0.2, 0.36], [0.2, 0.36, 0.225, 0.36], [0.225, 0.36, 0.225, 0.42], [0.225, 0.42, 0.19, 0.42]]) {
        for (let i = 0; i < PN; i++) {
            const a = (i + 0.5) * 2 * Math.PI / PN, n = [Math.cos(a) * (y1 - y0 || 0.0001), r0 - r1, Math.sin(a) * (y1 - y0 || 0.0001)];
            const nl = Math.hypot(...n);
            quad(pot, [ps(ringAt(r0, y0, i)), ps(ringAt(r0, y0, i + 1)), ps(ringAt(r1, y1, i + 1)), ps(ringAt(r1, y1, i))], n.map((v) => v / nl), 24);
        }
    }
    {
        const BR = 0.24, cy = 0.66, LAT = 6, rows = [];
        for (let j = 0; j <= LAT; j++) {
            const th = Math.PI * j / LAT, row = [];
            for (let i = 0; i <= PN; i++) {
                const ph = i * 2 * Math.PI / PN, n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
                row.push({ p: ps([n[0] * BR, cy + n[1] * BR, n[2] * BR]), n });
            }
            rows.push(row);
        }
        for (let j = 0; j < LAT; j++) for (let i = 0; i < PN; i++) {
            const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i], o = pot.P.length / 3;
            for (const q of [a, b, c, d]) { pot.P.push(...q.p); pot.N.push(...q.n); pot.U.push(0, 0); }
            pot.I.push(o, o + 1, o + 2, o, o + 2, o + 3);
        }
    }
    tri(hood, hs([0, RY - 0.06, HZ]), hs([-EX, EY - 0.06, HZ]), hs([EX, EY - 0.06, HZ]), HT);
    quad(hood, [hs([-EX, EY - 0.06, HZ]), hs([EX, EY - 0.06, HZ]), hs([EX, EY - 0.06, 0]), hs([-EX, EY - 0.06, 0])], [0, -1, 0], HT);
    return { hedge: mesh(hedge), picket: mesh(picket), wall: mesh(wall), board: mesh(board), drive: slab(4), path: slab(5), patio: slab(5), mailbox: mesh(mailbox), bin: mesh(bin), shed: mesh(shed), parasol: mesh(set), trampoline: mesh(tramp), swing: mesh(swing), hoop: mesh(hoop), hood: mesh(hood), sale: mesh(sale), pot: mesh(pot) };
}

/**
 * Lay the front gardens in `scene`. `groundBatch(coords, out)` is the ground's height at
 * each (x, z). Returns { setNight(n), strike({ x, z, radius, wrecked, t0, front }), update(now), counts, nodes }.
 */
export async function createYards(scene, city, { groundBatch }) {
    const t0 = perf.now();
    const placed = placeYards(city);
    const yards = await standPanels(scene, city, groundBatch, placed, shapes(), KINDS, 'yards');
    console.log(`metropolis: front gardens laid in ${(perf.now() - t0).toFixed(0)} ms: ${JSON.stringify(yards.counts)}`);
    // Where the drives are (for what stands at the sidewalk's back to keep out of their mouths).
    const C = 8, cells = new Map();
    for (const p of placed.drive) {
        const k = Math.floor(p.x / C) * 100003 + Math.floor(p.z / C);
        (cells.get(k) ?? cells.set(k, []).get(k)).push(p);
    }
    /** Whether (x, z) is within `r` m of a drive (its slabs' ends and sides). */
    yards.onDrive = (x, z, r) => {
        const i0 = Math.floor((x - 4) / C), i1 = Math.floor((x + 4) / C), j0 = Math.floor((z - 4) / C), j1 = Math.floor((z + 4) / C);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const p of cells.get(i * 100003 + j) ?? []) {
            const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z;
            if (Math.abs(c * dx - s * dz) < p.len / 2 + r + 0.6 && Math.abs(s * dx + c * dz) < p.d / 2 + r) return true;
        }
        return false;
    };
    return yards;
}

/**
 * Stand panels drawn by shaders/yards.bk: `placed` { kind: [{ x, z, yaw, len, h, d, seed }] },
 * `meshes` { kind: Mesh } (uv.x its material), `kinds` { kind: { fade, fall, stiff?, pave? } }.
 * Returns { setNight(n), strike(...), update(now), counts, nodes, kinds: [{ name, n, recs }] }.
 */
export async function standPanels(scene, city, groundBatch, placed, meshes, KINDS, label) {
    const src = fs.readFileSync(bro.resolvePath('/app/shaders/yards.bk'), 'utf8');
    const kinds = [];
    for (const [name, list] of Object.entries(placed)) {
        if (!list.length) continue;
        const K = KINDS[name], n = list.length;
        // The ground at each panel's middle and both its ends (it is racked to the slope between).
        const coords = new Float32Array(6 * n), ys = new Float32Array(3 * n);
        list.forEach((p, i) => {
            const ax = Math.cos(p.yaw) * p.len * 0.5, az = -Math.sin(p.yaw) * p.len * 0.5;
            coords.set([p.x, p.z, p.x - ax, p.z - az, p.x + ax, p.z + az], 6 * i);
        });
        groundBatch(coords, ys);
        const recs = new Float32Array(n * REC), spheres = new Float32Array(n * 4);
        list.forEach((p, i) => {
            const slope = Math.max(-0.5, Math.min(0.5, (ys[3 * i + 2] - ys[3 * i + 1]) / p.len));
            const y = Math.min(ys[3 * i], 0.5 * (ys[3 * i + 1] + ys[3 * i + 2]));
            recs.set([p.x, y, p.z, p.yaw, p.len, p.h, p.d, p.seed, NEVER, 0, 0, 0, nearestRoad(city.ground, p.x, p.z).lux, slope, 0, 0], i * REC);
            spheres.set([p.x, y + p.h * 0.5, p.z, p.len * 0.5 + p.h], i * 4);
        });
        kinds.push({ name, K, n, recs, spheres });
    }
    const nodes = [];
    await Promise.all(kinds.map(async (k) => {
        const node = scene.createInstancedMesh({
            name: `${label}_${k.name}`, mesh: meshes[k.name], capacity: k.n, instances: new Float32Array(0),
            color: [1, 1, 1], castsShadow: !k.K.pave, receivesShadow: true,
        });
        node.setCullBounds([-20000, -1000, -20000], [20000, 2000, 20000]);
        await node.setShaderAsync({ module: src, file: 'demos/metropolis/shaders/yards.bk',
            uniforms: { now: 0, night: 0, fall_t: k.K.fall, lamps: 0, g0x: 0, g0z: 0, g0t: 0, g0r: 0, g1x: 0, g1z: 0, g1t: 0, g1r: 0 } });
        k.buf = bro.kernel.createBuffer(k.recs);
        node.setShaderBuffer('recs', k.buf);
        node.setInstanceCount(k.n);
        k.sbuf = bro.kernel.createBuffer(k.spheres);
        node.setInstanceCullSpheres(k.sbuf, { maxDistance: k.K.fade * 1.3 });
        node.fadeOutDist = k.K.fade;
        node.hookStill = true;
        k.node = node;
        nodes.push(node);
    }));
    const counts = Object.fromEntries(kinds.map((k) => [k.name, k.n]));
    const strikes = [];
    let fallsTill = -1, dustTill = -1, sentAt = -1e9;
    const uniform = (name, v) => { for (const k of kinds) k.node.setShaderUniform(name, v); };
    return {
        nodes, counts, kinds,
        setNight(n) { uniform('night', n); uniform('lamps', n > 0.5 ? 1 : 0); },
        /**
         * A strike at (x, z): what stands within 1.5 `radius` is taken when the front reaches
         * it; within `wrecked` it goes flat away from the strike, and beyond, out to 2 x, leans
         * less and less (a wall least).
         */
        strike({ x, z, radius, wrecked, t0: tStrike, front = 500 }) {
            let reach = 0;
            for (const k of kinds) {
                const R = k.recs;
                const far2 = (2 * wrecked) ** 2;
                let a = -1, b = -1;
                for (let i = 0; i < k.n; i++) {
                    const o = i * REC, dx = R[o] - x, dz = R[o + 2] - z, d2 = dx * dx + dz * dz;
                    if (d2 > far2 || R[o + 8] < NEVER) continue;
                    const d = Math.sqrt(d2), hit = tStrike + d / front;
                    // (A wall leans less; paving stays down, only the crater takes it.)
                    const stiff = k.K.stiff ?? 1;
                    if (d < radius * 1.5) R.set([hit, 0, 0, -1], o + 8);
                    else if (k.K.hung && d >= wrecked) continue;   // (on a house still standing)
                    else {
                        const k1 = d < wrecked ? 1 : Math.pow(1 - (d - wrecked) / wrecked, 1.5);
                        const tilt = (d < wrecked ? 1.45 : k1 * 1.1) * stiff;
                        if (tilt < 0.03) continue;
                        R.set([hit, tilt, Math.atan2(dz, dx), 0], o + 8);
                    }
                    if (a < 0) a = i;
                    b = i;
                    reach = Math.max(reach, d);
                }
                if (a < 0) continue;
                k.buf.write(R.subarray(a * REC, (b + 1) * REC), a * REC * 4);
                k.node.setShaderBuffer('recs', k.buf);
            }
            strikes.unshift({ x, z, t0: tStrike, r: wrecked });
            strikes.length = Math.min(strikes.length, 2);
            const g = (i) => strikes[i] ?? { x: 0, z: 0, t0: 0, r: 0 };
            for (const [p, s] of [['g0', g(0)], ['g1', g(1)]]) {
                uniform(p + 'x', s.x); uniform(p + 'z', s.z); uniform(p + 't', s.t0); uniform(p + 'r', s.r);
            }
            fallsTill = Math.max(fallsTill, tStrike + reach / front + 2);
            dustTill = Math.max(dustTill, tStrike + 361);
            for (const k of kinds) k.node.hookStill = false;
        },
        /** Each frame: the clock (main.js simT), while a strike's falls or dust go on. */
        update(now) {
            if (now <= fallsTill) { uniform('now', now); sentAt = now; return; }
            if (fallsTill > 0) { for (const k of kinds) k.node.hookStill = true; fallsTill = -1; uniform('now', now); sentAt = now; }
            if (now <= dustTill && now - sentAt > 0.5) { uniform('now', now); sentAt = now; }
        },
    };
}
