// clocks.js — the clocks that hang and stand about the room: each kind's
// case, face and pendulum. A place (stuff.js) faces +z; a wall clock's is the
// middle of its dial, on the wall, a standing one's its foot.
import { board, moulding, oblong, plate, put, ring, rod, turned, wire } from "/lib/nature/made.js";
import { disc } from "/lib/nature/pictures.js";
import { HANDS, face } from "/app/dials.js";

const BEHIND = { tilt: Math.PI / 2 };
/** A lens, such as a pendulum's bob is, `r` in radius, facing z. */
const bob = (r, deep) => turned([[0, -deep], [r * 0.5, -deep * 0.86], [r * 0.85, -deep * 0.5], [r * 0.985, -deep * 0.14], [r, 0], [r * 0.985, deep * 0.14], [r * 0.85, deep * 0.5], [r * 0.5, deep * 0.86], [0, deep]], 48);
/** Hands on a place's dial: `kind` of HANDS, of `of`, the dial `r` in radius, its face at depth z. */
function hands(here, [x, y, z], r, kind, of, { hour = 0.62, minute = 0.9, boss = 'brass' } = {}) {
    return {
        hour: here.moving([x, y, z + 0.0035], [[HANDS[kind](r * hour, true)[0], of]]),
        minute: here.moving([x, y, z + 0.0058], [[HANDS[kind](r * minute, false)[0], of], [turned([[0, 0], [r * 0.045, 0], [r * 0.045, 0.0012], [r * 0.02, 0.003], [0, 0.0032]], 16), boss, BEHIND]]),
    };
}
/** A case's moulding, run round its front and sides: w x d, at height y. */
const crown = (here, profile, w, d, y, of, own) => here.add(moulding(profile, [[-w / 2, 0], [-w / 2, d], [w / 2, d], [w / 2, 0]]), of, { at: [0, y, 0], own });

const CORNICE = [[0, 0], [0.006, 0.002], [0.009, 0.010], [0.016, 0.019], [0.028, 0.026], [0.031, 0.028], [0.031, 0.036], [0.034, 0.038], [0.034, 0.044], [0, 0.044]];
const BASE = [[0, 0], [0.02, 0], [0.02, 0.05], [0.017, 0.056], [0.010, 0.062], [0.006, 0.072], [0, 0.075]];
const BEAD = [[0, 0], [0.006, 0.001], [0.010, 0.006], [0.010, 0.010], [0.006, 0.015], [0, 0.016]];

/** A clock in a tall case: a seconds pendulum behind its door, seen through a round light in it; it strikes the hours on a bell. */
export function longcase(here, works, rnd) {
    const wood = 'mahogany', add = (w, h, d, at, o = {}) => here.add(board(w, h, d, { ease: 0.002, grain: 'y', ...o }), wood, { at, own: 0.2 + 0.6 * rnd() });
    // Plinth.
    add(0.48, 0.44, 0.25, [0, 0.26, 0.125]);
    crown(here, BASE, 0.48, 0.25, 0, wood, 0.4);
    here.add(board(0.36, 0.28, 0.010, { ease: 0.007, grain: 'y' }), wood, { at: [0, 0.28, 0.254], own: 0.71 });
    crown(here, [[0.04, 0], [0.034, 0.004], [0.018, 0.012], [0.008, 0.028], [0, 0.036]], 0.36, 0.20, 0.48, wood, 0.3);
    // Trunk: sides, back, and a door with a round light before the bob.
    const t0 = 0.48, t1 = 1.40, th = t1 - t0, tw = 0.36, td = 0.20;
    for (const s of [-1, 1]) add(0.02, th, td, [s * (tw / 2 - 0.01), (t0 + t1) / 2, td / 2]);
    add(tw, th, 0.012, [0, (t0 + t1) / 2, 0.006]);
    for (const s of [-1, 1]) add(0.055, th, 0.018, [s * (tw / 2 - 0.0275), (t0 + t1) / 2, td - 0.009]);
    for (const [y, h] of [[t0 + 0.03, 0.06], [t1 - 0.035, 0.07]]) add(tw - 0.11, h, 0.018, [0, y, td - 0.009], { grain: 'x' });
    const dw = tw - 0.10, d0 = t0 + 0.055, d1 = t1 - 0.065, eye = [0, d0 + 0.235 - (d0 + d1) / 2], lens = 0.066;
    here.add(plate([oblong(dw, d1 - d0, 0.003, 3), ring(lens, 40, eye)], 0.020, { ease: 0.0025, grain: 'y' }), wood, { at: [0, (d0 + d1) / 2, td + 0.006], own: 0.63 });
    here.add(turned([[lens - 0.001, 0], [lens + 0.011, 0], [lens + 0.012, 0.004], [lens + 0.006, 0.009], [lens, 0.008], [lens - 0.001, 0.002]], 48), 'brass', { at: [0, d0 + 0.235, td + 0.016], ...BEHIND });
    here.glass(put(turned([[lens, 0], [lens * 0.7, 0.006], [0, 0.010]], 40), [0, d0 + 0.235, td + 0.018], BEHIND));
    here.add(plate([oblong(0.016, 0.034, 0.007), ring(0.0032, 12, [0, 0.005])], 0.002), 'brass', { at: [dw / 2 - 0.02, 1.0, td + 0.017] });
    crown(here, [[0, 0], [0.008, 0.008], [0.018, 0.024], [0.034, 0.032], [0.040, 0.036], [0.040, 0.042]], tw, td, t1 - 0.006, wood, 0.3);
    // Hood: its pillars, its glazed door, and a pediment of two scrolls about a ball.
    const h0 = t1 + 0.036, h1 = 1.90, hw = 0.43, hd = 0.245, hy = (h0 + h1) / 2;
    add(hw + 0.02, 0.014, hd + 0.01, [0, h0 + 0.007, (hd + 0.01) / 2], { grain: 'x' });
    for (const s of [-1, 1]) add(0.018, h1 - h0, hd - 0.03, [s * (hw / 2 - 0.009), hy, (hd - 0.03) / 2]);
    add(hw, h1 - h0, 0.012, [0, hy, 0.006]);
    const dial = 0.148, dy = h0 + 0.20, open = 2 * dial + 0.012;
    here.add(plate([oblong(hw - 0.07, h1 - h0 - 0.016, 0.002, 2), oblong(open, open, 0.002, 2, [0, dy - hy])], 0.016, { ease: 0.002, grain: 'y' }), wood, { at: [0, hy, hd - 0.02], own: 0.52 });
    for (const s of [-1, 1]) for (const z of [hd - 0.016]) {
        here.add(turned([[0.0125, 0], [0.0125, 0.008], [0.009, 0.012], [0.0105, 0.016], [0.0098, 0.03], [0.0088, h1 - h0 - 0.05], [0.0095, h1 - h0 - 0.038], [0.0125, h1 - h0 - 0.03], [0.0125, h1 - h0 - 0.02]], 24), wood, { at: [s * (hw / 2 - 0.016), h0 + 0.014, z], own: 0.8 });
        for (const y of [h0 + 0.014, h1 - 0.03]) here.add(turned([[0.0135, 0], [0.0145, 0.003], [0.0135, 0.010], [0, 0.0102]], 24), 'brass', { at: [s * (hw / 2 - 0.016), y, z] });
    }
    crown(here, CORNICE, hw, hd, h1 - 0.02, wood, 0.35);
    add(hw + 0.05, 0.012, hd + 0.02, [0, h1 + 0.03, (hd + 0.02) / 2], { grain: 'x' });
    const scroll = (s) => {
        const up = [], low = [];
        for (let k = 0; k <= 24; k++) { const t = k / 24, x = hw / 2 + 0.026 - t * (hw / 2 - 0.02), y = 0.02 + 0.125 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.05))); up.push([s * x, y + 0.020]); low.push([s * x, Math.max(0, y - 0.016 - 0.05 * (1 - t) * 0)]); }
        const c = [s * 0.045, 0.142], curl = ring(0.030, 24, c, s > 0 ? -0.5 : Math.PI + 0.5, s > 0 ? Math.PI * 1.5 - 0.5 : -Math.PI / 2 + 0.5);
        return [up, low, c, curl];
    };
    for (const s of [-1, 1]) {
        const [up, low, c] = scroll(s);
        here.add(plate([[...low, ...up.reverse()]], 0.024, { ease: 0.004, crease: 30 }), wood, { at: [0, h1 + 0.034, hd - 0.012], own: 0.55 });
        here.add(turned([[0, -0.016], [0.026, -0.014], [0.029, -0.008], [0.029, 0.008], [0.026, 0.014], [0.012, 0.016], [0.011, 0.019], [0, 0.021]], 32), wood, { at: [c[0], h1 + 0.034 + c[1], hd - 0.012], ...BEHIND, own: 0.55 });
        here.add(turned([[0.011, 0], [0.011, 0.003], [0.004, 0.006], [0, 0.006]], 20), 'gilt', { at: [c[0], h1 + 0.034 + c[1], hd + 0.007], ...BEHIND });
    }
    here.add(board(hw - 0.04, 0.085, 0.018, { ease: 0.002, grain: 'x' }), wood, { at: [0, h1 + 0.072, hd - 0.016], own: 0.5 });
    here.add(turned([[0.016, 0], [0.016, 0.008], [0.009, 0.014], [0.007, 0.022], [0.016, 0.034], [0.0205, 0.048], [0.016, 0.062], [0.007, 0.068], [0.004, 0.084], [0.0015, 0.108], [0, 0.112]], 28), 'brass', { at: [0, h1 + 0.115, hd - 0.014] });

    // The dial: matted brass with gilt at its corners, a silvered ring, the maker's boss.
    const z = hd - 0.052;
    here.add(board(2 * dial, 2 * dial, 0.004, { ease: 0.0005, grain: 'x' }), 'oldBrass', { at: [0, dy, z] });
    const silver = face({ S: 1024, ground: '#cdc9bc', ink: '#0f0e0c', at: 0.80, big: 0.235, track: 0.975, seconds: [0, 0.36, 0.235], rnd, old: 0.9 });
    here.picture(disc(dial * 0.985, { hole: 0.645, sides: 96 }), silver, { position: [0, dy, z + 0.0032], roughness: 0.34, metallic: 0.5 });
    here.add(turned([[dial * 0.985, 0], [dial * 0.985, 0.0012], [dial * 0.645, 0.0012], [dial * 0.645, 0]], 80), 'steel', { at: [0, dy, z + 0.0018], ...BEHIND });
    const small = face({ S: 256, ground: '#cdc9bc', ink: '#0f0e0c', roman: false, at: 5, big: 0.1, track: 0.97, rnd, old: 0.6 });
    here.picture(disc(dial * 0.21, { sides: 48 }), small, { position: [0, dy + dial * 0.36, z + 0.0030], roughness: 0.34, metallic: 0.5 });
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        // (Scrolls of leaf about a face, as they were cast: near enough at this size.)
        for (const [dx, dy2, r] of [[0.0235, 0.0235, 0.0085], [0.036, 0.0165, 0.0062], [0.0165, 0.036, 0.0062], [0.0475, 0.0118, 0.0042], [0.0118, 0.0475, 0.0042], [0.0145, 0.0145, 0.0058]]) here.add(turned([[0, 0], [r, 0], [r * 0.9, r * 0.35], [r * 0.5, r * 0.62], [0, r * 0.5]], 14), 'gilt', { at: [sx * (dial - dx), dy + sy * (dial - dy2), z + 0.002], ...BEHIND });
        here.add(wire(Array.from({ length: 22 }, (_, k) => { const t = k / 21 * 4.4, r = 0.0016 + 0.0021 * t; return [sx * (dial - 0.021 - r * Math.cos(t)), dy + sy * (dial - 0.021 - r * Math.sin(t)), z + 0.0034]; }), 0.0013, 6), 'gilt');
    }
    const second = here.moving([0, dy + dial * 0.36, z + 0.0052], [[HANDS.needle(dial * 0.18)[0], 'blue']]);
    const told = hands(here, [0, dy, z + 0.003], dial, 'spade', 'blue', { hour: 0.62, minute: 0.93 });
    here.glass(put(plate([oblong(open, open)], 0.002), [0, dy, hd - 0.018]));

    // The pendulum and the two weights, behind the door.
    const top = dy + 0.02, long = top - (d0 + 0.235);
    const pendulum = here.moving([0, top, 0.052], [[put(rod(0.0028, long, 10), [0, -long, 0]), 'steel'], [bob(0.062, 0.013), 'brass', { at: [0, -long, 0] , ...BEHIND }], [rod(0.004, 0.05, 10), 'steel', { at: [0, -long - 0.105, 0] }]]);
    return works.add({ name: 'longcase', beat: 1, off: 21, phase: 0.31, ...told, second, at: here.world([0, dy, 0.1]), swings: [{ node: pendulum, by: 0.042 }], voice: 'great', strikes: true, chime: 'bell' });
}

/** A regulator on the wall, glazed all down its front: an enamel dial, a brass bob that beats three quarters of a second. `h` its height. */
export function regulator(here, works, rnd, { h = 1.06, wood = 'walnut', name = 'L. Haas & Sohn', town = 'Wien', off = -38, phase, top = 'arch' } = {}) {
    const w = 0.335, d = 0.15, dial = 0.083, up = 0.205, foot = up - h, mid = (up + foot) / 2, add = (a, b, c, at, o = {}) => here.add(board(a, b, c, { ease: 0.0015, grain: 'y', ...o }), wood, { at, own: 0.15 + 0.7 * rnd() });
    here.add(board(w - 0.01, h, 0.012, { grain: 'y' }), 'bench', { at: [0, mid, 0.006], own: 0.35 });
    for (const s of [-1, 1]) {
        add(0.016, h, d, [s * (w / 2 - 0.008), mid, d / 2]);
        // A half pillar down each side of the door, turned at both ends.
        const l = h - 0.10;
        here.add(turned([[0.011, 0], [0.013, 0.006], [0.008, 0.016], [0.0115, 0.034], [0.0085, 0.06], [0.0085, l - 0.06], [0.0115, l - 0.034], [0.008, l - 0.016], [0.013, l - 0.006], [0.011, l]], 20), 'black', { at: [s * (w / 2 - 0.014), foot + 0.05, d + 0.006] });
        for (const y of [foot + 0.022, up - 0.022]) add(0.036, 0.044, 0.032, [s * (w / 2 - 0.014), y, d + 0.004]);
    }
    for (const y of [foot + 0.008, up - 0.008]) add(w, 0.016, d, [0, y, d / 2], { grain: 'x' });
    const dw = w - 0.052, dh = h - 0.02;
    here.add(plate([oblong(dw, dh, 0.002, 2), oblong(dw - 0.044, dh - 0.05, 0.004, 3)], 0.018, { ease: 0.003, grain: 'y' }), wood, { at: [0, mid, d + 0.002], own: 0.44 });
    here.glass(put(plate([oblong(dw - 0.04, dh - 0.046)], 0.002), [0, mid, d - 0.001]));
    crown(here, CORNICE, w, d + 0.014, up - 0.002, wood, 0.3);
    if (top === 'arch') {
        const arc = [...ring(0.205, 30, [0, -0.125], Math.PI * 0.195, Math.PI * 0.805)];
        here.add(plate([[...arc, [-0.165, -0.006], [0.165, -0.006]]], 0.022, { ease: 0.003, crease: 30 }), wood, { at: [0, up + 0.046, d - 0.004], own: 0.62 });
        here.add(wire(arc.map(([x, y]) => [x, y + 0.004, 0]), 0.0085, 10), wood, { at: [0, up + 0.046, d + 0.004], own: 0.62 });
        here.add(turned([[0, 0], [0.026, 0], [0.028, 0.004], [0.020, 0.009], [0.012, 0.008], [0.008, 0.013], [0, 0.014]], 28), 'gilt', { at: [0, up + 0.082, d + 0.006], ...BEHIND });
    } else {
        add(w + 0.02, 0.03, d, [0, up + 0.052, d / 2], { grain: 'x' });
        for (const x of [-0.14, 0.14]) here.add(turned([[0.012, 0], [0.014, 0.006], [0.007, 0.014], [0.015, 0.032], [0.009, 0.05], [0.004, 0.056], [0, 0.07]], 20), 'black', { at: [x, up + 0.066, d - 0.02] });
    }
    for (const x of [-0.11, 0.11]) here.add(turned([[0, 0], [0.005, 0.008], [0.013, 0.02], [0.010, 0.034], [0.014, 0.04], [0.014, 0.046]], 18), wood, { at: [x, foot - 0.046, d * 0.6] });
    // A drop under it, drawn in to a boss.
    here.add(plate([[[-w / 2 + 0.01, 0], [-w / 2 + 0.03, -0.028], [-0.09, -0.052], [-0.05, -0.085], [0, -0.1], [0.05, -0.085], [0.09, -0.052], [w / 2 - 0.03, -0.028], [w / 2 - 0.01, 0]]], d * 0.55, { ease: 0.006, crease: 50 }), wood, { at: [0, foot, d * 0.3], own: 0.5 });
    // The dial in its brass ring.
    const z = 0.078;
    here.picture(disc(dial, { dome: 0.0035 }), face({ name, town, rnd, crazed: 2, at: 0.755, big: 0.175, track: 0.93, seconds: [0, -0.42, 0.2] }), { position: [0, 0, z], roughness: 0.12 });
    here.add(turned([[dial - 0.002, -0.006], [dial + 0.0075, -0.006], [dial + 0.008, 0.001], [dial + 0.004, 0.0055], [dial - 0.002, 0.0035]], 72), 'brass', { at: [0, 0, z], ...BEHIND });
    const told = hands(here, [0, 0, z + 0.0035], dial, 'moon', 'blue', { hour: 0.6, minute: 0.91 });
    const second = here.moving([0, -0.42 * dial, z + 0.0055], [[HANDS.needle(dial * 0.175)[0], 'blue']]);
    here.add(board(0.10, 0.07, 0.05), 'brass', { at: [0, -0.005, 0.040] });
    // Its weight on a pulley, and its pendulum: a rod of wood, a bob of brass.
    const wy = -0.30 - 0.1 * rnd();
    here.add(turned([[0, 0], [0.0215, 0], [0.0225, 0.002], [0.0225, 0.094], [0.0215, 0.096], [0.006, 0.098], [0.004, 0.106], [0, 0.106]], 32), 'brass', { at: [0.048, wy, 0.088] });
    here.add(turned([[0.0125, -0.0028], [0.0135, -0.0028], [0.0115, 0], [0.0135, 0.0028], [0.0125, 0.0028], [0.0125, -0.0028]], 28), 'brass', { at: [0.048, wy + 0.123, 0.088], ...BEHIND });
    for (const s of [-1, 1]) here.add(wire([[0.048 + s * 0.0118, wy + 0.123, 0.088], [0.048 + s * 0.0118 * (s > 0 ? 1 : 0.2), -0.02, 0.07]], 0.0007, 6), 'cord');
    const long = Math.min(0.56, h - up - 0.14 + 0.02);
    const pendulum = here.moving([0, 0.015, 0.05], [
        [board(0.0105, long, 0.006, { grain: 'y' }), 'black', { at: [0, -long / 2, 0] }],
        [bob(0.0585, 0.0125), 'brass', { at: [0, -long, 0], ...BEHIND }],
        [turned([[0, 0], [0.007, 0], [0.0075, 0.002], [0.007, 0.005], [0, 0.005]], 20), 'brass', { at: [0, -long - 0.072, 0] }],
        [rod(0.0016, 0.03, 10), 'steel', { at: [0, -long - 0.09, 0] }],
    ]);
    here.picture(disc(0.07, { hole: 0.0, sides: 24 }), face({ S: 256, roman: false, at: 5, track: 5, rnd, rail: false, old: 0.3 }), { position: [0, foot + 0.07, 0.016], scale: [0.9, 0.22, 1], roughness: 0.2 });
    return works.add({ name: 'regulator', beat: 0.75, off, phase, ...told, second, at: here.world([0, -0.1, 0.1]), swings: [{ node: pendulum, by: 0.047 }], voice: 'deep' });
}

/** A round dial clock, such as hung in schools and stations: mahogany, a brass bezel, spade hands. */
export function dialClock(here, works, rnd, { r = 0.152, name = 'J. Pettifer', town = 'Ludlow', off = 64, wood = 'mahogany' } = {}) {
    here.add(turned([[r * 0.95, 0], [r * 1.30, 0], [r * 1.32, 0.012], [r * 1.30, 0.024], [r * 1.22, 0.036], [r * 1.14, 0.038], [r * 1.06, 0.030], [r * 1.02, 0.030]], 96), wood, { at: [0, 0, 0.03], ...BEHIND, own: 0.37 });
    here.add(turned([[0, 0], [r * 1.1, 0], [r * 1.1, 0.04], [0, 0.04]], 40), wood, { ...BEHIND, own: 0.6 });
    here.add(turned([[r * 0.99, 0.0], [r * 1.06, 0.0], [r * 1.075, 0.005], [r * 1.05, 0.0125], [r * 1.015, 0.0125], [r * 0.99, 0.005]], 96), 'brass', { at: [0, 0, 0.056], ...BEHIND });
    const z = 0.052;
    here.picture(disc(r, { dome: 0.004 }), face({ name, town, rnd, ground: '#e9e3d3', at: 0.74, big: 0.2, track: 0.925, old: 1.4 }), { position: [0, 0, z], roughness: 0.3 });
    here.glass(put(turned([[r * 1.005, 0], [r * 0.7, 0.010], [r * 0.35, 0.0155], [0, 0.0175]], 56), [0, 0, z + 0.013], BEHIND));
    const told = hands(here, [0, 0, z + 0.004], r, 'spade', 'blue', { hour: 0.62, minute: 0.9 });
    return works.add({ name: 'dial', beat: 0.42, off, ...told, at: here.world([0, 0, 0.06]), voice: 'plain' });
}

/** A cuckoo clock: a little house of carved lime wood, its bird behind a door, two cones for weights. */
export function cuckoo(here, works, rnd, { off = -12 } = {}) {
    const w = 0.19, add = (a, b, c, at, o = {}) => here.add(board(a, b, c, { ease: 0.0015, grain: 'y', ...o }), 'walnut', { at, own: rnd() });
    const D = 0.115;
    here.add(plate([[[-w / 2, -0.115], [w / 2, -0.115], [w / 2, 0.055], [0, 0.155], [-w / 2, 0.055]], oblong(0.036, 0.042, 0.016, 6, [0, 0.092])], 0.012, { ease: 0.001, grain: 'y' }), 'walnut', { at: [0, 0, D], own: 0.4 });
    for (const s of [-1, 1]) {
        add(0.010, 0.17, D, [s * (w / 2 - 0.005), -0.03, D / 2]);
        here.add(board(0.175, 0.010, 0.17, { ease: 0.002, grain: 'x' }), 'walnut', { at: [s * 0.066, 0.122, 0.082], roll: -s * 0.81, own: 0.45 });
        for (let k = 0; k < 7; k++) here.add(board(0.0245, 0.005, 0.172, { ease: 0.002, grain: 'z' }), 'walnut', { at: [s * (0.012 + 0.0183 * k), 0.1722 - 0.0192 * k + 0.0012, 0.0825], roll: -s * 0.74, own: rnd() });
    }
    add(w, 0.010, D, [0, -0.115, D / 2], { grain: 'x' });
    add(w, 0.26, 0.010, [0, 0.0, 0.005]);
    // Leaves carved about it, each a blade folded on its rib; and a bird at the gable.
    const leaf = (l, b) => { const N = 14, side = (s) => Array.from({ length: N }, (_, k) => { const t = (k + 1) / (N + 1), lobe = 1 + 0.28 * Math.sin(t * 6.283 * 3.2); return [s * b * Math.sin(Math.PI * t ** 0.8) * lobe, l * t]; }); return plate([[[0.0012, 0], ...side(1), [0, l], ...side(-1).reverse(), [-0.0012, 0]]], 0.006, { ease: 0.0022, crease: 70, grain: 'y' }); };
    const leaves = [[-0.086, 0.075, 2.5, 0.10], [0.086, 0.075, -2.5, 0.10], [-0.094, 0.01, 3.0, 0.095], [0.094, 0.01, -3.0, 0.095], [-0.075, -0.095, 2.2, 0.085], [0.075, -0.095, -2.2, 0.085], [-0.028, -0.112, 2.75, 0.07], [0.028, -0.112, -2.75, 0.07], [-0.04, 0.148, 1.15, 0.085], [0.04, 0.148, -1.15, 0.085], [-0.012, 0.165, 0.45, 0.07], [0.012, 0.165, -0.45, 0.07]];
    for (const [x, y, roll, l] of leaves) { here.add(leaf(l, l * 0.23), 'walnut', { at: [x, y, D + 0.012 + 0.004 * rnd()], roll, tilt: 0.12, own: rnd() }); here.add(wire(Array.from({ length: 6 }, (_, k) => [0, l * (0.06 + 0.16 * k), 0.0042 - 0.0004 * k]), (t) => 0.0016 * (1 - 0.7 * t), 6), 'walnut', { at: [x, y, D + 0.013], roll, own: 0.2 }); }
    const perched = join2(0.02);
    for (const part of perched) here.add(part, 'walnut', { at: [0, 0.198, D + 0.006], own: 0.3 });
    // The dial: a dark ring, its numerals laid on white.
    const r = 0.048, z = D + 0.012;
    here.picture(disc(r, { sides: 48 }), face({ S: 512, ground: '#2a1a10', ink: '#e6ddc4', at: 0.8, big: 0.27, track: 0.6, rail: false, rnd, old: 0 }), { position: [0, -0.015, z], roughness: 0.5 });
    here.add(turned([[r * 0.98, 0], [r * 1.05, 0], [r * 1.05, 0.003], [r, 0.0045], [r * 0.98, 0.003]], 48), 'walnut', { at: [0, -0.015, z - 0.001], ...BEHIND, own: 0.1 });
    const told = { hour: here.moving([0, -0.015, z + 0.002], [[HANDS.spade(r * 0.6, true)[0], 'enamel']]), minute: here.moving([0, -0.015, z + 0.0038], [[HANDS.spade(r * 0.88, false)[0], 'enamel']]) };
    // Its door, hinged at the top, and the bird that comes out from behind it.
    const doorAt = [0, 0.1145, D + 0.007], door = here.moving(doorAt, [[plate([oblong(0.035, 0.041, 0.015, 6, [0, -0.0215])], 0.003, { ease: 0.0006, grain: 'y' }), 'walnut', { own: 0.7 }]]);
    // (Painted: dark wood with a gilt beak and black eyes; its wings are their own, and lift as it calls.)
    const S = 0.017, bird = here.moving([0, 0.078, D - 0.05], [...join2(S).map((shape, k) => [shape, k === 3 ? 'gilt' : 'walnut', { own: 0.9 }]), ...[-1, 1].map((s) => [turned([[0, -0.07], [0.07, 0], [0, 0.07]], 8), 'black', { at: [s * 0.27 * S, 1.27 * S, 0.86 * S], scale: S }])]);
    const wings = [-1, 1].map((s) => ({ s, node: here.moving([0, 0, 0], [[leaf(1.25 * S, 0.36 * S), 'walnut', { at: [0, 0, 0], tilt: -Math.PI / 2 - 0.55, yaw: s * 0.12, own: 0.75 }]]), at: [s * 0.4 * S, 0.88 * S, 0.25 * S] }));
    // Cones on their chains, and a leaf for a pendulum.
    const cone = turned([[0, 0], [0.008, 0.004], [0.0165, 0.022], [0.0185, 0.05], [0.0155, 0.08], [0.007, 0.104], [0, 0.11]], 20), scales = [];
    for (let k = 0; k < 8; k++) for (let j = 0; j < 9; j++) { const t = (k + 0.5) / 8, y = 0.006 + 0.094 * t, a = (j + 0.5 * (k & 1)) / 9 * 6.2832, rr = 0.0172 * Math.sin(Math.PI * Math.min(0.9, 0.12 + 0.78 * t) ** 0.85); scales.push(put(turned([[0.0062, 0], [0.005, 0.0024], [0, 0.003]], 7), [rr * Math.cos(a), y, rr * Math.sin(a)], { yaw: Math.PI / 2 - a, tilt: Math.PI / 2 + 0.6 })); }
    for (const [x, y] of [[-0.038, -0.52 - 0.12 * rnd()], [0.038, -0.60 - 0.1 * rnd()]]) {
        here.add(cone, 'iron', { at: [x, y, 0.06] });
        for (const s of scales) here.add(s, 'iron', { at: [x, y, 0.06] });
        for (let k = 0, l = 0.0095; y + 0.11 + k * l < -0.118; k++) here.add(wire(ring(1, 10).map(([a, b]) => [0.0028 * a, 0.0058 * b, 0]), 0.0007, 5, true), 'brass', { at: [x, y + 0.115 + k * l, 0.06], yaw: (k & 1) * Math.PI / 2 });
    }
    const long = 0.185, pendulum = here.moving([0, -0.10, 0.028], [[rod(0.0014, long, 8), 'steel', { at: [0, -long, 0] }], [leaf(0.06, 0.021), 'walnut', { at: [0, -long + 0.022, 0.002], roll: Math.PI, own: 0.3 }]]);
    let out = 0, calls = 0;
    return works.add({
        name: 'cuckoo', beat: 0.36, off, ...told, at: here.world([0, 0, 0.1]), swings: [{ node: pendulum, by: 0.13 }], voice: 'light', strikes: true, halves: true, chime: 'cuckoo', bird,
        /** It has `n` to call, one every 1.1 s: the door is open while it does. */
        call(n) { calls = n * 1.1 + 0.5; },
        live(dt) {
            calls = Math.max(0, calls - dt);
            out += ((calls > 0 ? 1 : 0) - out) * (1 - Math.exp(-dt / 0.09));
            door.setRotation(Math.sin(-1.0 * out), 0, 0, Math.cos(-1.0 * out));
            const bow = calls > 0.5 ? Math.max(0, Math.sin(((calls - 0.5) % 1.1) / 1.1 * 2 * Math.PI)) : 0;
            const at = [0, 0.078, D - 0.05 + 0.066 * out], q = mul(about('y', 0.42 * out), about('x', 0.22 * bow));
            bird.position = at;
            bird.setRotation(...q);
            bird.visible = out > 0.03;
            for (const { s, node, at: shoulder } of wings) {
                const p = turn(q, shoulder);
                node.position = at.map((v, i) => v + p[i]);
                node.setRotation(...mul(q, about('z', s * (Math.PI / 2 - 0.12 - 0.95 * bow))));
                node.visible = bird.visible;
            }
        },
    });
}
/** A turn of `a` about an axis, as [x, y, z, w]; two turns one after the other; a point turned. */
const about = (axis, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q['xyz'.indexOf(axis)] = Math.sin(a / 2); return q; };
const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const turn = (q, [x, y, z]) => { const [qx, qy, qz, qw] = q, tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx]; };

/** A small bird of wood, `s` (m) about: its body, head, tail, and beak, facing +z. */
function join2(s) {
    return [
        put(turned([[0, -1], [0.34, -0.8], [0.52, -0.3], [0.5, 0.15], [0.32, 0.6], [0, 0.85]], 14), [0, 0.55 * s, 0], { tilt: Math.PI / 2 - 0.45, scale: s }),
        put(turned([[0, -0.38], [0.28, -0.24], [0.38, 0], [0.28, 0.25], [0, 0.38]], 14), [0, 1.18 * s, 0.62 * s], { scale: s }),
        put(board(0.42 * s, 0.1 * s, 1.0 * s, { ease: 0.04 * s }), [0, 0.42 * s, -1.15 * s], { tilt: 0.25 }),
        put(turned([[0.13, 0], [0, 0.42]], 8), [0, 1.16 * s, 0.96 * s], { tilt: Math.PI / 2, scale: s }),
    ];
}

/** A carriage clock: brass and bevelled glass, its balance to be seen through the top. */
export function carriage(here, works, rnd, { off = 9 } = {}) {
    const w = 0.084, d = 0.072, h = 0.112, post = 0.0085;
    here.add(moulding([[0, 0], [0.008, 0], [0.008, 0.006], [0.005, 0.009], [0.003, 0.014], [0, 0.016]], [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].reverse(), { closed: true }), 'brass', { own: 0.2 });
    here.add(board(w, 0.014, d), 'brass', { at: [0, 0.0075, 0], own: 0.2 });
    here.add(moulding([[0, 0], [0.003, 0.002], [0.007, 0.008], [0.007, 0.012], [-0.012, 0.0135]], [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].reverse(), { closed: true }), 'brass', { at: [0, h, 0], own: 0.25 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) here.add(turned([[post * 0.62, 0], [post * 0.62, 0.004], [post * 0.42, 0.007], [post * 0.40, h - 0.021], [post * 0.62, h - 0.018], [post * 0.62, h - 0.014]], 18), 'brass', { at: [sx * (w / 2 - post / 2), 0.0145, sz * (d / 2 - post / 2)], own: 0.3 });
    for (const [a, yaw] of [[d / 2 - 0.004, 0], [d / 2 - 0.004, Math.PI], [w / 2 - 0.004, Math.PI / 2], [w / 2 - 0.004, -Math.PI / 2]]) here.glass(put(plate([oblong((yaw % Math.PI ? d : w) - post * 2, h - 0.017)], 0.002), [a * Math.sin(yaw), 0.0145 + (h - 0.014) / 2, a * Math.cos(yaw)], { yaw }));
    here.add(wire(Array.from({ length: 22 }, (_, k) => { const t = k / 21 * Math.PI; return [0.029 * Math.cos(t), 0.034 * Math.sin(t) ** 0.8, 0]; }), (t) => 0.0021 + 0.0012 * Math.sin(Math.PI * t), 10), 'brass', { at: [0, h + 0.013, 0] });
    for (const s of [-1, 1]) here.add(turned([[0.0045, 0], [0.0045, 0.005], [0.003, 0.007], [0, 0.008]], 14), 'brass', { at: [s * 0.029, h + 0.010, 0] });
    // Its works, behind the dial: two plates, and a barrel between them.
    for (const z of [-0.018, 0.012]) here.add(plate([oblong(0.052, 0.066, 0.002)], 0.0024), 'brass', { at: [0, 0.053, z] });
    here.add(turned([[0, 0], [0.018, 0], [0.018, 0.016], [0, 0.016]], 32), 'brass', { at: [-0.004, 0.045, -0.010], ...BEHIND });
    const r = 0.0265, dy = 0.066, z = d / 2 - 0.0125;
    here.add(plate([oblong(w - 0.014, h - 0.016, 0.001), ring(r, 48, [0, dy - 0.0645])], 0.0012), 'gilt', { at: [0, 0.0645, z] });
    here.picture(disc(r), face({ S: 512, name: 'Drocourt', town: 'Paris', rnd, at: 0.76, big: 0.21, track: 0.95, old: 0.4 }), { position: [0, dy, z + 0.0002], roughness: 0.12 });
    const told = hands(here, [0, dy, z - 0.0016], r, 'moon', 'blue', { hour: 0.6, minute: 0.88 });
    // The balance lies on top, and swings round and back.
    const balance = here.moving([0, 0.101, -0.004], [[plate([ring(0.0135, 40), ring(0.0117, 36)], 0.0016), 'gilt', BEHIND], [plate([oblong(0.0245, 0.0016)], 0.0012), 'gilt', BEHIND], [rod(0.0007, 0.012, 8), 'steel', { at: [0, -0.008, 0] }]]);
    here.add(plate([oblong(0.05, 0.02, 0.003), ring(0.0035, 16)], 0.002), 'brass', { at: [0, 0.091, -0.004], ...BEHIND });
    let t = 0;
    return works.add({ name: 'carriage', beat: 0.2, off, ...told, at: here.world([0, 0.06, 0]), voice: 'watch', live(dt) { t += dt; const a = 2.1 * Math.sin(Math.PI * t / 0.2); balance.setRotation(0, Math.sin(a / 2), 0, Math.cos(a / 2)); } });
}

/** A mantel clock of black slate with a brass-ringed dial between four columns. */
export function mantel(here, works, rnd, { off = -95 } = {}) {
    const of = 'slate', add = (w, h, d, at) => here.add(board(w, h, d, { ease: 0.0015 }), of, { at });
    add(0.37, 0.028, 0.15, [0, 0.014, 0]); add(0.345, 0.018, 0.135, [0, 0.037, 0]); add(0.225, 0.19, 0.115, [0, 0.14, -0.005]);
    add(0.34, 0.024, 0.135, [0, 0.247, 0]); add(0.30, 0.014, 0.118, [0, 0.266, 0]); add(0.17, 0.022, 0.1, [0, 0.284, 0]);
    for (const x of [-0.145, 0.145]) add(0.045, 0.19, 0.095, [x, 0.14, -0.015]);
    for (const x of [-0.152, -0.126, 0.126, 0.152]) {
        here.add(turned([[0.0095, 0], [0.0095, 0.006], [0.0078, 0.010], [0.0072, 0.165], [0.0095, 0.170], [0.0095, 0.178]], 20), of, { at: [x, 0.046 + 0.006, 0.048] });
        for (const y of [0.046, 0.222]) here.add(turned([[0.011, 0], [0.0115, 0.003], [0.010, 0.012], [0, 0.0122]], 20), 'gilt', { at: [x, y, 0.048] });
    }
    const r = 0.064, y = 0.145, z = 0.0535;
    here.add(turned([[r - 0.003, 0], [r + 0.013, 0], [r + 0.014, 0.003], [r + 0.008, 0.010], [r + 0.002, 0.011], [r - 0.003, 0.004]], 64), 'gilt', { at: [0, y, z], ...BEHIND });
    here.picture(disc(r, { dome: 0.003 }), face({ S: 1024, ground: '#efe9da', name: 'S. Marti & Cie', town: 'Paris', rnd, crazed: 3, at: 0.75, big: 0.19, track: 0.93 }), { position: [0, y, z + 0.0015], roughness: 0.12 });
    here.glass(put(turned([[r, 0], [r * 0.6, 0.006], [0, 0.009]], 48), [0, y, z + 0.011], BEHIND));
    const told = hands(here, [0, y, z + 0.003], r, 'moon', 'blue', { hour: 0.6, minute: 0.9 });
    return works.add({ name: 'mantel', beat: 0.4, off, ...told, at: here.world([0, 0.14, 0]), voice: 'stone', strikes: true, halves: true, chime: 'gong' });
}

/** A pocket watch hung by its bow, its lid off. */
export function watch(here, works, rnd, { r = 0.0225, of = 'gilt', off = 0, name = 'Omega' } = {}) {
    here.add(turned([[0, -0.0045], [r * 0.7, -0.0040], [r * 1.02, -0.0015], [r * 1.07, 0.0015], [r * 1.02, 0.0040], [r * 0.95, 0.0046], [r * 0.94, 0.0030]], 48), of, { ...BEHIND });
    here.picture(disc(r * 0.95), face({ S: 512, ground: '#f0ece0', rnd, roman: rnd() < 0.5, name, at: 0.74, big: 0.21, track: 0.94, old: 0.3, seconds: [0, -0.45, 0.24] }), { position: [0, 0, 0.0030], roughness: 0.12 });
    here.add(rod(0.0022, 0.007, 12), of, { at: [0, r * 1.05, 0] });
    here.add(turned([[0.0034, 0], [0.0038, 0.0012], [0.0034, 0.0036], [0, 0.0040]], 16), of, { at: [0, r * 1.05 + 0.0062, 0] });
    here.add(wire(ring(0.0062, 20).map(([x, y]) => [x, y, 0]), 0.0009, 7, true), of, { at: [0, r * 1.05 + 0.0085, 0] });
    const told = { hour: here.moving([0, 0, 0.0036], [[HANDS.baton(r * 0.55, true)[0], 'blue']], { shadow: false }), minute: here.moving([0, 0, 0.0044], [[HANDS.baton(r * 0.82, false)[0], 'blue']], { shadow: false }) };
    const second = here.moving([0, -0.45 * r * 0.95, 0.0036], [[HANDS.needle(r * 0.2)[0], 'blue']], { shadow: false });
    here.glass(put(turned([[r * 0.95, 0], [r * 0.6, 0.0022], [0, 0.0030]], 36), [0, 0, 0.0042], BEHIND));
    return works.add({ name: 'watch', beat: 0.2, off, ...told, second, at: here.world([0, 0, 0]), voice: 'watch' });
}

export const MOULDS = { CORNICE, BASE, BEAD, crown };
