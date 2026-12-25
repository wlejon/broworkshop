// people.js — a character from a few words, as a figure of lib/draw that can be seen from any side.
//
//   const mia = makePerson({
//       skin: '#f0c4a0', hair: { kind: 'tail', colour: '#7a3b22' }, top: { kind: 'coat', colour: '#d9583b' },
//       legs: { colour: '#3d4a63' }, shoes: '#33272a', scarf: '#f2c14e', body: { leg: 160 },
//   });
//   mia.draw(ctx, mia.pose(controls), { x, y, scale, seed });     // controls: see pose() below
//
// Hair is 'short', 'bob', 'long', 'tail', 'bun', 'curly' or 'none'; a top 'jumper', 'coat' (long), 'shirt' or
// 'dress'; `glasses`, `beard` and `cap` are colours or left out; `ears: false` leaves those out. Lengths are the figure's own: a grown
// one is some 460 high. The left of a figure is at the viewer's right when it faces us.

import { bend, createFigure, egg } from '/lib/draw/figure.js';
import { mouthMarks } from '/lib/draw/act.js';

export const BODY = { leg: 172, torso: 138, shoulder: 50, hip: 38, head: 62, arm: 142, thick: 1 };
const INK = '#35262b', SIDES = [['L', 1], ['R', -1]];
export const HAIR = ['short', 'bob', 'long', 'tail', 'bun', 'curly', 'none'];

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** A colour with some of another in it. */
export const tint = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

// The face's marks for what an actor gives: eyes that look and shut, brows, a mouth.
function faceMarks(spec, h, mid) {
    const { skin, hair, glasses, beard, lashes, eyes = '#3a2a22' } = spec, kind = hair.kind, EYE = 25, ears = spec.ears !== false && !['bob', 'long', 'curly'].includes(kind);
    // How far round and how low the hair comes.
    const side = kind === 'bob' || kind === 'long' ? 68 : kind === 'none' ? 178 : 100, top = kind === 'none' ? -h * 1.02 : -h * 0.5;
    const line = kind === 'none' ? [[-side, mid + top], [side, mid + top]] : kind === 'bob' || kind === 'long'
        ? [[-side, mid - h * 0.12], [-52, mid - h * 0.3], [-26, mid - h * 0.42], [6, mid - h * 0.36], [34, mid - h * 0.5], [58, mid - h * 0.32], [side, mid - h * 0.1]]
        : [[-side, mid + h * 0.02], [-78, mid - h * 0.08], [-66, mid - h * 0.38], [-30, mid - h * 0.56], [8, mid - h * 0.5], [40, mid - h * 0.6], [68, mid - h * 0.36], [78, mid - h * 0.08], [side, mid + h * 0.02]];
    const area = [...line, [side - 2, mid + h * 0.45], [side * 0.92, mid + h * 0.8], [side * 0.6, mid + h * 1.03], [0, mid + h * 1.045], [-side * 0.6, mid + h * 1.03], [-side * 0.92, mid + h * 0.8], [-side + 2, mid + h * 0.45]];
    const brow = tint(hair.kind === 'none' ? '#5a4436' : hair.colour, INK, 0.45);
    return ({ face: { open = 1, look = [0, 0], brow: up = 0, tilt = 0, smile = 0.4, mouth = null, joy = 0 } = {}, hips = {}, chest = {}, head = {} } = {}) => {
        const out = [{ edge: area, fill: skin, width: 2.6 }], y = mid + h * 0.1;
        // How far the head is turned from us: near the side, the far eye and the point of the nose are only specks at its edge, and are left out.
        const all = (hips.yaw || 0) + (chest.yaw || 0) + (head.yaw || 0), turn = Math.atan2(Math.sin(all), Math.cos(all)), far = Math.abs(turn) > 0.76 ? Math.sign(turn) : 0;
        if (ears) for (const s of [-1, 1]) out.push({ dot: [s * 93, mid + h * 0.2, 9, 14], fill: skin, edgeLine: true, width: 2.4 }, { line: [[s * 90, mid + h * 0.12], [s * 95, mid + h * 0.17], [s * 92, mid + h * 0.27]], width: 1.8 });
        if (beard) {
            // Down the cheeks, with no line where it begins, and a few of its hairs.
            const half = [[84, 0.3], [70, 0.46], [52, 0.56], [30, 0.5], [0, 0.47]], low = [[80, 0.62], [70, 0.84], [48, 1.02], [18, 1.05]], at = ([a, k], s) => [s * a, mid + h * k];
            out.push({ edge: [...half.map((p) => at(p, -1)), ...half.slice(0, -1).reverse().map((p) => at(p, 1)), ...low.map((p) => at(p, 1)), ...[...low].reverse().map((p) => at(p, -1))], fill: beard, edgeLine: false });
            for (const s of [-1, 1]) for (const [a, k] of [[62, 0.62], [46, 0.72], [26, 0.86], [8, 0.92]]) out.push({ line: [at([a, k], s), at([a - 5, k + 0.1], s)], width: 1.8, color: tint(beard, '#6b5a52', 0.45) });
            out.push({ dot: [0, mid + h * 0.68, 19, 10], fill: tint(skin, '#b5654a', 0.12) });
        }
        // (In steps: a painter keeps a wash for each colour.)
        const warm = Math.round(4 * (Math.max(0, smile) * 0.5 + joy * 0.5)) / 4;
        if (warm > 0.2) for (const s of [-1, 1]) out.push({ dot: [s * 43, mid + h * 0.36, 9 + 3 * warm, 6 + 2 * warm], fill: tint(skin, '#e0604a', 0.16 + 0.2 * warm), cheat: 8 });
        for (const s of [-1, 1]) {
            if (s === far) continue;
            if (open < 0.16 || joy > 0.55) {
                // Shut, by a blink or by laughing, which pushes the lids up from below.
                const c = joy > 0.55 ? -6 : 3;
                out.push({ cheat: 9, line: [[s * EYE - 9, y + 2 - c * 0.3], [s * EYE - 4.5, y + 2 + c * 0.7], [s * EYE, y + 2 + c], [s * EYE + 4.5, y + 2 + c * 0.7], [s * EYE + 9, y + 2 - c * 0.3]], width: 3.4, taper: 0.12 });
            } else {
                const tall = 12.5 * Math.min(1.25, open);
                out.push({ cheat: 9, keep: 0.62, dot: [s * EYE, y, 9.4, tall], fill: '#fffaf0', edgeLine: true, width: 2 });
                out.push({ cheat: 9, keep: 0.62, dot: [s * EYE + look[0] * 5.2, y + look[1] * 5 + (1 - open) * 2, 5.4, Math.min(7.4, tall * 0.8)], fill: eyes });
                out.push({ cheat: 9, dot: [s * EYE + look[0] * 5.2 - 1.8, y + look[1] * 5 - 2.6, 1.7, 1.9], fill: '#ffffff' });
                out.push({ cheat: 9, line: [[s * EYE - 10, y - tall * 0.62], [s * EYE - 4, y - tall * 1.02], [s * EYE + 4, y - tall * 1.02], [s * EYE + 10 + (lashes ? s * 3 : 0), y - tall * (lashes ? 0.72 : 0.62)]], width: lashes ? 3.8 : 3 });
            }
            const b = y - h * 0.34 - up;
            out.push({ cheat: 9, line: [[s * (EYE - 11), b - tilt * 6 + 1], [s * EYE, b - 3 - tilt * 1.5], [s * (EYE + 12), b + tilt * 4 + 2]], width: 4.6, color: brow, taper: 0.3 });
        }
        if (glasses) {
            for (const s of [-1, 1]) if (s !== far) out.push({ cheat: 9, keep: 0.62, dot: [s * EYE, y, 15, 16], edgeLine: true, width: 3 });
            out.push({ line: [[-10, y - 2], [0, y - 5], [10, y - 2]], width: 3 }, { line: [[40, y - 2], [70, y - 5], [96, y - 4]], width: 3 }, { line: [[-40, y - 2], [-70, y - 5], [-96, y - 4]], width: 3 });
        }
        // From the side the head's own outline has the nose.
        if (!far) out.push({ line: [[-3, mid + h * 0.36], [2, mid + h * 0.42], [7, mid + h * 0.36]], width: 2.4 });
        out.push(...mouthMarks({ smile, mouth }, { at: [0, mid + h * (beard ? 0.67 : 0.62)], size: 14, deep: beard ? 13 : 15 }));
        // The moustache lies over the lip, and goes up with a smile.
        if (beard) for (const s of [-1, 1]) { const up = 0.03 * Math.max(0, smile); out.push({ edge: [[0, 0.47], [14, 0.44], [30, 0.49 - up], [42, 0.6 - up * 2], [28, 0.6 - up], [12, 0.58], [0, 0.56]].map(([a, k]) => [s * a, mid + h * k]), fill: tint(beard, '#ffffff', 0.3), width: 2, cheat: 5 }); }
        return out;
    };
}

/** See the head of this file. */
export function makePerson(spec = {}) {
    const look = { skin: '#efc39d', shoes: '#3a2c2c', ...spec, hair: { kind: 'short', colour: '#5b3a26', ...spec.hair }, top: { kind: 'jumper', colour: '#4c7f8c', ...spec.top }, legs: { colour: '#46506a', ...spec.legs } }, B = { ...BODY, ...spec.body };
    if (!HAIR.includes(look.hair.kind)) throw new Error(`animate: no hair "${look.hair.kind}": ${HAIR.join(', ')}`);
    const { leg, torso, shoulder, hip, head: h, arm, thick } = B, kind = look.hair.kind, mid = -h * 0.98, long = look.top.kind === 'coat' || look.top.kind === 'dress', neck = -torso;
    const joints = {
        hips: { at: [0, -leg, 0] }, hem: { of: 'hips', at: [0, -8, 0] }, chest: { of: 'hips', at: [0, -8, 0] },
        head: { of: 'chest', at: [0, neck - 2, 2] }, mane: { of: 'head', at: [0, mid - h * 0.2, -4] },
    };
    const side = (z) => (z > -14 ? 2 : -2), top = look.top.colour, dark = tint(top, '#2a1c2c', 0.22), hairLine = tint(look.hair.colour, '#1c1216', 0.35);
    const parts = [];
    for (const [k, s] of SIDES) parts.push(
        { name: 'leg' + k, on: 'hips', fill: look.legs.colour, round: 6, layer: (z) => -3 + z * 0.001 },
        { name: 'shoe' + k, on: 'hips', fill: look.shoes, round: 5, layer: (z) => -2.9 + z * 0.001 },
        { name: 'arm' + k, on: 'chest', fill: top, round: 6, layer: side, open: [[s * shoulder * 0.62, neck + 24, 0, 25 * thick]] },
        { name: 'hand' + k, on: 'chest', fill: look.skin, round: 5, layer: (z) => side(z) + 0.1 },
        { name: 'finger' + k, on: 'chest', fill: look.skin, round: 3, layer: (z) => side(z) + 0.05 });
    if (long) parts.push({
        name: 'skirt', on: 'hem', layer: -1, fill: top,
        // Sitting, it lies on the thighs, and hangs no lower than they are.
        rings: ({ flare = 0, sit = 0 }) => [[-6, hip * thick, 28 * thick], [34 - 14 * sit, (hip + 9) * thick, (34 + 16 * sit) * thick], [leg * (0.36 - 0.16 * sit), (hip + 18 + 5 * flare) * thick, (42 + 5 * flare + 20 * sit) * thick], [leg * (0.56 - 0.27 * sit), (hip + 23 + 12 * flare) * thick, (48 + 12 * flare + 14 * sit) * thick]],
        marks: look.top.kind === 'coat' ? [{ line: [[2, 0], [1, leg * 0.3], [0, leg * 0.55]], width: 3 }] : [{ line: [[-40, 26], [-36, leg * 0.5]], width: 2 }, { line: [[30, 20], [34, leg * 0.48]], width: 2 }],
    });
    const w = shoulder * thick, body = [[neck - 1, 15, 13], [neck + 8, w * 0.52, 20], [neck + 24, w * 0.86, 27 * thick], [neck * 0.55, w * 0.9, 32 * thick], [neck * 0.16, hip * 1.02 * thick, 30 * thick], [14, hip * 1.06 * thick, 30 * thick]];
    const marks = [];
    if (look.top.kind === 'coat') marks.push({ line: [[2, neck + 18], [2, 10]], width: 3 }, ...[0.72, 0.46, 0.2].map((k) => ({ dot: [11, neck * k, 3.6, 3.6], fill: tint(top, '#fff4dc', 0.7), edgeLine: true, width: 1.6 })), { edge: [[26, neck * 0.3], [62, neck * 0.34], [62, neck * 0.05], [26, neck * 0.02]], fill: dark, width: 2.4 }, { edge: [[-62, neck * 0.34], [-26, neck * 0.3], [-26, neck * 0.02], [-62, neck * 0.05]], fill: dark, width: 2.4 });
    if (look.top.kind === 'shirt') marks.push({ edge: [[-34, neck + 7], [0, neck + 34], [-6, neck + 40], [-42, neck + 22]], fill: '#fffaf0', width: 2 }, { edge: [[0, neck + 34], [34, neck + 7], [42, neck + 22], [6, neck + 40]], fill: '#fffaf0', width: 2 }, { line: [[0, neck + 38], [0, 8]], width: 2 });
    if (look.top.kind === 'jumper') marks.push(...[-0.02, 0.05].map((k) => ({ line: Array.from({ length: 25 }, (_, i) => [i * 15 - 180, neck * k]), width: 2, color: dark })), ...(look.top.stripe ? [0.7, 0.5, 0.3].map((k) => ({ edge: [...Array.from({ length: 25 }, (_, i) => [i * 14.9 - 179, neck * k]), ...Array.from({ length: 25 }, (_, i) => [179 - i * 14.9, neck * k + 12])], fill: look.top.stripe, edgeLine: false })) : []));
    parts.push({ name: 'torso', on: 'chest', layer: 0, fill: top, rings: body, marks }, { name: 'neck', on: 'chest', layer: 0.5, fill: tint(look.skin, '#b5653f', 0.18), limb: [[0, neck + 8, 0, 14], [0, neck - 16, 2, 13]], edgeLine: false });
    if (kind === 'long' || kind === 'curly') {
        const curly = kind === 'curly', end = curly ? h * 1.05 : h * 1.75;
        parts.push({ name: 'mane', on: 'mane', layer: (_z, facing) => (facing > -0.15 ? -0.5 : 3.5), fill: look.hair.colour, rings: curly ? egg(h * 0.25, h * 1.3, h * 1.05, h * 1.15) : [[-h * 0.7, h * 0.5, h * 0.5], [-h * 0.2, h * 1.02, h * 0.9], [h * 0.7, h * 1.08, h * 0.8], [end * 0.85, h * 0.95, h * 0.62], [end, h * 0.6, h * 0.4]], marks: curly ? [] : [[-150, 0.2], [170, 0], [135, 0.25], [70, 0.4], [-75, 0.4]].map(([a, k]) => ({ line: [[a, h * k], [a + 4, end * 0.7]], width: 2, color: hairLine })) });
    }
    if (kind === 'tail') parts.push({ name: 'tail', on: 'head', layer: (_z, facing) => (facing > 0 ? -0.6 : 3.6), fill: look.hair.colour, round: 6 });
    if (kind === 'bun') parts.push({ name: 'bun', on: 'mane', layer: (_z, facing) => (facing > -0.4 ? 2.8 : 3.6), fill: look.hair.colour, z: -h * 0.6, rings: egg(-h * 0.72, h * 0.42, h * 0.36, h * 0.42, { z: -h * 0.4 }) });
    const grow = kind === 'none' ? 0 : 3;
    parts.push({
        name: 'head', on: 'head', layer: 3, fill: kind === 'none' ? look.skin : look.hair.colour, rings: egg(mid, h + grow, h * 1.06 + grow * 0.5, h * 0.98 + grow, { foot: 0.84 }),
        bumps: [{ lon: 0, y: mid + h * 0.3, out: h * 0.17, wide: 13, tall: h * 0.13 }, ...(kind === 'bob' || kind === 'long' || look.ears === false ? [] : [1, -1].map((s) => ({ lon: s * 92, y: mid + h * 0.2, out: h * 0.17, wide: 9, tall: h * 0.19 })))],
        marks: faceMarks(look, h, mid),
    });
    if (look.cap) parts.push({ name: 'cap', on: 'head', layer: 3.4, fill: look.cap, rings: [[mid - h * 1.2, 4, 4], [mid - h * 1.14, h * 0.55, h * 0.55], [mid - h * 0.86, h * 0.95, h * 0.95], [mid - h * 0.5, h * 1.09, h * 1.07], [mid - h * 0.4, h * 1.09, h * 1.07]], marks: [{ line: Array.from({ length: 19 }, (_, i) => [i * 20 - 180, mid - h * 0.56]), width: 2.4 }] });
    if (look.scarf) parts.push({ name: 'scarfEnd', on: 'chest', layer: (z) => (z > -10 ? 1.5 : -0.4), fill: look.scarf, round: 4 }, { name: 'scarf', on: 'chest', layer: 1.6, fill: look.scarf, rings: [[neck - 15, 20, 19], [neck - 6, 29, 27], [neck + 6, 32, 30], [neck + 15, 25, 25]], marks: [{ line: [[-60, neck - 2], [0, neck + 5], [60, neck - 1]], width: 2 }] });
    const figure = createFigure({ joints, parts, ink: INK, width: 3.6 });

    // From a place in a joint, and a way in it, as the figure has them.
    const on = (pose, joint, p) => figure.where(pose, joint, p), way = (pose, joint, v) => { const a = on(pose, joint, [0, 0, 0]), b = on(pose, joint, v); return b.map((x, e) => x - a[e]); };
    const reach = (a, b, most) => { const d = b.map((v, e) => v - a[e]), l = Math.hypot(...d); return l <= most ? b : a.map((v, e) => v + d[e] * most / l); };

    /**
     * The joints alone, for what hangs from them: { yaw, hips, chest, head } each as lib/draw has them, `yaw` for all.
     */
    function stand({ yaw = 0, hips = {}, chest = {}, head = {} }) {
        return { hips: { ...hips, yaw: yaw + (hips.yaw || 0) }, chest: { ...chest }, head: { ...head } };
    }

    /**
     * A pose for draw(). `feet.L` is { at, yaw, toe } as gait.js gives it; `hands.L` { at: [out, down, before], bend, flat, point }
     * from the shoulder, as the chest stands; `shrug` lifts the shoulders; `hang` has the lag of `hem` and `mane` and the
     * points of `tail` and `scarf` (follow.js), from the figure's own place.
     */
    function pose({ feet = {}, hands = {}, face = {}, shrug = 0, sit = 0, hang = {}, layers = {}, ...stands }) {
        const p = stand(stands), limbs = {}, yaw = p.hips.yaw, turn = ([x, , z]) => [x * Math.cos(yaw) - z * Math.sin(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)];
        for (const [name, by, most] of [['hem', 1 / 70, 0.42], ['mane', 1 / 110, 0.3]]) {
            // What hangs goes where its weight still is.
            const [x, z] = hang[name] ? turn(hang[name]) : [0, 0], cut = (v) => Math.max(-most, Math.min(most, v));
            p[name] = { roll: cut(-x * by), pitch: cut(-z * by) - (name === 'mane' ? 0.6 * (p.head.pitch || 0) + 0.6 * (p.chest.pitch || 0) : 0) };
        }
        p.flare = hang.hem ? Math.min(1, Math.hypot(...turn(hang.hem)) / 40) : 0;
        for (const [k, s] of SIDES) {
            const f = feet[k] || { at: [s * 21 * Math.cos(yaw), 0, -s * 21 * Math.sin(yaw)], yaw: yaw + s * 0.22, toe: 0 }, socket = on(p, 'hips', [s * hip * 0.46, 4, 0]);
            const to = [Math.sin(f.yaw), 0, Math.cos(f.yaw)], up = Math.sin(f.toe) * 26, ankle = [f.at[0], f.at[1] - 17 - Math.max(0, -up), f.at[2]];
            const knee = bend(socket, ankle, [to[0], -0.15, to[2]], leg - 10);
            limbs['leg' + k] = [[...socket, 20 * thick], [...knee, 16 * thick], [...ankle, 12.5 * thick]];
            limbs['shoe' + k] = [[ankle[0] - to[0] * 5, f.at[1] - 11 - Math.max(0, -up), ankle[2] - to[2] * 5, 11.5], [ankle[0] + to[0] * 24, f.at[1] - 9 - Math.max(0, up), ankle[2] + to[2] * 24, 9.5]];
            const hand = hands[k] || {}, [out, low, before] = hand.at || [12, 122, 10], x0 = s * w * 0.8, y0 = neck + 25 - 11 * shrug;
            const a = on(p, 'chest', [x0, y0, 0]), wrist = reach(a, on(p, 'chest', [x0 + s * out, y0 + low, before]), arm * 0.985), elbow = bend(a, wrist, way(p, 'chest', hand.bend ? [s * hand.bend[0], hand.bend[1], hand.bend[2]] : [s * 0.55, 0.5, -0.8]), arm);
            const d = wrist.map((v, e) => v - elbow[e]), l = Math.hypot(...d) || 1, along = d.map((v) => v / l), flat = hand.flat ? way(p, 'chest', [s * hand.flat[0], hand.flat[1], hand.flat[2]]) : along, m = Math.hypot(...flat) || 1, u = flat.map((v) => v / m);
            limbs['arm' + k] = [[...a, 18 * thick], [...elbow, 14.5 * thick], [...wrist, 12 * thick]];
            const palm = wrist.map((v, e) => v + u[e] * 13);
            limbs['hand' + k] = [[...wrist, 8], [...palm, hand.point ? 10.5 : 11]];
            // One finger out, as long again as the fist and half as thick, or the thumb beside the hand.
            const thumb = way(p, 'chest', [-s, -0.35, 0.5]);
            limbs['finger' + k] = hand.point ? [[...palm, 5.6], ...[[1, 5.4], [2.2, 4.9], [3.4, 4.1]].map(([n, r]) => [...palm.map((v, e) => v + u[e] * 11 * n), r])] : [[...palm, 5.5], [...palm.map((v, e) => v + thumb[e] * 11 + u[e] * 5), 4.6]];
        }
        if (hang.tail) limbs.tail = hang.tail.map((q, i, all) => [...q, h * (0.16 + 0.15 * Math.sin(Math.PI * (i + 0.8) / (all.length + 0.4)))]);
        if (hang.scarf) limbs.scarfEnd = hang.scarf.map((q, i) => [...q, 10 + i * 0.8]);
        return { ...p, face, sit, limbs, layers };
    }

    return {
        spec: look, body: B, figure, pose, stand,
        /** How high the eyes and the top are above the ground, standing. */
        eyes: leg + 8 + torso + h * 0.9, tall: leg + 8 + torso + h * 2.1,
        /** Where what trails is fastened, for a pose of stand(). */
        ties: {
            hem: (p) => on(p, 'hips', [0, leg * 0.4, 0]), mane: (p) => on(p, 'head', [0, mid + h, -h * 0.6]),
            ...(kind === 'tail' ? { tail: (p) => on(p, 'head', [0, mid - h * 0.45, -h * 0.95]) } : {}), ...(look.scarf ? { scarf: (p) => on(p, 'chest', [-14, neck + 6, 27]) } : {}),
        },
        /** The way out behind the head, for a tail to begin. */
        behind: (p) => way(p, 'head', [0, 0.75, -0.65]),
        draw: (ctx, p, where) => figure.draw(ctx, p, where),
    };
}
