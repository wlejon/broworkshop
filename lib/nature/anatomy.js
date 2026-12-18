// anatomy.js — the makings of a beast's flesh (bro.creature.flesh's parts) on
// its frame (beast.js frameOf): a builder that names bones and mirrors its
// sides, and the pieces every hooved beast has, each in its own proportion.
import { loft } from "/lib/nature/beast.js";

/**
 * A body's parts as they are made, on `frame`: add(bone, a, b, ra, rb, more)
 * one (more: flat, mid, up, down, melt), cut(a, b, r, melt) one carved out,
 * both(fn) calls fn(side, mirror) for each side (mirror(p) is p on that side,
 * p given on the left), loft(sections, more) a trunk or neck (beast.js loft;
 * a section's bone by name). `parts` is what flesh() takes.
 */
export function fleshOf(frame) {
    const parts = [], of = (bone) => frame.of[bone] ?? bone;
    const self = {
        parts, of,
        add: (bone, a, b, ra, rb, more = {}) => { parts.push({ bone: of(bone), a, b, ra, rb, ...more }); return self; },
        cut: (a, b, r, melt, more = {}) => { parts.push({ bone: 0, a, b, ra: r, rb: r, cut: true, melt, ...more }); return self; },
        both: (fn) => { for (const s of [-1, 1]) fn(s, (p) => [p[0] * s, p[1], p[2]]); return self; },
        loft: (sections, more) => { parts.push(...loft(sections.map((s) => ({ ...s, bone: of(s.bone) })), more)); return self; },
    };
    return self;
}

/**
 * A hooved beast's head, in the frame of its face: from `brow` ([y, z], the
 * top of its head behind its eyes) to `nose` ([y, z], its muzzle's front),
 * its length L. Its brow `broad` (wide for its height: a cow's 1.28, a
 * deer's 1.02), its face narrowing to `taper` L at its muzzle, the muzzle
 * [ra, rb, flat] (L; a cow's broad and blunt, a deer's fine), its jaw `deep`
 * (L below its face behind: a cow's 0.385, a deer's 0.21) and at its chin
 * (`chin`, half that unless given: a horse's jowl deep, its chin not), a ridge to its
 * poll with `ridge`, and its eyes at `eye` ([x, y, z], mirrored) in their
 * sockets, under a rim of bone.
 */
export function ungulateHead(body, { brow, nose, eye, eyeR, broad = 1.1, taper = 0.11, muzzle = [0.11, 0.11, 1.0], deep = 0.3, chin, ridge = false, square = 0, bone = 'head' }) {
    const { add, cut, both } = body;
    const dy = nose[0] - brow[0], dz = nose[1] - brow[1], L = Math.hypot(dy, dz), f = [dy / L, dz / L], dn = [-f[1], f[0]];
    // A place on it: t of the way along its face, s down from it (L), x across (L).
    const at = (t, s, x = 0) => [x * L, brow[0] + (f[0] * t + dn[0] * s) * L, brow[1] + (f[1] * t + dn[1] * s) * L];
    const m = (k) => k * L;
    if (ridge) add(bone, at(-0.087, -0.062, -0.155), at(-0.087, -0.062, 0.155), m(0.075), m(0.075), { melt: m(0.025) });
    // (square: its brow, face and muzzle flat-sided, its cheeks flat plates, not round.)
    add(bone, at(0, 0), at(0.35, 0), m(0.2), m(0.178), { flat: broad, up: 0.62, down: 1.15, square, melt: m(0.03) });
    add(bone, at(0.35, 0), at(0.83, -0.005), m(0.162), m(taper), { flat: 0.4 + 0.53 * broad, up: 0.65, down: 1.08, square, melt: m(0.03) });
    add(bone, at(0.84, 0), at(1, 0), muzzle[0] * L, muzzle[1] * L, { flat: muzzle[2], up: 0.85, down: 1.05, square: 0.6 * square, melt: m(0.022) });
    add(bone, at(0.2, deep), at(0.86, chin ?? 0.5 * deep), m(0.17), m(0.075), { flat: 0.55 + 0.6 * broad, up: 1.2, down: 0.8, square: 0.5 * square, melt: m(0.037) });
    both((s, mir) => {
        add(bone, at(0.21, 0.45 * deep, 0.137), at(0.54, 0.38 * deep, 0.11), m(0.15), m(0.078), { flat: 0.7 - 0.25 * square, square, melt: m(0.04) });
        // The rim of bone over its eye, and the socket it sits in.
        add(bone, mir([eye[0] - m(0.03), eye[1] + m(0.06), eye[2] - m(0.07)]), mir([eye[0] + m(0.005), eye[1] + m(0.055), eye[2] + m(0.05)]), m(0.052), m(0.044), { melt: m(0.019) });
        const r = eyeR ?? m(0.048), sock = mir([eye[0] + 0.25 * r, eye[1], eye[2]]);
        cut(sock, sock, r, 0.35 * r);
    });
    return body;
}

/**
 * A head lofted along its face, section by section as a picture of it
 * measures: its face's line from `brow` to `nose` ([y, z], its length L),
 * each of `sections` [t, deep, hw] at t of the way along it (0 the brow, 1
 * the nose), reaching `deep` (m) down from the face's line and `hw` (m) to
 * either side, `square` its sections flat-sided (a face's planes). Its
 * jowls ({ t, s, r, hw }: round plates t along, s down (L), r (m) round,
 * their middles hw (m) out) and its eyes at `eye` ([x, y, z], mirrored) in
 * sockets `eyeR` round under a rim of bone; `ridge` a bar across its poll.
 */
export function facedHead(body, { brow, nose, sections, jowl, eye, eyeR, ridge = false, square = 0.45, melt = 0.025, bone = 'head' }) {
    const { add, cut, both } = body;
    const dy = nose[0] - brow[0], dz = nose[1] - brow[1], L = Math.hypot(dy, dz), f = [dy / L, dz / L], dn = [-f[1], f[0]];
    // A place on it: t of the way along its face, s down from it (L), x across (m).
    const at = (t, s, x = 0) => [x, brow[0] + (f[0] * t + dn[0] * s) * L, brow[1] + (f[1] * t + dn[1] * s) * L];
    // (ridge: the bony bar across its poll, a cow's.)
    if (ridge) add(bone, at(-0.087, -0.062, -0.155 * L), at(-0.087, -0.062, 0.155 * L), 0.075 * L, 0.075 * L, { melt: 0.025 * L });
    body.loft(sections.map(([t, deep, hw]) => ({ at: at(t, 0.5 * deep / L), r: 0.5 * deep, hw, bone })), { square, melt });
    if (jowl) both((s, m) => add(bone, m(at(jowl.t - 0.05, jowl.s, jowl.hw)), m(at(jowl.t + 0.05, jowl.s, jowl.hw)), jowl.r, 0.94 * jowl.r, { flat: 0.45, square: 0.3, melt: 1.4 * melt }));
    both((s, m) => {
        // (Its rim as big as its eye: a horse's eye is 0.027 round.)
        const k = eyeR / 0.027;
        add(bone, m([eye[0] - 0.017 * k, eye[1] + 0.034 * k, eye[2] - 0.04 * k]), m([eye[0] + 0.003 * k, eye[1] + 0.031 * k, eye[2] + 0.028 * k]), 0.029 * k, 0.025 * k, { melt: 0.011 * k });
        const sock = m([eye[0] + 0.25 * eyeR, eye[1], eye[2]]);
        cut(sock, sock, eyeR, 0.35 * eyeR);
    });
    return body;
}

/**
 * A hooved beast's legs above its knees and hocks, about its frame's joints:
 * a fore leg's upper arm into its chest, its elbow's point and its forearm
 * swelling below its elbow; a hind leg's thigh (`haunch` wide for its depth:
 * a dairy cow's thin 0.52, a deer's 0.72), its stifle, the line down the back
 * of it from its pin (`pin`, [x, y, z] on its left) into its gaskin, and the
 * tendon down the back of that to the point of its hock. `k` is its size for
 * a cow's. (inspect.js's topology() finds a hole through a leg.)
 */
export function hoofedLegs(body, frame, { k = 1, haunch = 0.6, pin, stifle = true, rise = 0.05 }) {
    const { add } = body, plus = (p, d) => p.map((v, i) => v + d[i] * k);
    for (const { at: [a, b, c], bone, fore, side } of frame.legs) {
        const m = (p) => [p[0] * side, p[1], p[2]];
        // (Its joints are on its side already; offsets from them and its pin are given on the left.)
        const A = a, B = b, C = c, S = (d) => [d[0] * side, d[1], d[2]];
        // (A small beast's muscles still melt into one another nearly as a big one's do.)
        const u = Math.pow(k, 0.3);
        if (fore) {
            add(bone, plus(A, S([0.01, -0.02, -0.02])), plus(B, S([0.005, 0.04, -0.02])), 0.11 * k, 0.075 * k, { flat: 0.62, melt: 0.024 * u });
            add(bone, plus(B, S([0.005, 0.035, -0.04])), plus(B, S([0.005, 0.03, -0.05])), 0.045 * k, 0.045 * k, { melt: 0.012 * u });
            add(bone + 1, B, plus(C, [0, 0.02, 0]), 0.07 * k, 0.04 * k, { mid: 0.066 * k, flat: 0.8, up: 1.15, melt: 0.014 * u });
        } else {
            // (Its haunch's top `rise` over its hip joint: a deer's under the line of its back.)
            add(bone, plus(A, S([-0.02, rise, -0.06])), plus(B, S([-0.015, -0.05, -0.1])), 0.17 * k, 0.07 * k, { flat: haunch, melt: 0.032 * u });
            if (stifle) add(bone, plus(B, S([0, 0.02, -0.02])), plus(B, S([0, 0.01, -0.02])), 0.045 * k, 0.045 * k, { melt: 0.024 * u });
            // (Every piece from here down lies within the one before it along its
            // length, so they make one leg: two that met only at their ends would
            // leave a hole through it between them.)
            const G0 = plus(B, S([-0.01, -0.01, -0.06])), G1 = plus(C, [0, 0.04, 0.02]), along = (t, back) => G0.map((v, i) => v + (G1[i] - v) * t - (i === 2 ? back * k : 0));
            add(bone, m(pin), along(0.25, 0.02), 0.075 * k, 0.065 * k, { flat: haunch + 0.06, melt: 0.025 * u });
            add(bone + 1, G0, G1, 0.08 * k, 0.045 * k, { flat: 0.62, melt: 0.016 * u });
            // The tendon down the back of its gaskin, to the point of its hock.
            add(bone + 1, along(0.3, 0.035), plus(C, [0, 0.05, -0.03]), 0.03 * k, 0.026 * k, { flat: 0.7, melt: 0.015 * u });
        }
    }
    return body;
}

/**
 * A cat's legs above its wrists and hocks, about its frame's joints (a
 * leopard's at `k` 1): a fore leg's upper arm, the point of its elbow and its
 * thick forearm; a hind leg's great thigh, the line down the back of it from
 * its `pin` ([x, y, z] on its left) into its gaskin, and the tendon down that
 * to its hock, each piece within the one before so they make one leg; `top`,
 * if given, the highest its thigh may reach (y), under its rump.
 */
export function pawedLegs(body, frame, { k: kf = 1, hind = kf, pin, top }) {
    const { add } = body;
    for (const { at: [A, B, C], bone, fore, side } of frame.legs) {
        // (`hind` sizes its hind legs apart from its fore, as `k` sizes its fore.)
        const k = fore ? kf : hind, plus = (p, d) => p.map((v, i) => v + d[i] * k);
        const S = (d) => [d[0] * side, d[1], d[2]], m = (p) => [p[0] * side, p[1], p[2]];
        if (fore) {
            add(bone, plus(A, S([0.005, 0.01, -0.015])), plus(B, S([0, 0.01, 0])), 0.05 * k, 0.038 * k, { flat: 0.7, melt: 0.015 * k });
            add(bone, plus(B, [0, 0.005, -0.022]), plus(B, [0, 0, -0.024]), 0.026 * k, 0.026 * k, { melt: 0.01 * k });
            add(bone + 1, B, plus(C, [0, 0.015, 0]), 0.042 * k, 0.024 * k, { mid: 0.043 * k, flat: 0.75, up: 1.1, melt: 0.01 * k });
        } else {
            // (Its thigh's top no higher than `top`, under the line of its rump: a big one's thigh
            // swelled as a leopard's does stood over its back, and rose further as its leg swung forward.)
            const T = plus(A, S([-0.01, 0.03, -0.03])), r = 0.085 * k;
            if (top !== undefined) T[1] = Math.min(T[1], top - r);
            add(bone, T, plus(B, S([-0.005, -0.02, -0.035])), r, 0.045 * k, { flat: 0.6, melt: 0.02 * k });
            const G0 = plus(B, S([-0.005, -0.005, -0.03])), G1 = plus(C, [0, 0.025, 0.012]), along = (t, back) => G0.map((v, i) => v + (G1[i] - v) * t - (i === 2 ? back * k : 0));
            add(bone, m(pin), along(0.25, 0.012), 0.045 * k, 0.04 * k, { flat: 0.66, melt: 0.016 * k });
            add(bone + 1, G0, G1, 0.045 * k, 0.024 * k, { flat: 0.7, melt: 0.01 * k });
            add(bone + 1, along(0.3, 0.02), plus(C, [0, 0.03, -0.016]), 0.017 * k, 0.014 * k, { flat: 0.75, melt: 0.008 * k });
        }
    }
    return body;
}

/**
 * A cat's leg below its wrist or hock: the joint, the long bones of its foot
 * and its round paw, four toes to the front of it. `leg` is the frame's
 * ({ at: [.., c, d, e], bone }: the wrist or hock, the paw's back, its toes'
 * tips on the ground); `k` its size for a leopard's.
 */
export function pawedFoot(body, { at: [, , c, d, e], bone, fore }, k = 1, { toes = 4, flat = 1.45, claw = 0 } = {}) {
    const { add } = body;
    add(bone + 1, c, c, 0.024 * k, 0.024 * k, { flat: 0.95, melt: 0.006 * k });
    add(bone + 2, c, [d[0], d[1] + 0.008 * k, d[2]], 0.021 * k, 0.024 * k, { flat: 1.05, melt: 0.006 * k });
    // (`flat`: how much broader than deep its sole is; a bear's broad, low paw, not a cat's ball.)
    add(bone + 3, [d[0], d[1] - 0.006 * k, d[2] - 0.004 * k], [e[0], 0.02 * k, e[2] - 0.02 * k], 0.026 * k, 0.022 * k * 1.45 / flat, { flat, melt: 0.008 * k });
    for (let i = 0; i < toes; i++) {
        const u = i - (toes - 1) / 2, t = [e[0] + u * 0.019 * k * 3 / (toes - 1), 0.0125 * k, e[2] - (0.014 + 0.007 * Math.abs(u)) * k];
        add(bone + 3, [t[0], t[1], t[2] - 0.006 * k], [t[0], t[1], t[2] + 0.003 * k], 0.0125 * k, 0.0125 * k, { melt: 0.005 * k });
        // (`claw`: how far, m, a claw reaches on from each toe and down to the ground, a fore's
        // half again a hind's: a bear's long fore claws. Without, its feet were balls.)
        if (claw) {
            const L = claw * (fore ? 1.5 : 1), from = [t[0], t[1] + 0.004 * k, t[2] + 0.008 * k];
            add(bone + 3, from, [t[0] * 1.02, 0.004, from[2] + L], 0.0045 * k, 0.0012 * k, { melt: 0.002 * k });
        }
    }
    return body;
}

/**
 * A hooved leg below its knee or hock: the joint, the cannon, the fetlock and
 * its two dewclaws behind, the pastern and two claws. `leg` is the frame's
 * ({ at: [.., c, d, e], bone }); `k` its size for a cow's (a red deer's 0.59);
 * `point` how far its claws narrow to their tips (0 a cow's blunt, 1 a deer's).
 * With `claws` 1 it stands on one hoof (a horse's), a cone flaring to its
 * sole, on a longer sloped pastern, and has no dewclaws.
 */
export function hoofedFoot(body, { at: [, , c, d, e], bone }, k = 1, point = 0, claws = 2) {
    const { add } = body;
    add(bone + 1, c, c, 0.044 * k, 0.044 * k, { flat: 0.9, melt: 0.008 * k });
    add(bone + 2, c, d, 0.033 * k, 0.029 * k, { flat: 0.85, up: 1.15, melt: 0.007 * k });
    add(bone + 2, d, d, 0.039 * k, 0.039 * k, { flat: 1.05, melt: 0.008 * k });
    if (claws === 1) {
        add(bone + 3, d, [e[0], e[1] + 0.085 * k, e[2] - 0.055 * k], 0.034 * k, 0.038 * k, { flat: 1.0, melt: 0.008 * k });
        // (Its wall slanting forward to its toe, its sole flat: its end let into the ground, which
        // cuts it. Ended on the ground, upright, blind readers saw grey balls.)
        add(bone + 3, [e[0], e[1] + 0.08 * k, e[2] - 0.06 * k], [e[0], e[1] - 0.02 * k, e[2] - 0.01 * k], 0.04 * k, 0.056 * k, { flat: 0.95, up: 1.1, melt: 0.005 * k });
        return body;
    }
    for (const s of [-1, 1]) add(bone + 2, [d[0] + 0.024 * k * s, d[1] - 0.005 * k, d[2] - 0.045 * k], [d[0] + 0.026 * k * s, d[1] - 0.025 * k, d[2] - 0.05 * k], 0.011 * k, 0.009 * k, { melt: 0.005 * k });
    add(bone + 3, d, [e[0], e[1] + 0.05 * k, e[2] - 0.032 * k], 0.033 * k, 0.036 * k, { flat: 1.05, melt: 0.008 * k });
    const tip = 0.02 - 0.009 * point;
    for (const s of [-1, 1]) add(bone + 3, [e[0] + 0.02 * k * s, e[1] + 0.05 * k, e[2] - 0.058 * k], [e[0] + (0.019 - 0.005 * point) * k * s, e[1] + 0.004, e[2]], 0.027 * k, tip * k, { flat: 0.8, up: 0.8, melt: 0.004 * k });
    return body;
}
