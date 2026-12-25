// animals.js — a dog or a cat in the round (solid.js), in seven poses, and its coat painted the way it lies.
//
//   const rex = carried(beast({ kind: 'dog', pose: 'sit', look: [0.5, -0.2, 0.1] }), { turn: [-0.7, 0, 0] });
//   const s = solid(rex.parts, { at: [500, 800], scale: 420 });              // its feet at [500, 800], its shoulder 420 px up
//   paintParts(p, s, { fur: BROWN, nose: NOSE }, { light });
//   paintFur(p, s, ['fur', 'fur head'], { tones: BROWN, light, way: s.combed({ from: rex.to(rex.marks.brow) }) });
//   paintMuzzle(p, s, rex, { iris: '#6a4420', light });
//
// The ground is 0 and up is less than that; it faces us. One is about the height of its shoulder standing.
// Names: 'fur', 'fur head', 'fur ear', 'nose'.
import { ball, limb, posed, pose as going } from '/lib/paint/solid.js';
import { sizeOf } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { chance } from '/lib/draw/line.js';

const both = (make) => [-1, 1].flatMap(make), KINDS = {
    dog: { muzzle: 1, wide: 1, ears: 'drop', leg: 1, stout: 1, tail: 0.42, eyes: 1 },
    cat: { muzzle: 0.3, wide: 1.12, ears: 'prick', leg: 0.8, stout: 0.9, tail: 0.75, eyes: 1.35 },
}, add = (a, b) => a.map((v, i) => v + b[i]), POSES = ['sit', 'stand', 'walk', 'run', 'eat', 'lie', 'sleep'],
    /** For each foot, fore left and right then hind, how far forward it is and how high. */
    STEPS = { stand: [[-0.05, 0], [0.05, 0], [0.03, 0], [-0.03, 0]], eat: [[-0.04, 0], [0.08, 0], [0.03, 0], [-0.05, 0]], walk: [[0.2, 0.03], [-0.14, 0], [-0.16, 0], [0.2, 0.02]], run: [[0.5, 0.3], [0.36, 0.2], [-0.42, 0.12], [-0.28, 0.2]] };

/**
 * One animal. `kind` gives a start, and each of these may be given instead: muzzle (how long), wide (the skull), ears
 * 'drop' or 'prick', leg, stout, tail, eyes. `pose` 'sit', 'stand', 'walk', 'run', 'eat', 'lie' or 'sleep' (a cat curled up, a dog with
 * its head on its forelegs); `look` [yaw, pitch, roll] the head's own turn, which one that eats or sleeps does not follow.
 */
export function beast({ kind = 'dog', pose = 'sit', look = [0, 0, 0], ...own } = {}) {
    if (!KINDS[kind]) throw new TypeError(`no beast '${kind}'; there are ${Object.keys(KINDS).join(', ')}`);
    const { muzzle, wide, ears, leg, stout, tail, eyes } = { ...KINDS[kind], ...own }, fur = (blend = 0.06) => ({ name: 'fur', blend }), sit = pose === 'sit', L = leg, up = (y) => y * (0.35 + 0.65 * L);
    if (!POSES.includes(pose)) throw new TypeError(`a beast does not '${pose}'; it can ${POSES.join(', ')}`);
    const m = 0.06 + 0.17 * muzzle, cat = kind === 'cat', lie = pose === 'lie', sleep = pose === 'sleep', eat = pose === 'eat', dip = eat ? (cat ? 0.2 : 0.12) : 0;
    // Where the head is and how it is turned, if the pose says: down to its food, on its forelegs, or tucked in.
    const rest = eat ? [0, -0.02 - 0.92 * (0.145 + m), 0.6] : sleep ? (cat ? [0.13, -0.15, 0.33] : [0.03, -0.19, 0.5]) : null, turned = eat ? [look[0] * 0.3, 1.17, 0] : sleep ? (cat ? [-0.45, 0.3, 0.25] : [0.22, 0.06, 0.1]) : look;
    const neck = rest ? add(rest, eat ? [0, -0.05, -0.08] : cat ? [0.05, -0.02, -0.12] : [0, -0.05, -0.1]) : lie ? [0, -0.52, 0.4] : sit ? [0, up(-1.04), 0.17] : [0, up(-1.08), 0.5], body = sit ? [
        limb([[0, -0.2, -0.27, 0.19 * stout], [0, up(-0.44), -0.12, 0.2 * stout], [0, up(-0.66), 0.03, 0.185 * stout], [0, up(-0.84), 0.09, 0.14]], fur(0.1)),
        limb([[0, up(-0.8), 0.08, 0.145], [...neck, 0.11]], fur(0.08)),
        ...both((e) => limb([[e * 0.105, up(-0.6), 0.1, 0.085], [e * 0.1, up(-0.3), 0.15, 0.054], [e * 0.1, -0.06, 0.15, 0.046]], fur(0.05))), ...both((e) => limb([[e * 0.1, -0.04, 0.16, 0.045], [e * 0.102, -0.034, 0.23, 0.04]], fur(0.03))),
        ...both((e) => ball([e * 0.17, -0.21, -0.15], [0.09 * stout, 0.18, 0.21], fur(0.06))), ...both((e) => limb([[e * 0.2, -0.05, -0.1, 0.05], [e * 0.205, -0.036, 0.1, 0.04]], fur(0.03))),
        limb([[0, -0.09, -0.42, 0.055], [tail * 0.45, -0.05, -0.55, 0.05], [tail * 0.95, -0.04, -0.42, 0.036], [tail * 1.1, -0.035, -0.25, 0.02]], fur(0.04)),
    ] : sleep && cat ? [
        // Curled: the back goes round behind, the haunch comes up beside the chin, and the tail goes round before both.
        limb([[0.2, -0.17, 0.12, 0.14], [0.2, -0.18, -0.08, 0.165], [0.02, -0.19, -0.2, 0.175], [-0.18, -0.19, -0.1, 0.175], [-0.22, -0.17, 0.08, 0.16]], fur(0.05)), limb([[0.2, -0.18, 0.1, 0.13], [...neck, 0.105]], fur(0.05)),
        ball([-0.21, -0.15, 0.16], [0.12, 0.145, 0.17], fur(0.015)), limb([[-0.2, -0.04, 0.26, 0.042], [-0.05, -0.036, 0.36, 0.038]], fur(0.015)), limb([[0.24, -0.06, 0.2, 0.05], [0.14, -0.04, 0.42, 0.04], [0.02, -0.036, 0.44, 0.038]], fur(0.015)),
        limb([[-0.34, -0.06, 0, 0.05], [-0.35, -0.045, 0.26, 0.045], [-0.2, -0.04, 0.46, 0.04], [0.02, -0.036, 0.54, 0.034]], fur(0.01)),
    ] : lie || sleep ? [
        // Down on its elbows: the forelegs out before it, the haunches standing out at its sides with the feet forward.
        ball([0, -0.23, 0.22], [0.155 * stout, 0.2, 0.19], fur(0.08)), limb([[0, -0.21, 0.16, 0.16 * stout], [0, -0.19, -0.12, 0.15 * stout], [0, -0.18, -0.34, 0.15 * stout]], fur(0.08)), limb([[0, -0.27, 0.25, 0.145], [...neck, 0.115]], fur(0.08)),
        ...both((e) => limb([[e * 0.115, -0.2, 0.22, 0.075], [e * 0.135, -0.055, 0.2, 0.052], [e * 0.11, -0.045, 0.45, 0.042], [e * 0.1, -0.042, 0.66, 0.045]], fur(0.02))),
        ...both((e) => ball([e * 0.15, -0.17, -0.27], [0.085, 0.155, 0.19], fur(0.02))), ...both((e) => limb([[e * 0.2, -0.05, -0.3, 0.048], [e * 0.215, -0.04, -0.02, 0.04]], fur(0.02))),
        limb([[0, -0.1, -0.46, 0.05], [tail * 0.5, -0.05, -0.56, 0.044], [tail * 0.95, -0.04, -0.4, 0.034], [tail * 1.05, -0.03, -0.2, 0.022]], fur(0.03)),
    ] : [
        ball([0, up(-0.72) + dip, 0.27], [0.16 * stout, 0.2, 0.2], fur(0.1)), limb([[0, up(-0.76) + dip, 0.2, 0.165 * stout], [0, up(-0.77) + dip * 0.7, -0.12, 0.15 * stout], [0, up(-0.76) + dip * 0.4, -0.36, 0.145 * stout]], fur(0.1)),
        limb([[0, up(-0.82) + dip, 0.3, 0.15], [...neck, 0.122]], fur(0.09)),
        // (Each foot as far forward as its step, and off the ground when it is the one that comes forward.)
        ...both((e) => { const [s, u] = STEPS[pose][e < 0 ? 0 : 1]; return limb([[e * 0.1, up(-0.64) + dip, 0.3, 0.078], [e * 0.105, up(-0.34) + dip * 0.5 - u * 0.4, 0.29 + s * 0.5 - dip * 0.5, 0.05], [e * 0.105, -0.06 - u, 0.3 + s, 0.038], [e * 0.105, -0.034 - u, 0.37 + s, 0.04]], fur(0.05)); }),
        ...both((e) => { const [s, u] = STEPS[pose][e < 0 ? 2 : 3]; return limb([[e * 0.09, up(-0.66) + dip * 0.4, -0.36, 0.125], [e * 0.11, up(-0.42) + dip * 0.3, -0.29 + s * 0.4, 0.075], [e * 0.11, up(-0.22) - u * 0.8, -0.46 + s * 0.85, 0.042], [e * 0.11, -0.05 - u, -0.41 + s, 0.038], [e * 0.11, -0.034 - u, -0.34 + s, 0.04]], fur(0.05)); }),
        // A tail hangs from the back and comes up again at its end; one that runs has it out behind.
        limb(pose === 'run' ? [[0, up(-0.82), -0.48, 0.05], [0.02, up(-0.84), -0.48 - tail * 0.5, 0.042], [0.04, up(-0.94), -0.48 - tail, 0.024]] : [[0, up(-0.82) + dip * 0.4, -0.47, 0.05], [0.03, up(-0.6), -0.5 - tail * 0.4, 0.042], [0.06, up(-0.52), -0.5 - tail * 0.75, 0.036], [0.09, up(-0.66), -0.5 - tail, 0.024]], fur(0.05)),
    ];
    // The head by itself, about its own middle: it is turned on the neck.
    const on = (blend = 0.04) => ({ name: 'fur head', blend }), ear = { name: 'fur ear', blend: 0.02 }, skull = [
        ball([0, 0, 0], [0.118 * wide, 0.108, 0.125], on()), limb([[0, 0.035, 0.07, 0.072], [0, 0.055, 0.09 + m * 0.6, 0.056], [0, 0.058, 0.09 + m, 0.047]], on(0.05)),
        ...both((e) => ball([e * 0.062 * wide, 0.05, 0.055], [0.05, 0.05, 0.055], on(0.04))), ...both((e) => ball([e * 0.05, -0.045, 0.095], [0.032, 0.024, 0.028], on(0.03))),
        ...both((e) => ball([e * 0.024, 0.078, 0.085 + m], [0.028, 0.024, 0.032], on(0.015))),
        ...(ears === 'drop' ? both((e) => [ball([e * 0.13 * wide, 0.065, -0.005], [0.026, 0.155, 0.08], { ...ear, turn: [0.25 * e, 0.12, -0.14 * e] }), ball([e * 0.1 * wide, -0.055, -0.012], [0.042, 0.03, 0.045], ear)]) : both((e) => limb([[e * 0.075 * wide, -0.075, -0.015, 0.05], [e * 0.1 * wide, -0.15, -0.02, 0.03], [e * 0.115 * wide, -0.21, -0.025, 0.008]], ear))),
        ball([0, 0.035, 0.125 + m], [0.027, 0.02, 0.02], { name: 'nose', blend: 0.01 }),
    ];
    const at = rest ?? [0, neck[1] - 0.075, neck[2] + 0.06], turn = going({ turn: turned, to: at });
    return {
        parts: [...body, ...posed(skull, { turn: turned, to: at })],
        to: (q) => q.slice(0, 3), size: 1, kind, muzzle, eyesBig: eyes, ears,
        /** Places on it, in its unit: brow (its coat goes back from there), nose, neck and the chest it rises from, each eye, and the line of each eye when it is shut. */
        marks: { chest: sleep && cat ? [0.2, -0.18, 0.1] : lie || sleep ? [0, -0.27, 0.25] : sit ? [0, up(-0.8), 0.08] : [0, up(-0.82) + dip, 0.3], lids: [-1, 1].map((e) => [[0.036, -0.004, 0.118], [0.062, 0.006, 0.112], [0.086, -0.006, 0.092]].map(([x, y, z]) => turn([e * x * wide, y, z]))), brow: turn([0, -0.02, 0.13]), nose: turn([0, 0.035, 0.145 + m]), neck, chin: turn([0, 0.115, 0.07 + m]), lip: [-1, 0, 1].map((e) => turn([e * 0.045, 0.085 + 0.012 * Math.abs(e), 0.1 + m - 0.045 * Math.abs(e)])), eyes: [-1, 1].map((e) => turn([e * 0.058 * wide, -0.012, 0.1 + (kind === 'cat' ? 0.008 : 0)])), cheeks: [-1, 1].map((e) => turn([e * 0.045, 0.06, 0.08 + m * 0.8])) },
        away: turn([0, 0, 1]).map((v, i) => v - at[i]),
    };
}

/**
 * A coat, lock by lock, over what paintParts() has laid: dark first, light over it, each as long as `length` and lying
 * as `way` (x, y) says. `every` px apart; `marks` (x, y, tone) may give another tones for a place (a white chest, a stripe).
 */
export function paintFur(p, s, names, { tones, light = [-0.55, -0.6, 0.6], way, every = 11, size = 5, length = 26, marks = null, shadow = 0.8, seed = 1, name = 'fur', ...o } = {}) {
    const L = Math.hypot(...light), kept = s.shadow(light), spots = [], known = (Array.isArray(names) ? names : [names]).filter((n) => s.names.includes(n));
    for (const [k, n] of known.entries()) {
        const face = s.facing(n), pieces = s.outlines(n).filter((q) => Math.abs(sizeOf(q)) > 30);
        for (const q of pieces) {
            const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
            for (let j = 0; j * every < h; j++) for (let i = 0; i * every < w; i++) {
                const x = x0 + (i + chance(seed, i, j, k)) * every, y = y0 + (j + chance(seed, i, j, k + 9)) * every, f = s.on(x, y) === n ? face(x, y) : null;
                if (!f) continue;
                const d = (f[0] * light[0] + f[1] * light[1] + f[2] * light[2]) / L, t = Math.max(0, d * 0.62 + 0.38) * (1 - 0.7 * shadow * kept(x, y)) + (chance(seed, i, j, 3) - 0.5) * 0.3;
                spots.push([x, y, Math.min(4, Math.max(0, Math.floor(t * 5))), chance(seed, i, j, 4), n]);
            }
        }
    }
    const foot = Math.max(...s.outlines().flat().map((q) => q[1]));
    spots.sort((a, b) => a[2] + a[3] * 1.4 - b[2] - b[3] * 1.4);
    return p.passage(name, () => {
        for (const [x, y, t, q, n] of spots) {
            // (Short and fine on the head.)
            const fine = n === names[0] || n === 'fur' ? 1 : 0.5, a = way(x, y) + (q - 0.5) * 0.5, l = length * fine * (0.5 + 0.9 * chance(x, seed)), bend = (chance(y, seed) - 0.5) * 0.4, mid = [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], end = [mid[0] + Math.cos(a + bend) * l * 0.5, mid[1] + Math.sin(a + bend) * l * 0.5];
            // A lock may go out over the ground, but not over another part of the same animal that is nearer.
            if (s.on(...end) !== null && s.on(...end) !== n && (s.depth(...end) ?? 0) > (s.depth(x, y) ?? 0)) continue;
            // Few go out past the edge, and those thin, and none at the feet, or they are spikes and claws.
            const out = s.on(...end) === null;
            if (out && (s.on(...mid) === null || q > 0.4 || y > foot - length)) continue;
            p.brush([[x, y], mid, end], (marks?.(x, y, t) ?? tones)[t], { brush: 'round', manner: 'flick', ...o, size: size * (out ? 0.45 : (0.5 + 0.9 * q) * (0.4 + 0.6 * fine)) });
        }
    });
}

/** Eyes, nose and mouth. An eye is dark, rimmed darker, with one light in it: that light is what looks at you. */
export function paintMuzzle(p, s, a, { iris = '#5c3a1c', dark = '#17120f', shine = '#ffffff', nose = '#6d6666', light = [-0.55, -0.6, 0.6], whiskers = a.kind === 'cat' ? '#efe9dc' : null, ...o } = {}) {
    const H = a.size * s.scale, on = { brush: 'round', manner: 'dab', ...o }, at = (q) => s.place(a.to(q)).slice(0, 2), r = 0.021 * H * a.eyesBig, side = Math.sign(light[0]) || -1;
    return p.passage('its face', () => {
        for (const e of a.marks.eyes) {
            if (!s.sees(a.to(e), 0.05 * a.size)) continue;
            const [x, y] = at(e);
            // Dark lids, well past the eye, so that no light fur rings it; a dog's eye is dark in them, a cat's is its iris.
            p.brush([[x - r * 1.15, y + r * 0.2], [x, y - r * 0.1], [x + r * 1.15, y + r * 0.15]], dark, { ...on, size: r * 2.7, manner: 'press and lift' });
            p.brush([[x - r * 0.4, y], [x + r * 0.4, y]], dark, { ...on, size: r * 2.4, manner: 'draw evenly' });
            p.brush([[x, y]], a.kind === 'cat' ? iris : between([iris, dark], 0.45), { ...on, size: r * (a.kind === 'cat' ? 1.75 : 1.5) });
            if (a.kind === 'cat') p.brush([[x, y - r * 0.6], [x, y + r * 0.6]], dark, { ...on, size: r * 0.6, manner: 'press and lift' }); else p.brush([[x, y]], dark, { ...on, size: r * 1.1 });
            p.brush([[x + side * r * 0.4, y - r * 0.45]], shine, { ...on, size: Math.max(1.3, r * 0.42), load: 1.2 });
        }
        if (s.sees(a.to(a.marks.nose), 0.05 * a.size)) { const [x, y] = at(a.marks.nose); p.brush([[x + side * r * 0.5 - r * 0.4, y - r * 0.55], [x + side * r * 0.5 + r * 0.4, y - r * 0.6]], nose, { ...on, size: Math.max(1.6, r * 0.7), manner: 'press and lift' }); }
        const lip = a.marks.lip.filter((q) => s.sees(a.to(q), 0.06 * a.size)).map(at);
        if (lip.length > 1) p.brush(lip, dark, { ...on, size: Math.max(1.5, r * 0.45), manner: 'press and lift' });
        if (whiskers) for (const [i, q] of a.marks.cheeks.entries()) if (s.sees(a.to(q), 0.06 * a.size)) for (let k = 0; k < 3; k++) { const [x, y] = at(q), e = i ? 1 : -1, l = H * (0.17 + 0.06 * chance(i, k)); p.brush([[x, y + k * r * 0.4], [x + e * l * 0.5, y + (k - 1.5) * l * 0.1 - r * 0.3], [x + e * l, y + (k - 1.2) * l * 0.2]], whiskers, { ...on, brush: 'rigger', size: Math.max(1, r * 0.1), manner: 'flick' }); }
    });
}
