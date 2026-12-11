// skeleton.js — the clock with nothing to hide it: its plates pierced to a
// frame, its train from the spring's barrel up to the anchor, each wheel
// turning as fast as its teeth have it and meshing with the next.
import { crossings, meshed, oblong, plate, put, ring, rod, spiral, turned, wheel, wire } from "/lib/nature/made.js";
import { HANDS, disc, face } from "/app/dials.js";

/** Its train: teeth, and their module (m). The escape wheel is let on half a tooth a beat, a half second, so it goes round in 30 s; 10 and 12 from it, the centre in an hour. */
const M1 = 0.00105, M2 = 0.00098, M3 = 0.00088;
export const TRAIN = { great: 96, centrePinion: 12, centre: 80, thirdPinion: 8, third: 72, escapePinion: 6, escape: 30 };
const R_ESCAPE = 0.0185;

/** A pinion of `n` leaves, `long` along z from z0. */
function pinion(n, m, long, z0) { return put(plate(wheel(n, m, { spokes: 0, bore: 0.0008, tip: 0.8, root: 1.3, broad: 0.42 }), long, { ease: 0.0001 }), [0, 0, z0 + long / 2]); }
/** An arbor along z. */
const arbor = (r, z0, z1) => put(rod(r, z1 - z0, 14), [0, 0, z0], { tilt: Math.PI / 2 });
/** A round-headed screw facing +z at (x, y, z), its slot turned by `a`. */
export function screw(here, [x, y, z], r, a, of = 'blue') {
    here.add(turned([[r, 0], [r, r * 0.45], [r * 0.8, r * 0.68], [0, r * 0.74]], 20), of, { at: [x, y, z], tilt: Math.PI / 2 });
    here.add(plate([oblong(r * 1.9, r * 0.22)], 0.0002), 'black', { at: [x, y, z + r * 0.745], roll: a });
}

/** The escape wheel's outline: thirty fine teeth, each raked the way the pallets want. */
function escapeWheel() {
    const n = TRAIN.escape, R = R_ESCAPE, low = R * 0.83, out = [];
    for (let k = 0; k < n; k++) {
        const a = k / n * 2 * Math.PI, w = 2 * Math.PI / n, at = (r, t) => out.push([r * Math.cos(a + t * w), r * Math.sin(a + t * w)]);
        at(low, 0); at(low * 1.005, 0.34); at(R * 0.93, 0.60); at(R, 0.80); at(R, 0.86); at(R * 0.92, 0.88); at(low * 1.01, 0.97);
    }
    return [out, ring(0.0014, 16), ...crossings(low - 0.0016, 0.0036, 5, 0.0011)];
}

/** The anchor: two pallets on arms that bow over the wheel, about the arbor at the origin, the wheel `down` under it. */
function anchor(down) {
    const R = R_ESCAPE, arm = (s) => {
        const tip = [s * R * 0.72, -down + R * 0.70], out = [];
        for (let k = 0; k <= 12; k++) { const t = k / 12, bow = Math.sin(Math.PI * t) * 0.0042; out.push([tip[0] * t + s * bow * 1.1, tip[1] * t + bow * 1.2]); }
        return out;
    };
    const l = arm(-1), r = arm(1), up = (line, w) => line.map(([x, y], i) => [x, y + w * (1 - 0.35 * i / 12)]), low = (line, w) => line.map(([x, y], i) => [x, y - w * (1 - 0.35 * i / 12)]);
    const claw = ([x, y], s) => [[x + s * 0.0016, y - 0.0002], [x + s * 0.0012, y - 0.0034], [x - s * 0.0008, y - 0.0046], [x - s * 0.0012, y - 0.0012]];
    return plate([[...low(r, 0.0016).slice(0, 12).filter((_, i) => i > 0), ...claw(r[12], 1).reverse(), ...up(r, 0.0018).reverse().slice(1), ...up(l, 0.0018).slice(1, 12), ...claw(l[12], -1), ...low(l, 0.0016).slice(1, 12).reverse()]], 0.003, { ease: 0.00015 });
}

/** The frame: two plates drawn out to a lancet, pierced, on feet. */
function frame(h, w) {
    const out = [], within = [], N = 22, half = (t) => w * (0.5 - 0.06 * Math.sin(3.1 * t)) * (t < 0.62 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2.1)));
    // (Closer together as the sides come over to meet.)
    const up = (k) => Math.sin(k / N * Math.PI / 2), high = (t) => { const x = half(t), y = h * t; return [x, y]; };
    for (let k = 0; k <= N; k++) out.push(high(up(k)));
    for (let k = N - 1; k >= 0; k--) out.push([-half(up(k)), h * up(k)]);
    // The opening keeps 10.5 mm within it all the way round.
    const side = out.slice(0, N + 1).filter(([, y]) => y >= 0.03 * h), inner = side.map((p, i) => {
        const a = side[Math.max(0, i - 1)], b = side[Math.min(side.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return i === side.length - 1 ? [0, p[1] - 0.0105] : [p[0] - 0.0105 * (b[1] - a[1]) / l, p[1] + 0.0105 * (b[0] - a[0]) / l];
    }).filter((p, i, all) => p[0] >= 0 && (i === 0 || p[1] > all[i - 1][1]));
    within.push(...inner, ...inner.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
    return { out, within: within.filter((p, i) => i === 0 || Math.hypot(p[0] - within[i - 1][0], p[1] - within[i - 1][1]) > 1e-5) };
}

/** The clock at `here` (stuff.js's place), its foot on the origin; `works` runs it. */
export function createSkeleton(here, works, rnd) {
    const FOOT = 0.034, H = 0.262, W = 0.136, GAP = 0.034, zf = GAP / 2, zb = -GAP / 2;
    // Where its arbors are, up the middle: the train bends to one side and back.
    const d1 = (TRAIN.great + TRAIN.centrePinion) * M1 / 2, d2 = (TRAIN.centre + TRAIN.thirdPinion) * M2 / 2, d3 = (TRAIN.third + TRAIN.escapePinion) * M3 / 2, down = R_ESCAPE * 1.36;
    const great = [0, FOOT + 0.062], centre = [0, great[1] + d1], a2 = Math.PI / 2 - 0.42, third = [centre[0] + d2 * Math.cos(a2), centre[1] + d2 * Math.sin(a2)];
    const a3 = Math.PI - Math.acos(third[0] / d3), escape = [0, third[1] + Math.sqrt(d3 * d3 - third[0] * third[0])], top = [0, escape[1] + down];

    // Its base: black marble on brass feet, and a dome of glass over all.
    here.add(turned([[0, 0], [0.118, 0], [0.122, 0.004], [0.122, 0.011], [0.117, 0.015], [0.112, 0.016], [0.112, 0.026], [0.108, 0.031], [0, 0.031]], 64), 'slate');
    here.add(turned([[0.1085, 0.0312], [0.1085, 0.0345], [0.1035, 0.0345], [0.1035, 0.0312]], 64), 'gilt');
    // Plates and the pillars between them.
    const { out, within } = frame(H, W), bar = (y, w, z) => here.add(plate([oblong(w, 0.0105, 0.002, 3)], 0.0026), 'brass', { at: [0, y, z] });
    for (const z of [zf, zb]) {
        here.add(plate([out, within], 0.0026, { ease: 0.0003, crease: 25 }), 'brass', { at: [0, FOOT, z], own: 0.31 });
        for (const [y, w] of [[great[1], W * 0.88], [centre[1], W * 0.9], [third[1], W * 0.86], [escape[1], W * 0.72]]) bar(y, w, z);
        // (Where each arbor runs: a ruby in a gilt ring.)
        for (const [x, y] of [great, centre, third, escape]) {
            here.add(turned([[0.0016, 0], [0.0042, 0], [0.0042, 0.0007], [0.0036, 0.0010], [0.0016, 0.0010]], 24), 'gilt', { at: [x, y, z > 0 ? z + 0.0013 : z - 0.0013], tilt: z > 0 ? Math.PI / 2 : -Math.PI / 2 });
            here.add(turned([[0, 0.0007], [0.0008, 0.0005], [0.0016, 0.0009]].reverse(), 16), 'ruby', { at: [x, y, z > 0 ? z + 0.0013 : z - 0.0013], tilt: z > 0 ? Math.PI / 2 : -Math.PI / 2 });
        }
    }
    for (const [x, y] of [[-W * 0.40, FOOT + 0.012], [W * 0.40, FOOT + 0.012], [-W * 0.415, FOOT + H * 0.6], [W * 0.415, FOOT + H * 0.6], [0, FOOT + H * 0.972]]) {
        here.add(turned([[0.0032, 0], [0.0032, 0.004], [0.0046, 0.0052], [0.0034, 0.0066], [0.0028, GAP / 2], [0.0034, GAP - 0.0066], [0.0046, GAP - 0.0052], [0.0032, GAP - 0.004], [0.0032, GAP]], 20), 'brass', { at: [x, y, zb], tilt: Math.PI / 2 });
        for (const [z, s] of [[zf + 0.0013, 1]]) screw(here, [x, y, z], 0.0031 * s, rnd() * 3.1);
    }
    for (const x of [-W * 0.40, W * 0.40]) for (const z of [zf, zb]) here.add(turned([[0.009, 0], [0.009, 0.002], [0.005, 0.0035], [0.0042, 0.006], [0, 0.006]], 20), 'brass', { at: [x, FOOT - 0.002, z] });

    // The barrel and its spring, on the great wheel; a click and its ratchet before the plate.
    const gz = -0.0072, cz = 0.0085, tz = -0.0015, ez = 0.0085;
    const wheelOf = (n, m, o) => plate(wheel(n, m, o), 0.0021, { ease: 0.00014, crease: 24 });
    const greatNode = here.moving([great[0], great[1], 0], [
        [wheelOf(TRAIN.great, M1, { spokes: 6, hub: 0.011, bore: 0.003 }), 'brass', { at: [0, 0, gz] }],
        [turned([[0.0345, 0], [0.0352, 0.0006], [0.0352, 0.0136], [0.0345, 0.0142], [0.0325, 0.0142], [0.0325, 0.001]], 48), 'brass', { at: [0, 0, gz + 0.001], tilt: Math.PI / 2 }],
        [wire(spiral(0.006, 0.031, 9), 0.00034, 4), 'blue', { at: [0, 0, gz + 0.0135] }],
        [turned([[0, 0], [0.0058, 0], [0.0058, 0.0125], [0.005, 0.0132], [0, 0.0132]], 24), 'steel', { at: [0, 0, gz + 0.001], tilt: Math.PI / 2 }],
        [arbor(0.0024, zb - 0.004, zf + 0.010), 'steel'],
    ]);
    here.add(plate([wheel(22, 0.00105, { spokes: 0, bore: 0.0026, tip: 1.1, root: 1.0 })[0], ring(0.0026, 16)], 0.0016), 'steel', { at: [great[0], great[1], zf + 0.0032] });
    here.add(plate([[[-0.0016, 0], [0.0016, -0.0004], [0.0022, 0.008], [0.0002, 0.0122], [-0.0012, 0.008]]], 0.0015), 'blue', { at: [great[0] - 0.0185, great[1] + 0.0015, zf + 0.0032], roll: -0.5 });
    screw(here, [great[0] - 0.0185, great[1] + 0.0020, zf + 0.004], 0.0022, 0.6);

    const centreNode = here.moving([centre[0], centre[1], 0], [
        [pinion(TRAIN.centrePinion, M1, 0.0075, gz - 0.0035), 'steel'],
        [wheelOf(TRAIN.centre, M2, { spokes: 5, hub: 0.0062, bore: 0.0021 }), 'brass', { at: [0, 0, cz] }],
        [turned([[0.0052, 0], [0.0052, 0.0016], [0.0036, 0.003], [0.0021, 0.003]], 20), 'brass', { at: [0, 0, cz - 0.001], tilt: -Math.PI / 2 }],
        [arbor(0.0015, zb - 0.002, zf + 0.0155), 'steel'],
    ]);
    const thirdNode = here.moving([third[0], third[1], 0], [
        [pinion(TRAIN.thirdPinion, M2, 0.0075, cz - 0.0035), 'steel'],
        [wheelOf(TRAIN.third, M3, { spokes: 5, hub: 0.0054, bore: 0.0016 }), 'brass', { at: [0, 0, tz] }],
        [turned([[0.0044, 0], [0.0044, 0.0016], [0.003, 0.0028], [0.0016, 0.0028]], 20), 'brass', { at: [0, 0, tz - 0.001], tilt: -Math.PI / 2 }],
        [arbor(0.0012, zb - 0.002, zf + 0.002), 'steel'],
    ]);
    const escapeNode = here.moving([escape[0], escape[1], 0], [
        [pinion(TRAIN.escapePinion, M3, 0.0065, tz - 0.0032), 'steel'],
        [plate(escapeWheel(), 0.0013, { ease: 0.0001, crease: 24 }), 'brass', { at: [0, 0, ez] }],
        [turned([[0.0034, 0], [0.0034, 0.0014], [0.0024, 0.0024], [0.0014, 0.0024]], 20), 'brass', { at: [0, 0, ez - 0.0006], tilt: -Math.PI / 2 }],
        [arbor(0.001, zb - 0.002, zf + 0.002), 'steel'],
    ]);
    const anchorNode = here.moving([top[0], top[1], 0], [
        [anchor(down), 'blue', { at: [0, 0, ez] }],
        [turned([[0, 0], [0.0034, 0], [0.0034, 0.005], [0, 0.005]], 18), 'steel', { at: [0, 0, ez - 0.0025], tilt: Math.PI / 2 }],
        [arbor(0.0011, zb - 0.012, zf + 0.001), 'steel'],
        // (The crutch, that takes the pendulum along.)
        [plate([[[-0.0012, 0.002], [-0.001, -0.06], [0.001, -0.06], [0.0012, 0.002]]], 0.001), 'steel', { at: [0, 0, zb - 0.0105] }],
    ]);
    // The cock the anchor hangs from, behind; and the pendulum, half a second long: 248 mm, its bob low behind the barrel.
    const pz = zb - 0.0145, L = 0.2482;
    here.add(plate([oblong(0.02, 0.03, 0.004)], 0.004), 'brass', { at: [0, top[1] + 0.002, zb - 0.003] });
    here.add(plate([oblong(0.008, 0.013, 0.002)], 0.013), 'brass', { at: [0, top[1] + 0.012, zb - 0.0095] });
    const drop = Math.min(L, top[1] - FOOT - 0.012), bob = drop - 0.0;
    const pendulum = here.moving([0, top[1] + 0.008, pz], [
        [plate([oblong(0.0022, 0.014)], 0.0003), 'blue', { at: [0, -0.006, 0] }],
        [rod(0.0013, bob, 12), 'steel', { at: [0, -bob, 0] }],
        [turned([[0, -0.0072], [0.009, -0.0066], [0.0175, -0.0036], [0.0205, 0], [0.0175, 0.0036], [0.009, 0.0066], [0, 0.0072]], 40), 'brass', { at: [0, -bob + 0.016, 0], tilt: Math.PI / 2 }],
        [turned([[0, 0], [0.0036, 0], [0.004, 0.001], [0.0036, 0.003], [0, 0.003]], 20), 'brass', { at: [0, -bob - 0.0085, 0] }],
    ]);

    // Its dial: a silvered ring, pierced, set low before the centre, so the wheels are seen through it.
    const R = 0.052, dz = zf + 0.0075;
    const skin = face({ S: 1024, ground: '#cfcabb', ink: '#0d0c0b', at: 0.815, big: 0.25, track: 0.985, rnd, old: 0.7 });
    const band = disc(R, { hole: 0.63, sides: 96 });
    here.picture(band, skin, { position: [centre[0], centre[1], dz + 0.0007], roughness: 0.3, metallic: 0.55 });
    here.add(plate([ring(R + 0.0006, 72), ring(R * 0.63 - 0.0004, 64)], 0.0012), 'brass', { at: [centre[0], centre[1], dz] });
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; here.add(rod(0.0015, 0.0072, 12), 'brass', { at: [centre[0] + R * 0.94 * Math.cos(a), centre[1] + R * 0.94 * Math.sin(a), zf + 0.001], tilt: Math.PI / 2 }); }
    const hour = here.moving([centre[0], centre[1], dz + 0.0030], [[HANDS.moon(R * 0.66, true)[0], 'blue']]);
    const minute = here.moving([centre[0], centre[1], dz + 0.0046], [[HANDS.moon(R * 0.97, false)[0], 'blue'], [turned([[0, 0], [0.0026, 0], [0.0026, 0.0012], [0.0012, 0.0022], [0, 0.0024]], 16), 'brass', { tilt: Math.PI / 2 }]]);

    // The dome, and the velvet ring it stands in.
    here.add(turned([[0.1025, 0.031], [0.1025, 0.0335], [0.0965, 0.0335], [0.0965, 0.031]], 64), 'wool', { own: 0.02 });
    const domeLine = [[0.0995, 0.0325], [0.0995, 0.235]];
    for (let k = 1; k <= 12; k++) { const t = k / 12 * Math.PI / 2; domeLine.push([0.0995 * Math.cos(t), 0.235 + 0.0995 * Math.sin(t)]); }
    here.glass(turned(domeLine, 72));

    // How each lies to the next, so that tooth falls in gap: from the escape wheel down.
    const beats = 2 * TRAIN.escape, up = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
    const per3 = beats * TRAIN.third / TRAIN.escapePinion, per2 = per3 * TRAIN.centre / TRAIN.thirdPinion, per1 = per2 * TRAIN.great / TRAIN.centrePinion;
    const a = 0, b = meshed(a, TRAIN.escapePinion, TRAIN.third, up(escape, third));
    const c = meshed(b, TRAIN.thirdPinion, TRAIN.centre, up(third, centre)), d = meshed(c, TRAIN.centrePinion, TRAIN.great, up(centre, great));
    return works.add({
        name: 'skeleton', beat: 0.5, off: 4, hour, minute, at: here.world([0, 0.2, 0]), voice: 'skeleton', phase: 0,
        swings: [{ node: pendulum, by: 0.062 }, { node: anchorNode, by: 0.062 }],
        steps: [{ node: escapeNode, per: beats, way: -1, from: a }, { node: thirdNode, per: per3, way: 1, from: b }, { node: centreNode, per: per2, way: -1, from: c }, { node: greatNode, per: per1, way: 1, from: d }],
        train: { great, centre, third, escape, top },
    });
}
