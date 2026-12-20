// watermill.js — a mill at the stream: a house (house.js) on the bank, its gable
// to the water, and on its shaft a wheel with its foot in the stream, the part
// 'paddles', which turns about x. The stream flows toward +z.
import { sack } from "/app/make/load.js";
import { known } from "/app/make/parts.js";

const TAU = 2 * Math.PI;

/**
 * Make the mill `o` with `kit`, put in the middle of the stream, its own x
 * across. Returns { floor, eaves, hub: how high its wheel turns, bank: 1 if its
 * house is on the +x side, -1 on the other }.
 */
export function watermill(kit, o, want, say) {
    known(o, 'watermill', ['wide', 'deep', 'high', 'wheel', 'bank', 'walls', 'tint', 'roof', 'roofTint', 'wood', 'door', 'chimney'], say);
    const W = want.number(o.wide ?? 5, "watermill's wide", 3, 12), D = want.number(o.deep ?? 4.6, "watermill's deep", 3, 12), high = want.number(o.high ?? 3, "watermill's high", 2.2, 8), r = want.number(o.wheel ?? 1.9, "watermill's wheel", 0.8, 4);
    if (o.bank !== undefined && o.bank !== 'left' && o.bank !== 'right') throw new TypeError(`watermill's bank must be 'left' (its own -x) or 'right', not ${say(o.bank)}`);
    const { water } = kit, thick = 0.5 + 0.3 * r, wood = { of: 'oak', tint: o.wood ?? [0.3, 0.21, 0.13] }, iron = { of: 'iron' };

    // The water's edges, and the gentler bank of the two.
    const wet = (x) => kit.ground(x, 0) < water - 0.02;
    let mid = null;
    for (let d = 0; d < 12 && mid === null; d += 0.2) mid = wet(d) ? d : wet(-d) ? -d : null;
    if (mid === null) throw new RangeError('watermill: there is no water under it. Put it in the middle of the stream, its own x across');
    const edge = (s) => { let x = mid; while (wet(x) && Math.abs(x - mid) < 15) x += 0.1 * s; return x; };
    const steep = (s) => { const e = edge(s), all = [0.5, W].flatMap((a) => [-D / 2, 0, D / 2].map((z) => kit.ground(e + s * a, z))); return Math.max(...all) - Math.min(...all); };
    const b = o.bank ? (o.bank === 'right' ? 1 : -1) : steep(1) <= steep(-1) ? 1 : -1, shore = edge(b);

    // Its wheel is as near that bank as the stream is deep enough for it, and clear of its bed.
    const bed = (x) => Math.max(...[-0.5, 0, 0.5].flatMap((u) => [-0.45, 0, 0.45].map((v) => kit.ground(x + u * thick, v * r))));
    let x = shore - b * (thick / 2 + 0.1);
    while (bed(x) > water - 0.34 && b * (x - mid) > 0.1) x -= 0.1 * b;
    const hub = Math.max(water - 0.26, bed(x) + 0.06) + r, wall = x + b * (thick / 2 + 0.3), hx = wall + b * W / 2, to = b > 0 ? 'left' : 'right';

    const { floor, eaves } = kit.house({
        at: [hx, 0], wide: W, deep: D, high, walls: o.walls ?? 'stone', roof: o.roof ?? 'slate', ...(o.tint ? { tint: o.tint } : {}), ...(o.roofTint ? { roofTint: o.roofTint } : {}),
        door: o.door ?? { along: b * 0.18 * W, wide: 1.2 }, chimney: o.chimney ?? { side: b > 0 ? 'right' : 'left' },
        windows: [{ along: -b * 0.28 * W }, { side: to, along: 0, up: high * 0.95, wide: 0.6, high: 0.6 }, { side: 'back', along: -0.22 * W }, { side: 'back', along: 0.22 * W }],
    });

    // Its shaft, from within the wall to a trestle that stands in the stream.
    const out = x - b * (thick / 2 + 0.34);
    kit.beam([wall + b * 0.3, hub, 0], [out - b * 0.12, hub, 0], { wide: 0.2 + 0.02 * r, round: true, ...wood });
    kit.box([0.14, 0.5, 0.62], { at: [wall - b * 0.05, hub - 0.04, 0], ...wood });
    const foot = Math.min(kit.ground(out, -0.6 * r), kit.ground(out, 0.6 * r)) - 0.35;
    for (const s of [-1, 1]) kit.beam([out, foot, s * 0.62 * r], [out, hub - 0.08, s * 0.1], { wide: 0.17, ...wood });
    kit.beam([out, (foot + hub) / 2, -0.42 * r], [out, (foot + hub) / 2, 0.42 * r], { wide: 0.13, ...wood });
    kit.box([0.22, 0.16, 0.6], { at: [out, hub - 0.17, 0], ...wood });

    kit.part('paddles', { at: [x, hub, 0] }, (k) => {
        const at = (q, a, u) => [u, q * Math.cos(a), q * Math.sin(a)], arms = 8, many = Math.max(12, Math.round(TAU * r / 0.62)), ring = r - 0.17;
        k.turned([[0, -thick / 2 - 0.06], [0.17, -thick / 2 - 0.06], [0.2, 0], [0.17, thick / 2 + 0.06], [0, thick / 2 + 0.06]], { at: [0, 0, 0], roll: Math.PI / 2, ...wood });
        for (const s of [-1, 1]) {
            const u = s * (thick / 2 - 0.06);
            // (Its rims are felloes, cut and pinned end to end.)
            for (let i = 0; i < 2 * arms; i++) k.beam(at(ring, i * TAU / 2 / arms, u), at(ring, (i + 1.04) * TAU / 2 / arms, u), { wide: 0.07, thick: 0.19, ...wood });
            for (let i = 0; i < arms; i++) k.beam(at(0.1, i * TAU / arms, u), at(ring, i * TAU / arms, u), { wide: 0.1, ...wood });
            k.tube(Array.from({ length: 40 }, (_, i) => at(ring - 0.11, i * TAU / 40, u + s * 0.02)), 0.014, { closed: true, ...iron });
            k.turned([[0.2, -0.03], [0.225, -0.03], [0.225, 0.03], [0.2, 0.03]], { at: [u * 1.06, 0, 0], roll: Math.PI / 2, ...iron });
        }
        // A board to each, from rim to rim, and one under it that holds the water.
        for (let i = 0; i < many; i++) {
            const a = (i + 0.5) * TAU / many;
            k.beam(at(r - 0.17, a, -thick / 2), at(r - 0.17, a, thick / 2), { wide: 0.035, thick: 0.34, tilt: 0, ...wood });
        }
    });

    // What is ground, waiting by the door, and an old stone against the wall.
    const front = D / 2, dx = hx + b * 0.18 * W;
    for (const [u, v, s] of [[1.05, 0.35, 1], [1.5, 0.4, 1.1], [1.25, 0.78, 0.95]]) { const sx = dx + b * u, sz = front + v; sack(kit, [sx, kit.ground(sx, sz) - 0.03, sz], s, u * 9); }
    const mx = hx - b * 0.28 * W, mg = kit.ground(mx, front + 0.3), q = 0.5;
    kit.turned([[0.09, 0], [q, 0], [q, 0.16], [0.09, 0.16]], { at: [mx, mg + q - 0.05, front + 0.26], tilt: Math.PI / 2 - 0.2, of: 'stone', tint: [0.5, 0.48, 0.44] });
    return { floor, eaves, hub, bank: b };
}
