// beast.js — a four-legged animal from its proportions: its frame
// (lib/nature/beast.js), its flesh (bro.creature.flesh), and the colours of its
// coat by the part of it they are on. What is asked for is plain data in a
// recipe; frameOf and the rest are worked out from it where it is drawn.
// It stands as they all do: its way +z, its feet on y 0, metres.
import { Beast, frameOf } from "/lib/nature/beast.js";
import { facedHead, fleshOf } from "/lib/nature/anatomy.js";
import { jawsOf, likeScaled, scaled, spinesOf } from "/app/make/scales.js";
import { flapDrawn, maneDrawn, tuskDrawn } from "/app/make/trims.js";
import { KINDS, TOLD_WINGS, WINGS } from "/app/make/wings.js";
import { WORN, wears } from "/app/make/worn.js";

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const hash = (a, b, c) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

/** The places of it that can have a colour of their own. */
const PLACES = ['belly', 'back', 'legs', 'feet', 'face', 'muzzle', 'nose', 'ears', 'tail', 'tailTip', 'throat', 'mane', 'faceStripes', 'horns', 'tusks'];
/** What may be told of it: [least, most] of a number; or of an object's, by name. */
export const TOLD = {
    high: [0.06, 4], long: [0.06, 8], leg: [0.2, 0.75], stout: [0.5, 2], hair: [0, 0.3], spines: [0, 3],
    neck: { long: [0, 3], up: [-0.3, 1] }, head: { long: [0.02, 2], wide: [0.5, 1.8], muzzle: [0, 1] },
    ears: { long: [0, 2], wide: [0.2, 1.5], point: [0, 1], out: [0, 1], hang: [0, 1] }, tail: { long: [0, 8], thick: [0.002, 1], up: [-1, 1], bushy: [0, 1] },
    horns: { long: [0.01, 2], thick: [0.002, 0.3], out: [-0.5, 1], back: [-1, 1] },
    trunk: { long: [0.05, 4], thick: [0.01, 0.6] }, tusks: { long: [0.01, 4], thick: [0.002, 0.3], up: [0, 1] }, mane: { long: [0.01, 0.6], full: [0, 1] }, eyes: { size: [0.002, 3] },
};

/** `o`, what kit.beast was given, checked: all that is wrong with it said in words, by `want` (kit.js). */
export function wantBeast(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`beast: give its proportions in an object, not ${say(o)}`);
    if (o.scaled) o = likeScaled(o);
    const told = {}, wrong = [], each = (check, or) => { try { return check(); } catch (e) { wrong.push(e.message); return or; } }, known = [...Object.keys(TOLD), 'feet', 'tint', 'colors', 'spots', 'bands', 'wings', 'scaled', 'skin'];
    for (const k of Object.keys(o)) if (!known.includes(k)) wrong.push(`beast has no option ${k}; it has ${known.join(', ')}`);
    const group = (v, of, what, more = []) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`beast's ${what} must be { ${Object.keys(of).concat(more).join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!(k in of) && !more.includes(k)) wrong.push(`beast's ${what} has no ${k}; it has ${Object.keys(of).concat(more).join(', ')}`);
        return Object.fromEntries(Object.keys(v).filter((k) => k in of).map((k) => [k, each(() => want.number(v[k], `beast's ${what}'s ${k}`, ...of[k]), of[k][0])]));
    };
    for (const [k, of] of Object.entries(TOLD)) {
        if (o[k] === undefined || o[k] === null) continue;
        told[k] = each(() => (Array.isArray(of) ? want.number(o[k], `beast's ${k}`, ...of) : group(o[k], of, k, k === 'eyes' ? ['color', 'glow'] : [])), {});
    }
    if (o.high === undefined) wrong.push('beast: say how high it is at its shoulder: { high: 0.3, ... }');
    for (const k of ['color', 'glow']) if (o.eyes?.[k]) told.eyes[k] = each(() => want[k === 'glow' ? 'light' : 'color'](o.eyes[k], `beast's eyes' ${k}`));
    if (o.feet !== undefined && !['paws', 'hooves'].includes(o.feet)) wrong.push(`beast's feet are 'paws' or 'hooves', not ${say(o.feet)}`);
    told.feet = o.feet ?? 'paws';
    if (o.skin !== undefined && !Object.hasOwn(WORN, o.skin)) wrong.push(`beast's skin is ${Object.keys(WORN).map((k) => `'${k}'`).join(' or ')}, not ${say(o.skin)}`);
    if (o.scaled) { told.scaled = true; told.spines ??= 1; }
    told.tint = each(() => want.color(o.tint ?? [0.44, 0.35, 0.28], "beast's tint"));
    told.colors = {};
    // (Told of its hooves it is its feet that are meant, and its eyes have their own place.)
    const { hooves, eyes, wings: webs, ...colors } = o.colors ?? {};
    if (webs && o.wings) o = { ...o, wings: { tint: webs, ...o.wings } };
    if (hooves) colors.feet ??= hooves;
    if (eyes) (told.eyes ??= {}).color ??= each(() => want.color(eyes, "beast's eyes' color"));
    for (const [k, v] of Object.entries(colors)) {
        if (!PLACES.includes(k)) { wrong.push(`beast's colors has no ${k}; it has ${PLACES.join(', ')}`); continue; }
        told.colors[k] = each(() => want.color(v, `beast's ${k}'s color`));
    }
    for (const k of ['spots', 'bands']) if (o[k]) told[k] = { tint: want.color(o[k].tint, `beast's ${k}'s tint`), size: want.number(o[k].size ?? 0.05, `beast's ${k}'s size`, 0.004, 1) };
    if (o.wings) each(() => {
        const w = group(o.wings, TOLD_WINGS, 'wings', ['kind', 'tint', 'tips']), kind = o.wings.kind ?? 'skin';
        if (!KINDS.includes(kind)) throw new TypeError(`beast's wings' kind is ${KINDS.map((k) => `'${k}'`).join(' or ')}, not ${say(kind)}`);
        // (Their colours as they were told: they are made by the kit's own makers, which take them so.)
        for (const k of ['tint', 'tips']) if (o.wings[k]) want.color(o.wings[k], `beast's wings' ${k}`);
        told.wings = { kind, span: w.span ?? 2.6 * (told.long ?? 1.25 * told.high), wide: w.wide ?? (kind === 'skin' ? 0.55 : 0.4), tint: o.wings.tint ?? o.tint ?? [0.44, 0.35, 0.28], ...(o.wings.tips ? { tips: o.wings.tips } : {}) };
    });
    if (wrong.length) throw new TypeError(wrong.join('; and '));
    // (What the skin cannot be, another shape or mane, has the body made for it.)
    const coat = o.skin ? wears(told, wantBeast(WORN[o.skin].like, want, say)) : null;
    if (coat) told.skin = { name: o.skin, coat };
    return told;
}

/** Where it sees from, [x, y, z] as it measures: between its eyes. */
export const beastEye = (b) => [0, ...measures(b).eye.slice(1)];

/** Its measures, what it was not told filled in from its height. */
function measures(b) {
    const H = b.high, B = H * (b.leg ?? 0.5), D = H - B, L = b.long ?? 1.25 * H, stout = b.stout ?? 1, hoofed = b.feet === 'hooves';
    const hw = 0.42 * D * stout, up = mix(0.08, 1.15, b.neck?.up ?? 0.4), N = Math.max(0.1 * H, b.neck?.long ?? 0.25 * H), HL = b.head?.long ?? 0.32 * H;
    // (`flat`: how much of a cat's face it has, round, its eyes to the front and its nose close under them.)
    const muzzle = b.head?.muzzle ?? 0.5, flat = Math.max(0, 1 - muzzle / 0.45), deep = HL * (0.66 - 0.2 * muzzle + 0.2 * flat), wide = 0.5 * deep * (b.head?.wide ?? 1);
    const root = [0, H - 0.34 * D, 0.42 * L], along = (t) => [0, root[1] + t * N * Math.sin(up), root[2] + t * N * Math.cos(up)], poll = along(1);
    // (Its face slopes down from its brow, the more the higher it carries its neck.)
    const slope = 0.28 + 0.3 * up + 0.3 * flat, dir = [-Math.sin(slope), Math.cos(slope)], brow = [poll[1] + 0.45 * deep, poll[2] - 0.02 * HL], nose = [brow[0] + HL * dir[0], brow[1] + HL * dir[1]];
    const at = (t, s, x = 0) => [x, brow[0] + HL * t * dir[0] - s * dir[1], brow[1] + HL * t * dir[1] + s * dir[0]];
    // (Its eyes are told in metres, or, being more than any eye is, as times the usual.)
    return { H, B, D, L, hw, N, up, HL, muzzle, flat, deep, wide, along, poll, brow, nose, at, hoofed, thick: 0.40 * hw * (hoofed ? 0.82 : 1.06), eyeR: Math.min(b.eyes?.size < 0.2 ? b.eyes.size : (b.eyes?.size ?? 1) * (0.055 + 0.03 * flat) * HL, 0.11 * HL), eye: at(0.3 + 0.16 * flat, (0.2 - 0.21 * flat) * deep, (0.82 - 0.2 * flat) * wide) };
}

/** Its tail's radius at its root, however thick it was told: no more than its rump carries. */
const tailThick = (b, { H, D }) => Math.min(b.tail?.thick ?? Math.max(0.1 * (b.tail?.long ?? 0.3 * H), 0.08 * D), 0.3 * D);

/** Its frame, as lib/nature/beast.js has one, its proportions `b` (wantBeast's). */
export function beastFrame(b) {
    const { H, B, D, L, hw, N, up, along, poll, at, hoofed, deep, wide, nose } = measures(b), w = 0.6 * hw;
    const tl = b.tail?.long ?? 0.3 * H, ta = 1.35 * (b.tail?.up ?? -0.5), tail = (t) => [0, H - 0.2 * D + t * tl * Math.sin(ta), -0.5 * L - t * tl * Math.cos(ta)], f = 0.29 * L, h = -0.33 * L;
    // (Its neck let down till its lips are at the ground, as far as it reaches.)
    const reach = Math.hypot(nose[0] - along(0)[1], nose[1] - along(0)[2]), now = Math.atan2(nose[0] - along(0)[1], nose[1] - along(0)[2]), low = Math.asin(Math.max(-0.97, Math.min(0.97, (0.02 * H + (b.trunk ? 0.75 * trunkOf(b, measures(b)).long : 0) - along(0)[1]) / reach))), turn = Math.min(2.2, Math.max(0, now - low));
    return frameOf({
        spine: [
            ['pelvis', [0, H - 0.26 * D, -0.3 * L], -1], ['loin', [0, H - 0.22 * D, -0.04 * L], 0], ['chest', [0, H - 0.22 * D, 0.2 * L], 1],
            ['neck0', along(0), 2], ['neck1', along(0.36), 3], ['neck2', along(0.7), 4], ['head', poll, 5],
            ['ear+', at(-0.02, 0.06 * deep, 0.62 * wide), 6], ['ear-', at(-0.02, 0.06 * deep, -0.62 * wide), 6],
            ['tail', tail(0), 0], ['tail1', tail(0.36), 9], ['tail2', tail(0.7), 10],
        ],
        fore: hoofed ? [[w, B + 0.42 * D, f], [w, 1.02 * B, f - 0.12 * B], [w, 0.53 * B, f - 0.06 * B], [w, 0.15 * B, f - 0.09 * B], [w, 0, f + 0.03 * B]]
            : [[w, B + 0.42 * D, f], [w, 0.98 * B, f - 0.24 * B], [w, 0.24 * B, f - 0.1 * B], [w, 0.08 * B, f + 0.1 * B], [w, 0, f + 0.28 * B]],
        hind: hoofed ? [[w, B + 0.6 * D, h], [w, 1.04 * B, h + 0.26 * B], [w, 0.5 * B, h - 0.24 * B], [w, 0.15 * B, h - 0.18 * B], [w, 0, h - 0.05 * B]]
            : [[w, B + 0.6 * D, h], [w, 1.0 * B, h + 0.32 * B], [w, 0.27 * B, h - 0.24 * B], [w, 0.08 * B, h - 0.04 * B], [w, 0, h + 0.16 * B]],
        neck: { up: [0, 0, 0, 0], down: [0.62 * turn, 0.26 * turn, 0.12 * turn, -0.25 * turn + 0.1] },
        stride: Math.max(0.12, 0.95 * (B + 0.6 * D)) * (N > 0 ? 1 : 1),
        swish: [-0.15, 0.4, 0],
        tail: { tip: tail(1), stiffness: 80, damping: 7 },
        run: { back: hoofed ? 3.5 : 5.5 },
        amble: hoofed ? 1 : 1.25,
        // (The stouter and the lower its legs, the more it rolls along.)
        gaits: hoofed ? {} : { walk: { lift: 0.09 } },
    });
}

/** The parts of its flesh, on its frame. */
export function beastParts(b, frame) {
    const m = measures(b), { H, B, D, L, hw, N, along, deep, wide, HL, muzzle, flat, at, thick: T, hoofed } = m, body = fleshOf(frame), { parts, add, both } = body;
    const bone = (z) => (z < -0.18 * L ? 'pelvis' : z < 0.08 * L ? 'loin' : 'chest'), sag = 0.12 * D * Math.max(0, (b.stout ?? 1) - 1);
    body.loft([
        { z: -0.53 * L, top: H - 0.2 * D, bottom: B + 0.42 * D, hw: 0.42 * hw },
        { z: -0.43 * L, top: H - 0.07 * D, bottom: B + 0.2 * D, hw: 0.82 * hw },
        { z: -0.22 * L, top: H - 0.035 * D, bottom: B + 0.07 * D - sag, hw, widest: 0.46 },
        { z: 0.04 * L, top: H - 0.045 * D, bottom: B - sag, hw: 1.02 * hw, widest: 0.43 },
        { z: 0.27 * L, top: H, bottom: B + 0.02 * D, hw: 0.95 * hw, widest: 0.46 },
        { z: 0.41 * L, top: H - 0.06 * D, bottom: B + 0.15 * D, hw: 0.74 * hw, widest: 0.5 },
        { z: 0.5 * L, top: H - 0.2 * D, bottom: B + 0.34 * D, hw: 0.48 * hw },
    ].map((s) => ({ ...s, bone: bone(s.z) })), { melt: 0.07 * D });
    both((s, p) => {
        add('chest', p([0.5 * hw, H - 0.16 * D, 0.24 * L]), p([0.72 * hw, B + 0.4 * D, 0.31 * L]), 0.22 * D, 0.2 * D, { flat: 0.6, melt: 0.08 * D });
        add('pelvis', p([0.5 * hw, H - 0.26 * D, -0.3 * L]), p([0.66 * hw, B + 0.42 * D, -0.37 * L]), 0.24 * D, 0.2 * D, { flat: 0.65, melt: 0.08 * D });
    });
    // Its neck, from between its shoulders to the back of its head.
    const back = 0.42 * deep, from = Math.max(0.34 * D, back);
    body.loft([
        { at: [0, along(0)[1] - 0.02 * D, along(0)[2] - 0.12 * L], r: from, hw: Math.min(0.72 * hw, 0.95 * from), bone: 'chest' },
        { at: along(0.15), r: mix(from, back, 0.35), hw: 0.82 * mix(from, back, 0.35), bone: 'neck0' },
        { at: along(0.55), r: mix(from, back, 0.75), hw: 0.8 * mix(from, back, 0.75), bone: 'neck1' },
        { at: along(1), r: back, hw: 0.84 * back, bone: 'neck2' },
    ], { melt: 0.06 * D });
    // Its head: its skull broad, its face narrowing to its muzzle.
    facedHead(body, {
        brow: m.brow, nose: m.nose, eye: m.eye, eyeR: m.eyeR, square: hoofed ? 0.35 : 0.2, melt: 0.09 * deep,
        sections: [[-0.14, 0.7 * deep, 0.72 * wide], [0.06, 0.96 * deep, wide], [0.28, 0.92 * deep, 0.95 * wide], [0.52, (mix(0.72, 0.6, muzzle) - 0.04 * flat) * deep, (mix(0.7, 0.56, muzzle) - 0.08 * flat) * wide],
            [0.8 - 0.1 * flat, (mix(0.56, 0.44, muzzle) - 0.08 * flat) * deep, (mix(0.54, 0.42, muzzle) - 0.1 * flat) * wide], [0.98 - 0.16 * flat, (mix(0.44, 0.32, muzzle) - 0.1 * flat) * deep, (mix(0.42, 0.34, muzzle) - 0.12 * flat) * wide]],
        jowl: { t: 0.12, s: 0.5 * deep / HL, r: 0.34 * deep, hw: 0.62 * wide },
    });
    if (b.scaled) jawsOf(body, m);
    const el = b.ears?.long ?? 0.28 * HL;
    if (el > 0 && !b.ears?.hang) both((s, p) => {
        const name = s > 0 ? 'ear+' : 'ear-', out = b.ears?.out ?? 0.35, r = 0.34 * el * (b.ears?.wide ?? 1), sharp = b.ears?.point ?? 0.5;
        const root = at(-0.02, 0.1 * deep, 0.6 * wide), tip = [root[0] + el * Math.sin(1.4 * out), root[1] + el * Math.cos(1.4 * out), root[2] - 0.12 * el], on = (t) => root.map((v, i) => mix(v, tip[i], t)), front = (q, d) => [q[0], q[1], q[2] + d];
        const thin = { flat: 1.9, melt: 0.06 * deep };
        add(name, p(on(-0.1)), p(on(0.45)), 0.62 * r, r * 0.62, thin);
        add(name, p(on(0.45)), p(on(0.95)), 0.62 * r, r * mix(0.5, 0.12, sharp), thin);
        add(name, p(front(on(0.25), 0.5 * r)), p(front(on(0.78), 0.42 * r)), 0.42 * r, 0.42 * r * (1 - 0.7 * sharp), { flat: 1.7, melt: 0.1 * r, cut: true });
    });
    if (b.horns) both((s, p) => {
        const { thick, on } = hornOf(b, m);
        for (let k = 0; k < 6; k++) add('head', p(on(k / 6)), p(on((k + 1) / 6)), thick * (1 - 0.86 * k / 6), thick * (1 - 0.86 * (k + 1) / 6), { melt: 0.2 * thick });
    });
    if (b.trunk) {
        const { thick, on } = trunkOf(b, m), n = on.length - 1, r = (k) => thick * (1 - 0.66 * (k / n) ** 0.8);
        for (let k = 0; k < n; k++) add('head', on[k], on[k + 1], r(k), r(k + 1), { melt: (k ? 0.3 : 0.9) * thick });
    }
    const tl = b.tail?.long ?? 0.3 * H;
    if (tl > 0.01) {
        const tr = tailThick(b, m), bush = b.tail?.bushy ?? 0, names = ['tail', 'tail1', 'tail2'], A = frame.at, of = frame.of, pts = [...names.map((n) => A[of[n]]), frame.tail.tip];
        const r = [mix(1, 0.7, bush), mix(0.8, 1.3, bush), mix(0.6, 1.4, bush), mix(0.3, 0.45, bush)].map((v) => v * tr);
        names.forEach((n, k) => add(n, pts[k], pts[k + 1], r[k], r[k + 1], { melt: 0.4 * tr }));
        add('pelvis', [0, pts[0][1] - 0.02 * D, pts[0][2] + 0.1 * L], pts[0], Math.max(tr, 0.12 * D), tr, { melt: 0.06 * D });
    }
    for (const { at: [a, e, c, d, f], bone: first, fore, side } of frame.legs) {
        const inn = (p, by) => [p[0] - side * by, p[1], p[2]];
        if (fore) {
            add(first, inn(a, 0.1 * hw), e, 1.35 * T, 1.0 * T, { flat: 0.72, melt: 0.05 * D });
        } else {
            add(first, inn(a, 0.12 * hw), [e[0], e[1] - 0.02 * B, e[2] - 0.1 * B], 2.0 * T, 1.15 * T, { flat: 0.6, melt: 0.06 * D });
        }
        add(first + 1, fore ? e : [e[0], e[1], e[2] - 0.08 * B], [c[0], c[1] + 0.03 * B, c[2]], fore ? 1.0 * T : 1.1 * T, 0.56 * T, { mid: 0.9 * T, flat: 0.78, melt: 0.3 * T });
        add(first + 1, c, c, 0.6 * T, 0.6 * T, { melt: 0.2 * T });
        if (hoofed) {
            add(first + 2, c, d, 0.5 * T, 0.44 * T, { flat: 0.9, melt: 0.15 * T });
            add(first + 2, d, d, 0.56 * T, 0.56 * T, { melt: 0.15 * T });
            add(first + 3, d, [f[0], 0.07 * B, f[2] - 0.02 * B], 0.46 * T, 0.5 * T, { melt: 0.15 * T });
            add(first + 3, [f[0], 0.075 * B, f[2] - 0.02 * B], [f[0], -0.01 * B, f[2]], 0.52 * T, 0.66 * T, { melt: 0.06 * T });
        } else {
            const low = Math.max(0.34 * T, 0.03 * B);
            add(first + 2, c, [d[0], Math.max(d[1], low), d[2]], 0.56 * T, 0.6 * T, { flat: 1.1, melt: 0.2 * T });
            add(first + 3, [d[0], Math.max(0.85 * low, d[1] * 0.7), d[2]], [f[0], 0.9 * low, f[2] - 0.5 * T], 0.62 * T, 0.5 * T, { flat: 1.35, down: 0.75, melt: 0.2 * T });
            for (const u of [-1.5, -0.5, 0.5, 1.5]) { const t = [f[0] + 0.36 * T * u, 0.72 * low, f[2] - 0.12 * T * Math.abs(u) - 0.3 * T]; add(first + 3, t, [t[0], t[1], t[2] + 0.25 * T], 0.27 * T, 0.22 * T, { melt: 0.1 * T }); }
        }
    }
    return parts;
}

/** Its left horn: how thick it is at its root, and where it is, `t` of the way along: up and out, then curving over the way it lies. */
function hornOf(b, { at, HL, deep, wide }) {
    const { long = 0.5 * HL, thick = 0.09 * long, out = 0.35, back: lay = 0.3 } = b.horns, root = at(0.1, 0.06 * deep, 0.42 * wide);
    return { long, thick: Math.min(thick, 0.13 * long), on: (t) => [root[0] + long * (0.75 * out * Math.sin(1.5 * t)), root[1] + long * 0.85 * Math.sin(1.35 * t), root[2] - long * lay * t * t] };
}

/** Its trunk: how long, how thick at its root, and the places it goes through: down from the end of its face, its tip curled forward. */
function trunkOf(b, { H, at, deep, nose }) {
    const long = b.trunk.long ?? 0.75 * nose[0], thick = b.trunk.thick ?? Math.min(0.1 * long, 0.36 * deep), N = 14, on = [at(0.84, 0.16 * deep)];
    for (let k = 0; k < N; k++) {
        const t = (k + 0.5) / N, lean = 0.75 * smooth(0.4, 0, t) - 0.16 * smooth(0.25, 0.6, t) + 1.5 * smooth(0.72, 1, t), [, y, z] = on[k];
        on.push([0, y - long / N * Math.cos(lean), z + long / N * Math.sin(lean)]);
    }
    return { long, thick, on };
}

/** Its left tusk, as hornOf() has a horn: forward from the corner of its mouth and curving up, or the more upright for `up`. */
function tuskOf(b, { at, HL, deep, wide }) {
    const { long = 0.5 * HL, up = 0.2 } = b.tusks, thick = Math.min(b.tusks.thick ?? 0.07 * long, 0.2 * long), root = at(0.7, 0.36 * deep, 0.5 * wide);
    return { long, thick, on: (t) => [root[0] + long * 0.16 * Math.sin(2.2 * t), root[1] + long * (mix(-0.6, 0.8, up) * t + 0.5 * t * t), root[2] + long * mix(0.9, 0.3, up) * t] };
}

/** What bodyOf() / skinned() (lib/nature/beast.js) are given for it, besides its frame and parts. */
export function beastOpts(b, frame) {
    const m = measures(b), { H, B, D, L, hw, deep, wide, HL, at, brow, hoofed, thick: T } = m, C = b.colors, base = b.tint, size = L + HL + m.N, hair = b.hair ?? 0.03 * Math.sqrt(H);
    const dir = [(m.nose[0] - brow[0]) / HL, (m.nose[1] - brow[1]) / HL], root = at(-0.02, 0.1 * deep, 0.6 * wide), el = b.ears?.long ?? 0.28 * HL, tip = frame.tail.tip, tail = frame.at[frame.of.tail];
    const dark = over(base, [0.012, 0.01, 0.01], 0.85);
    const horns = b.horns && hornOf(b, m), alongHorn = horns && Array.from({ length: 25 }, (_, k) => horns.on(k / 24)), browY = horns && at(0.1, 0.02 * deep)[1];
    /** How far along its horn (0..1) a place on it is, or -1 for one that is not. */
    const hornAt = ([x, y, z]) => {
        if (!horns || y < browY) return -1;
        let k = -1, near = horns.thick * 1.3 + 0.02 * horns.long;
        for (const [i, q] of alongHorn.entries()) { const d = Math.hypot(Math.abs(x) - q[0], y - q[1], z - q[2]); if (d < near) { near = d; k = i; } }
        return k / 24;
    };
    const coat = (p, n) => {
        const [x, y, z] = p, side = Math.abs(x);
        // Where on its face it is: t along it from its brow to its nose, s down from its line.
        const t = ((y - brow[0]) * dir[0] + (z - brow[1]) * dir[1]) / HL, s = -((y - brow[0]) * dir[1] - (z - brow[1]) * dir[0]) / deep, headed = smooth(-0.3, -0.05, t) * smooth(1.35, 1.1, s);
        const onNeck = smooth(0.4 * L, 0.5 * L, z) * (1 - headed), ear = el > 0 && y > root[1] + 0.12 * el && z < root[2] + 0.6 * el && z > root[2] - 0.8 * el && side > 0.3 * wide;
        const horn = hornAt(p), hind = z < tail[2] - 0.02 * L;
        // (Where two colours meet, one goes into the other in locks, not along a line.)
        const ragged = 0.07 * D * (Math.sin(z * 41 / D + 3 * Math.sin(z * 13 / D)) * 0.6 + Math.sin(z * 97 / D + x * 60 / D) * 0.4), yr = y + ragged;
        let c = base, hairy = 1;
        if (b.spots) {
            // (A spot in every cell of a grid through it, here and there.)
            const g = 2.2 * b.spots.size, q = [x / g, y / g, z / g], i = q.map(Math.floor);
            const d = Math.hypot(...q.map((v, k) => v - i[k] - 0.3 - 0.4 * hash(i[0] + k, i[1], i[2])));
            c = over(c, b.spots.tint, smooth(0.36, 0.26, d * (0.8 + 0.5 * hash(i[2], i[0], i[1]))) * (1 - 0.8 * headed));
        }
        if (b.bands) c = over(c, b.bands.tint, smooth(0.1, 0.45, Math.sin((z + 0.35 * Math.abs(y - 0.6 * H) + 0.02 * L * Math.sin(y / (0.1 * H))) / b.bands.size * Math.PI)));
        if (C.back) c = over(c, C.back, smooth(0.35, 0.85, n[1]) * smooth(B + 0.5 * D, B + 0.75 * D, y) * (1 - headed));
        if (C.belly) c = over(c, C.belly, smooth(B + 0.5 * D, B + 0.04 * D, yr) ** 1.6 * smooth(0.6, -0.35, n[1]) * smooth(0.5 * B, 0.95 * B, y) * (1 - onNeck));
        if (C.throat) c = over(c, C.throat, onNeck * smooth(0.1, -0.5, n[1]));
        const face = smooth(-0.02, 0.14, t) * smooth(1.35, 1.1, s), full = b.mane?.full ?? 0;
        const maned = !b.mane || ear ? 0 : smooth(0.26 * L, 0.4 * L, z + 1.2 * ragged) * (1 - face) * smooth(B + 0.02 * D, B + 0.25 * D, y) * mix(smooth(0.75, 0.95, n[1]), 1, full);
        if (b.mane) c = over(c, C.mane ?? over(base, dark, 0.5), maned);
        else if (C.mane) c = over(c, C.mane, Math.max(onNeck, smooth(0.3 * L, 0.4 * L, z) * (1 - headed)) * smooth(0.3, 0.8, n[1]));
        if (C.legs) c = over(c, C.legs, smooth(B + 0.2 * D, 0.72 * B, yr));
        if (C.feet) c = over(c, C.feet, smooth(0.34 * B, 0.24 * B, y));
        if (C.face) c = over(c, C.face, headed);
        if (C.faceStripes) c = over(c, C.faceStripes, headed * smooth(0.3, 0.42, side / wide * (1 + 0.5 * Math.max(0, t))) * smooth(0.98, 0.86, side / wide * (1 + 0.5 * Math.max(0, t))) * smooth(1.0, 0.85, t) * smooth(0.5, 0.36, s));
        if (C.muzzle) c = over(c, C.muzzle, headed * smooth(0.5, 0.7, t));
        if (ear) c = over(c, C.ears ?? over(c, [0.02, 0.016, 0.014], 0.35), 0.9);
        if (hind && C.tail) c = over(c, C.tail, smooth(tail[2] + 0.02 * L, tail[2] - 0.03 * L, z));
        if (hind && C.tailTip) c = over(c, C.tailTip, smooth(0.4, 0.25, Math.hypot(y - tip[1], z - tip[2]) / Math.max(1e-3, Math.hypot(tail[1] - tip[1], tail[2] - tip[2]))));
        if (b.scaled) c = scaled(c, p, m, t, s, headed);
        // Its nose bare and wet, its face's hair short, its hooves and horns horn.
        const nose = headed * smooth(0.93, 0.985, t / (1 - 0.12 * m.flat)) * smooth(0.34 - 0.14 * m.flat, 0.2 - 0.1 * m.flat, s);
        if (nose > 0 && !b.trunk) { if (C.nose || !b.scaled) c = over(c, C.nose ?? [0.012, 0.01, 0.01], nose); hairy *= 1 - nose; }
        hairy *= 1 - 0.6 * headed * smooth(0.1, 0.5, t);
        if (ear) hairy = Math.min(hairy, 0.35);
        if (y < B) hairy *= mix(0.4, 1, smooth(0.2 * B, 0.9 * B, y));
        if (hoofed && y < 0.085 * B) { c = C.feet ?? dark; hairy = 0; }
        if (horn >= 0) { c = over(C.horns ?? [0.3, 0.24, 0.16], [0.05, 0.04, 0.03], 0.5 * smooth(0, 0.7, horn)); hairy = 0; }
        const eye = Math.hypot(side - m.eye[0], y - m.eye[1], z - m.eye[2]) / m.eyeR;
        return [...over(c, dark, 0.6 * smooth(1.9, 1.2, eye)), hairy * smooth(1.1, 1.9, eye)];
    };
    const r = m.eyeR;
    return {
        cell: Math.max(0.0022, size / 170), melt: 0.02 * H, share: 0.06 * H,
        hair: hair > 0.001 ? { length: hair, shells: Math.round(Math.min(30, 12 + 350 * hair)), density: Math.max(220, Math.min(1400, 12 / Math.max(0.008, hair) + 180)), maxDist: Math.max(6, Math.min(24, 200 * hair + 8 * H)) } : null,
        coat,
        more: (tools) => {
            for (const side of [-1, 1]) tools.ball([side * (m.eye[0] - 0.12 * r), m.eye[1], m.eye[2]], [0.9 * r, r, r], b.eyes?.color ?? [0.06, 0.03, 0.012]);
            if (b.scaled) spinesOf(tools, b, m, frame, b.spines);
            const { of } = frame, dim = over(base, [0.02, 0.016, 0.014], 0.35);
            for (const side of [-1, 1]) {
                if (b.tusks) { const { thick, on } = tuskOf(b, m); tuskDrawn(tools, (t) => { const [x, y, z] = on(t); return [side * x, y, z]; }, thick, of.head, C.tusks ?? [0.78, 0.71, 0.56]); }
                if (b.ears?.hang) flapDrawn(tools, { side, root: at(-0.02, 0.12 * deep, 0.8 * side * wide), long: el, wide: 0.6 * el * (b.ears.wide ?? 1), out: b.ears.out ?? 0.35, bone: of[side > 0 ? 'ear+' : 'ear-'], color: base, inner: C.ears ?? dim });
            }
            if (b.mane) {
                const back = 0.42 * deep, from = Math.max(0.34 * D, back);
                maneDrawn(tools, { along: m.along, r: (t) => mix(from, back, Math.max(0, t)), hw: 0.82, long: b.mane.long ?? 0.6 * m.N, full: b.mane.full ?? 0, color: C.mane ?? over(base, dark, 0.5), bone: (t) => of[t < 0.15 ? 'chest' : t < 0.4 ? 'neck0' : t < 0.75 ? 'neck1' : 'neck2'] });
            }
        },
    };
}

/** Where its wings are on it, for wings.js: the length of its trunk, how far out its sides are, its right shoulder. */
export function beastShoulders(b) {
    const m = measures(b);
    return { trunk: m.L, r: m.hw, shoulder: [0.62 * m.hw, m.H - 0.14 * m.D, 0.24 * m.L] };
}

/** Where a part called 'head', 'back' or 'mouth', or one of its wings, goes with it: { bone, at: from the bone, as it stands }; none of another name. */
export function beastCarries(b, name) {
    const m = measures(b), [bone, at] = { head: ['head', [0, m.brow[0], m.brow[1]]], back: ['loin', [0, m.H - 0.02 * m.D, 0]], mouth: ['head', m.at(0.94, 0.3 * m.deep)] }[name] ?? (b.wings && WINGS.includes(name) ? ['chest', [0, 0, 0]] : []);
    if (!bone) return null;
    const frame = beastFrame(b);
    return { bone, at: at.map((v, i) => v - frame.at[frame.of[bone]][i]), level: false };
}

/** How wide, high and deep (nose to tail's root) it is. */
export function beastSize(b) {
    const m = measures(b);
    return [2 * m.hw, Math.max(m.H, m.brow[0] + (b.ears?.long ?? 0.28 * m.HL)), m.nose[1] + 0.53 * m.L];
}

/** One on the land that can also lie down (`lies`), and hang its legs as it flies (`hangs`). */
export class Walker extends Beast {
    constructor(scene, body, b, footing, x, z, { yaw = 0, frame = beastFrame(b) } = {}) {
        const m = measures(b), { H, B, D, L, deep, nose, along } = m, drop = 0.9 * B;
        // (Its neck let down till its chin is on the grass from where it lies, as a share of how far it goes to graze; its tail laid out behind it.)
        const root = along(0), reach = Math.hypot(nose[0] - root[1], nose[1] - root[2]), now = Math.atan2(nose[0] - root[1], nose[1] - root[2]), to = (y, from) => Math.asin(Math.max(-0.97, Math.min(0.97, (y - from) / reach)));
        const rests = Math.max(0, Math.min(1, (now - to(0.35 * deep, root[1] - drop)) / Math.max(0.05, now - to(0.02 * H, root[1]))));
        const tl = Math.max(0.02, b.tail?.long ?? 0.3 * H), hung = 1.35 * (b.tail?.up ?? -0.5), laid = Math.asin(Math.max(-1, Math.min(0.2, (tailThick(b, m) - (H - 0.2 * D - drop)) / tl)));
        const turn = (bone, x) => ({ bone, rot: [x, 0, 0] });
        const own = [
            { name: 'lie', ease: 2, bones: [turn('tail', laid - hung)] },
            { name: 'hang', ease: 3, bones: frame.legs.flatMap(({ fore }, i) => (fore ? [turn(`leg${i}.0`, -0.35), turn(`leg${i}.1`, 1.5), turn(`leg${i}.2`, 0.5)] : [turn(`leg${i}.0`, 0.75), turn(`leg${i}.1`, 0.35), turn(`leg${i}.2`, 0.3)])) },
        ];
        super({ createCreature: (o) => scene.createCreature({ ...o, poses: [...o.poses, ...own] }) }, body, frame, footing, x, z, { yaw });
        Object.assign(this, { drop, rests, lies: false, hangs: false, atOnce: false, low: 0 });
    }
    step(dt) {
        const c = this.creature, lies = this.lies && !this.hangs && this.going < 0.05, set = (p, w) => (this.atOnce ? c.pose(p, w, 1e4) : c.pose(p, w));
        this.low += (Number(lies) - this.low) * (this.atOnce ? 1 : Math.min(1, 2 * dt));
        if (this.low < 0.002) this.low = 0;
        set('lie', lies ? 1 : 0); set('hang', this.hangs ? 1 : 0);
        c.grounded(this.hangs ? 0 : 1, undefined, this.atOnce);
        c.height -= this.low * this.drop;
        if (lies) this.down = this.rests * Math.min(1, this.down);
        super.step(dt);
    }
}
