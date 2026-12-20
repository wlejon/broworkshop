// clock.js — clocks that tell the valley's hour (the role tells): a tall case
// clock with its pendulum (which sways), a clock on an iron post in a street,
// and a clock tower. Each face has its hands for parts, 'hour' and 'minute' of
// the first, to +z, 'hour 2' and 'minute 2' of the one to +x, and so on round;
// they are made pointing up and to +z, and the role turns them.
import { known } from "/app/make/parts.js";

const TAU = 2 * Math.PI;
/** The kinds of it, each with how high it is as usual, at least and at most. */
export const CLOCKS = { case: [2.1, 1.2, 4], post: [3.8, 2.4, 8], tower: [13, 10, 34] };

/** Make the clock `o` with `kit`. Returns { face: how high its middle is, faces }. */
export function clock(kit, o, want, say) {
    known(o, 'clock', ['kind', 'high', 'of', 'tint', 'dial', 'roof', 'roofTint', 'walls'], say);
    const kind = o.kind ?? 'case';
    if (!Object.hasOwn(CLOCKS, kind)) throw new TypeError(`clock's kind must be ${Object.keys(CLOCKS).join(', ')}, not ${say(kind)}`);
    const H = want.number(o.high ?? CLOCKS[kind][0], "clock's high", CLOCKS[kind][1], CLOCKS[kind][2]), white = { of: 'enamel', tint: o.dial ?? [0.88, 0.85, 0.76] }, black = { of: 'enamel', tint: [0.02, 0.02, 0.025] }, brass = { of: 'gold' }, iron = { of: 'iron' };

    /** Its face `n`, 1 to 4, about [x, y, z], `r` to its edge, in a ring of `rim`. */
    const face = (n, [x, y, z], r, rim) => {
        const yaw = (n - 1) * Math.PI / 2, c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw)), at = (u, v, out) => [x + u * c + out * s, y + v, z + out * c - u * s], lies = { yaw, tilt: Math.PI / 2 };
        kit.turned([[0, 0], [r, 0], [r, 0.012 + 0.02 * r], [0, 0.012 + 0.02 * r]], { at: at(0, 0, 0), ...lies, ...white });
        kit.turned([[0.97 * r, 0], [1.1 * r, 0], [1.1 * r, 0.06 * r + 0.01], [1.03 * r, 0.1 * r + 0.01], [0.97 * r, 0.05 * r + 0.01]], { at: at(0, 0, 0), ...lies, ...rim });
        const front = 0.014 + 0.02 * r;
        for (let i = 0; i < 12; i++) { const a = i * TAU / 12, q = i % 3 === 0, long = q ? 0.2 * r : 0.13 * r, mid = 0.92 * r - long / 2; kit.box([(q ? 0.07 : 0.035) * r, long, 0.006], { at: at(mid * Math.sin(a), mid * Math.cos(a), front), yaw, roll: -a, ...black, ease: 0 }); }
        kit.turned([[0.06 * r, 0], [0.045 * r, 0.1 * r], [0, 0.11 * r]], { at: at(0, 0, front - 0.004), ...lies, ...brass });
        const named = (what) => (n > 1 ? `${what} ${n}` : what);
        for (const [what, long, wide, out] of [['hour', 0.55, 0.085, 0.035], ['minute', 0.86, 0.055, 0.065]]) kit.part(named(what), { at: at(0, 0, front + out * r) }, (k) => {
            const t = 0.02 * r + 0.002;
            k.plate([[-0.3 * wide * r, -0.16 * r], [0.3 * wide * r, -0.16 * r], [0.5 * wide * r, 0], [0.5 * wide * r, 0.66 * long * r], [wide * r, 0.74 * long * r], [0, long * r], [-wide * r, 0.74 * long * r], [-0.5 * wide * r, 0.66 * long * r], [-0.5 * wide * r, 0]], { at: [0, 0, 0], thick: t, ...black });
            k.turned([[0, 0], [0.075 * r, 0], [0.075 * r, t], [0, t]], { at: [0, 0, -t / 2], tilt: Math.PI / 2, ...black });
        });
    };

    if (kind === 'tower') {
        const wide = Math.max(2.8, 0.3 * H), body = H - 1.5 * wide / 2 - 0.9;
        const { floor, radius } = kit.tower({ wide, high: body, square: true, top: 'roof', roof: o.roof ?? 'slate', ...(o.roofTint ? { roofTint: o.roofTint } : {}), walls: o.walls ?? 'stone', ...(o.tint ? { tint: o.tint } : {}), windows: [{ turn: 0, up: 0.42 * body }, { turn: Math.PI / 2, up: 0.3 * body }, { turn: -Math.PI / 2, up: 0.3 * body }] });
        const r = 0.33 * wide, y = floor + body - 0.35 - 1.1 * r, out = radius + 0.05;
        for (let n = 1; n <= 4; n++) {
            const a = (n - 1) * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a));
            kit.box([2.5 * r, 2.5 * r, 0.22], { at: [out * s, y, out * c], yaw: a, of: 'oak', tint: [0.2, 0.13, 0.08], ease: 0.02 });
            face(n, [(out + 0.105) * s, y, (out + 0.105) * c], r, brass);
        }
        return { face: y, faces: 4 };
    }
    if (kind === 'post') {
        const r = 0.085 * H + 0.06, g = kit.ground(0, 0), y = g + H - 1.35 * r, deep = 0.13 + 0.03 * H, paint = { of: 'enamel', tint: o.tint ?? [0.03, 0.1, 0.07] }, q = H / 3.8, low = y - 1.22 * r;
        kit.box([0.62 * q, 0.5, 0.62 * q], { at: [0, g - 0.16, 0], of: 'stone', ease: 0.02 });
        kit.turned([[0.24, 0], [0.24, 0.1], [0.17, 0.16], [0.15, 0.5], [0.18, 0.55], [0.17, 0.62], [0.085, 0.72], [0.07, 1.2]].map(([a, h]) => [a * q, h * q]).concat([[0.055 * q, low - g - 0.36 * q], [0.1 * q, low - g - 0.3 * q], [0.1 * q, low - g - 0.22 * q], [0.06 * q, low - g - 0.12 * q], [0.06 * q, low - g], [0, low - g]]), { at: [0, g + 0.08, 0], ...paint });
        for (const s of [-1, 1]) kit.tube([[0.05 * q, low - 0.28 * q], [0.22 * q, low - 0.22 * q], [0.3 * q, low - 0.02 * q], [0.2 * q, low + 0.14 * r]].map(([x, h]) => [s * x, h, 0]), 0.022 * q, paint);
        kit.turned([[0, -deep / 2], [1.16 * r, -deep / 2], [1.2 * r, 0], [1.16 * r, deep / 2], [0, deep / 2]], { at: [0, y, 0], tilt: Math.PI / 2, ...paint });
        kit.box([0.2 * q, 0.34 * r, 0.8 * deep], { at: [0, y - 1.2 * r, 0], ...paint });
        kit.turned([[0.07, -0.05], [0.07, 0.05], [0.03, 0.1], [0.05, 0.16], [0.02, 0.22], [0, 0.34]].map(([a, h]) => [a * q, h * q]), { at: [0, y + 1.2 * r, 0], ...brass });
        for (const n of [1, 3]) face(n, [0, y, (n === 1 ? 1 : -1) * (deep / 2 - 0.004)], r, brass);
        return { face: y, faces: 2 };
    }

    // A tall case: a plinth, a trunk whose pendulum is seen through its glass, and a hood with the face.
    const q = H / 2.1, wood = { of: o.of ?? 'oak', tint: o.tint ?? [0.3, 0.16, 0.08] }, g = Math.max(...[-0.25, 0.25].flatMap((x) => [-0.14, 0.14].map((z) => kit.ground(x * q, z * q)))), box = ([w, h, d], x, y, z, more = {}) => kit.box([w * q, h * q, d * q], { at: [x * q, g + y * q, z * q], ...wood, ...more });
    box([0.54, 0.4, 0.3], 0, 0.1, 0);
    box([0.5, 0.06, 0.27], 0, 0.33, 0, { ease: 0.02 });
    for (const s of [-1, 1]) { box([0.04, 1.05, 0.22], s * 0.18, 0.86, 0); box([0.05, 1.0, 0.02], s * 0.14, 0.86, 0.105); }
    box([0.36, 1.05, 0.02], 0, 0.86, -0.1, { tint: wood.tint.map((v) => 0.5 * v) });
    for (const y of [0.385, 1.335]) box([0.36, 0.07, 0.22], 0, y, 0);
    box([0.25, 0.9, 0.006], 0, 0.86, 0.1, { of: 'pane', tint: undefined });
    box([0.5, 0.05, 0.29], 0, 1.39, 0, { ease: 0.02 });
    box([0.46, 0.46, 0.26], 0, 1.64, 0);
    box([0.54, 0.05, 0.31], 0, 1.89, 0, { ease: 0.02 });
    // Its crest, two scrolls and a ball between them.
    for (const s of [-1, 1]) {
        const scroll = [[0.02, 0], [0.25, 0], [0.25, 0.03], [0.17, 0.07], [0.1, 0.15], [0.05, 0.155], [0.035, 0.11], [0.02, 0.06]].map(([x, y]) => [s * x * q, y * q]);
        kit.plate(s > 0 ? scroll : scroll.reverse(), { at: [0, g + 1.91 * q, 0.1 * q], thick: 0.045 * q, ...wood });
        kit.ball(0.028 * q, { at: [s * 0.068 * q, g + 2.035 * q, 0.125 * q], ...brass });
        kit.turned([[0.022, 0], [0.016, 0.03], [0.016, 0.4], [0.024, 0.43]].map(([a, h]) => [a * q, h * q]), { at: [s * 0.235 * q, g + 1.425 * q, 0.135 * q], ...brass });
    }
    kit.turned([[0.03, 0], [0.012, 0.03], [0.034, 0.07], [0.02, 0.11], [0, 0.19]].map(([a, h]) => [a * q, h * q]), { at: [0, g + 1.91 * q, 0.1 * q], ...brass });
    const y = g + 1.64 * q;
    face(1, [0, y, 0.13 * q], 0.185 * q, brass);
    kit.part('pendulum', { at: [0, g + 1.3 * q, 0.01 * q] }, (k) => {
        k.beam([0, 0.03 * q, 0], [0, -0.68 * q, 0], { wide: 0.012 * q, ...brass });
        k.turned([[0, -0.012], [0.05, -0.01], [0.062, 0], [0.05, 0.01], [0, 0.012]].map(([a, h]) => [a * q, h * q]), { at: [0, -0.7 * q, 0], tilt: Math.PI / 2, ...brass });
    });
    // Its weights, on their chains.
    for (const [s, down] of [[-1, 0.52], [1, 0.36]]) { const x = s * 0.075 * q, top = g + 1.31 * q; kit.tube([[x, top, -0.05 * q], [x, top - down * q, -0.05 * q]], 0.004 * q, brass); kit.turned([[0, 0], [0.022, 0], [0.022, 0.17], [0, 0.18]].map(([a, h]) => [a * q, h * q]), { at: [x, top - (down + 0.17) * q, -0.05 * q], ...iron }); }
    return { face: y, faces: 1 };
}
