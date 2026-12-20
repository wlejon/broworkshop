// wings.js — the wings of a beast that has them (beast.js): a dragon's, of skin
// between long fingers, or a winged horse's, of feathers as a bird's are
// (bird.js). Parts that go with its shoulders: spread while it flies, folded
// along its sides while it does not, moved by bird.js's winging().
import { NO_BIRD, foldedWings, spreadWings, winging } from "/app/make/bird.js";

/** The parts they are made of, which step() leaves to them. */
export const WINGS = ['left wing', 'left tip', 'right wing', 'right tip', 'folded'];

/** What may be told of them: the kinds, and [least, most] of the numbers. */
export const KINDS = ['skin', 'feathers'], TOLD_WINGS = { span: [0.1, 40], wide: [0.12, 0.8] };

const darker = (t, by) => t.map((v) => v * by);

/**
 * Make with `kit` the wings `w`, { span, wide, kind, tint, tips }, of a body
 * `trunk` m long and `r` m to its sides, its shoulder at [x, y, z] (the right
 * one's). Returns what winging() goes by.
 */
export function wingsOn(kit, w, { trunk, r, shoulder }) {
    const half = Math.max(r, w.span / 2 - shoulder[0]), arm = (w.kind === 'skin' ? 0.4 : 0.44) * half, hand = half - arm, chord = w.wide * half, thin = Math.max(0.003, 0.0022 * w.span), colors = { wings: w.tint, tips: w.tips ?? darker(w.tint, 0.55) };
    if (w.kind === 'feathers') {
        spreadWings(kit, { shoulder, arm, hand, chord, thin, r: 0.5 * r, fingers: 0.7, colors });
        foldedWings(kit, { high: shoulder[1] - 0.35 * r, trunk: 0.8 * trunk, r: 1.12 * r, thin, hair: 0.02 * r, colors });
    } else skin(kit, { arm, hand, chord, thin, r, trunk, shoulder, colors });
    return { span: w.span, high: shoulder[1], arm, ...NO_BIRD };
}

function skin(kit, { arm, hand, chord, thin, r, trunk, shoulder: [sx, sy, sz], colors: { wings, tips } }) {
    const rod = Math.max(0.006, 0.0075 * (arm + hand) + 0.015 * chord), bone = { of: 'hide', tint: tips }, web = { of: 'membrane', tint: wings, thick: thin };
    /** The edge of the skin from one finger's end to the next, drawn in between them by `deep` of its length. */
    const edge = ([ax, ay], [bx, by], [cx, cy], deep) => [1, 2, 3, 4, 5].map((i) => { const t = i / 6, d = deep * 4 * t * (1 - t), x = ax + (bx - ax) * t, y = ay + (by - ay) * t; return [x + (cx - x) * d, y + (cy - y) * d]; });
    for (const s of [-1, 1]) {
        const side = s < 0 ? 'left' : 'right', flat = (k, points, up) => k.plate(points.map(([x, y]) => [x * s, y]), { at: [0, up, 0], tilt: -Math.PI / 2, ...web });
        // (Out and back, m: own y of a plate laid flat is how far back it is.)
        kit.part(`${side} wing`, { at: [s * sx, sy, sz] }, (k) => {
            const elbow = [0.5 * arm, 0.16 * chord], wrist = [arm, -0.1 * chord], heel = [1.04 * arm, 0.98 * chord], root = [-0.3 * sx, 0.95 * chord];
            flat(k, [[-0.3 * sx, 0], elbow, wrist, [1.04 * arm, -0.1 * chord], heel, ...edge(heel, root, [0.5 * arm, 0], 0.2), root], 0);
            k.tube([[-0.4 * sx * s, -0.1 * r, 0], [elbow[0] * s, 0, -elbow[1]], [wrist[0] * s, 0, -wrist[1]]], [1.5 * rod, 1.1 * rod, rod], bone);
        });
        kit.part(`${side} tip`, { at: [s * (sx + arm), sy, sz] }, (k) => {
            const wrist = [0, -0.1 * chord], ends = [[hand, 0.35 * chord], [0.82 * hand, 0.85 * chord], [0.46 * hand, 1.12 * chord], [0, 0.98 * chord]];
            const all = [wrist, [0.45 * hand, -0.16 * chord]];
            ends.forEach((e, i) => { all.push(e); if (ends[i + 1]) all.push(...edge(e, ends[i + 1], wrist, 0.2)); });
            flat(k, all, 0);
            ends.slice(0, 3).forEach((e, i) => k.tube([[0, 0, -wrist[1]], i ? [0.5 * e[0] * s, 0.3 * rod, -0.42 * (e[1] + wrist[1])] : [0.45 * hand * s, 0, 0.16 * chord], [e[0] * s, 0, -e[1]]], [0.85 * rod, 0.55 * rod, 0.12 * rod], bone));
            k.tube([[0, 0, -wrist[1]], [0.04 * hand * s, 0.4 * rod, -wrist[1] + 0.16 * chord], [0.1 * hand * s, -0.6 * rod, -wrist[1] + 0.22 * chord]], [0.8 * rod, 0.45 * rod, 0.08 * rod], { of: 'bone', tint: [0.2, 0.17, 0.13] });
        });
    }
    // Folded, its elbow back and its wrist high at the shoulder, the fingers laid together along its side.
    kit.part('folded', { at: [0, sy, sz] }, (k) => {
        for (const s of [-1, 1]) {
            const long = Math.min(1.35 * trunk, 0.95 * hand), up = Math.min(0.55 * r + 0.12 * trunk, 0.5 * chord + 0.2 * r), x = (b) => s * (sx + 0.28 * r + 0.1 * r * b), wrist = [x(1), up, 0.1 * trunk], elbow = [x(0.6), 0.1 * up, -0.42 * trunk];
            k.tube([[0.7 * sx * s, -0.05 * r, 0], elbow], [1.5 * rod, 1.1 * rod], bone);
            k.tube([elbow, wrist], [1.1 * rod, rod], bone);
            const ends = [[long, 0.1 * up], [0.94 * long, -0.35 * up], [0.8 * long, -0.75 * up]], own = ([z, y]) => [z, y - up];
            ends.forEach(([z, y], i) => k.tube([wrist, [x(1.1 - 0.2 * i), up * (0.86 - 0.22 * i), wrist[2] - 0.42 * z], [x(0.2), y, wrist[2] - z]], [0.8 * rod, 0.5 * rod, 0.12 * rod], bone));
            // (Two leaves of skin, the second under the first.)
            for (const [i, low] of [[0, 0.9], [1, 1.35]]) k.plate([[0, 0], [0.42 * long, -0.12 * up], ...ends.map(own), ...edge(own(ends[2]), [0.12 * long, -low * up - 0.3 * up], [0, 0], 0.16), [0.12 * long, -low * up - 0.3 * up]], { at: [x(0.75 - 0.45 * i), up, wrist[2]], yaw: Math.PI / 2, roll: 0, ...web });
        }
    });
}

/** How they go for `me` (as winging() has it), on a body that holds itself: { parts }. */
export function beastWinging(b, now, me, dt) {
    const { parts } = winging(b, now, me, dt), up = me.air ? -0.035 * b.span * now.flap * Math.sin(now.beat) : 0, own = {};
    for (const name of WINGS) own[name] = name === 'folded' ? { shown: !me.air } : { ...parts[name], y: parts[name].y - up };
    return { parts: own };
}
