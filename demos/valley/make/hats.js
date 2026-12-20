// hats.js — what a figure (figure.js) has on its head: each put together of the
// kit's own pieces, to its size, in the part 'head', which goes with it.
import { known } from "/app/make/parts.js";

const TAU = 2 * Math.PI;
/** The kinds of it, each with the colour it has if none is said. */
export const HATS = { pointed: [0.12, 0.11, 0.3], crown: [0.83, 0.6, 0.2], straw: [0.72, 0.58, 0.3], woolly: [0.55, 0.13, 0.1], felt: [0.26, 0.18, 0.11], helm: [0.6, 0.62, 0.65] };

/** Make the hat `o`, { kind, tint, trim }, for a head `size` m high and `wide` times as wide as is usual, its own y 0 at the top of that. */
export function hat(kit, o, { size: s, wide, hair }, want, say) {
    known(o, "figure's hat", ['kind', 'tint', 'trim'], say);
    const kind = o.kind ?? 'felt';
    if (!Object.hasOwn(HATS, kind)) throw new TypeError(`figure's hat's kind must be ${Object.keys(HATS).join(', ')}, not ${say(kind)}`);
    const tint = o.tint ? want.color(o.tint, "figure's hat's tint") : HATS[kind], trim = o.trim ? want.color(o.trim, "figure's hat's trim") : null, cloth = { of: 'cloth', tint }, r = s * (0.39 + (hair ? 0.04 : 0)) * (0.5 + 0.5 * wide), z = -0.025 * s;
    /** `v` heads in m, but no finer than a piece may be, on a figure a hand high. */
    const fine = (v) => Math.max(0.0015, v * s);
    const turned = (list, more) => kit.turned(list.map(([a, y]) => [a * r, y * s]), { at: [0, 0, z], ...more });
    /** A brim `wide` times as broad as its head, at `y`, let down by `droop` before and behind and up at its sides by `curl`. */
    const brim = (out, y, droop, curl, look) => {
        const rows = [0.94, 1.15, 0.5 * (1.15 + out), out].map((k) => Array.from({ length: 29 }, (_, i) => { const a = TAU * i / 28, q = (k - 0.94) / (out - 0.94); return [k * r * Math.sin(a), (y - droop * q * q * Math.cos(a) ** 2 + curl * q * q * Math.sin(a) ** 2) * s, z + 1.06 * k * r * Math.cos(a)]; }));
        kit.sheet(rows, { thick: fine(0.028), ...look });
    };
    kit.part('head', () => {
        if (kind === 'pointed') {
            // A tall cone, bent over near its tip, with its band.
            const on = Array.from({ length: 12 }, (_, i) => i / 11);
            kit.tube(on.map((t) => [0.1 * s * Math.sin(5 * t) * t, (-0.2 + 1.35 * t - 0.16 * t ** 3) * s, z - 0.42 * s * t ** 2.4]), on.map((t) => Math.max(fine(0), r * (1.03 * (1 - t) ** 0.95 + 0.035))), cloth);
            brim(1.95, -0.17, 0.1, 0.05, cloth);
            turned([[1.0, -0.17], [1.04, -0.17], [0.97, -0.06], [0.93, -0.06]], { of: 'cloth', tint: trim ?? [0.6, 0.45, 0.15] });
        } else if (kind === 'crown') {
            const gold = { of: 'gold', tint }, points = 8;
            turned([[0.98, -0.2], [1.05, -0.2], [1.05, -0.03], [0.98, -0.03]], gold);
            for (const y of [-0.2, -0.04]) kit.tube(Array.from({ length: 32 }, (_, i) => [1.04 * r * Math.sin(TAU * i / 32), y * s, z + 1.04 * r * Math.cos(TAU * i / 32)]), fine(0.016), { closed: true, ...gold });
            for (let i = 0; i < points; i++) {
                const a = TAU * i / points, at = (k, y) => [k * r * Math.sin(a), y * s, z + k * r * Math.cos(a)], w = 0.36 * r;
                kit.plate([[-w, -0.05 * s], [w, -0.05 * s], [0.25 * w, 0.06 * s], [0, 0.17 * s], [-0.25 * w, 0.06 * s]], { at: at(1.015, 0), yaw: a, thick: fine(0.02), ...gold });
                kit.ball(fine(0.026), { at: at(1.015, 0.185), ...gold });
                kit.ball([fine(0.035), fine(0.035), fine(0.02)], { at: at(1.06, -0.12), yaw: a, of: 'glass', tint: trim ?? (i % 2 ? [0.5, 0.02, 0.05] : [0.03, 0.1, 0.5]) });
            }
            kit.ball([0.97 * r, 0.16 * s, 0.97 * r], { at: [0, -0.06 * s, z], of: 'cloth', tint: [0.35, 0.03, 0.06] });
        } else if (kind === 'straw' || kind === 'felt') {
            const look = { of: kind === 'straw' ? 'thatch' : 'cloth', tint }, high = kind === 'straw' ? 0.16 : 0.24;
            turned([[1.04, -0.2], [1.02, high - 0.12], [0.92, high - 0.02], [0.6, high + 0.03], [0, high + 0.035]], look);
            brim(kind === 'straw' ? 2.15 : 1.6, -0.17, kind === 'straw' ? 0.1 : 0.03, kind === 'straw' ? 0 : 0.14, look);
            turned([[1.03, -0.18], [1.07, -0.18], [1.06, -0.09], [1.02, -0.09]], { of: 'cloth', tint: trim ?? (kind === 'straw' ? [0.55, 0.12, 0.1] : [0.1, 0.07, 0.05]) });
        } else if (kind === 'woolly') {
            turned([[1.0, -0.22], [1.05, -0.16], [1.03, 0], [0.86, 0.13], [0.5, 0.22], [0, 0.25]], cloth);
            kit.tube(Array.from({ length: 28 }, (_, i) => [1.04 * r * Math.sin(TAU * i / 28), -0.19 * s, z + 1.04 * r * Math.cos(TAU * i / 28)]), 0.06 * s, { closed: true, of: 'cloth', tint: trim ?? tint.map((v) => Math.min(1, 1.5 * v + 0.05)) });
            kit.ball(0.1 * s, { at: [0, 0.3 * s, z], of: 'cloth', tint: trim ?? [0.85, 0.82, 0.75] });
        } else {
            // A helm of steel, its ridge over the middle and a bar down before its nose.
            const steel = { of: 'steel', tint };
            const dome = [[1.08, -0.05], [1.02, 0.05], [0.9, 0.12], [0.72, 0.175], [0.5, 0.21], [0.25, 0.23], [0, 0.235]];
            turned([[1.03, -0.24], [1.07, -0.24], ...dome], steel);
            kit.tube(Array.from({ length: 32 }, (_, i) => [1.07 * r * Math.sin(TAU * i / 32), -0.23 * s, z + 1.07 * r * Math.cos(TAU * i / 32)]), fine(0.022), { closed: true, of: trim ? 'enamel' : 'gold', ...(trim ? { tint: trim } : {}) });
            kit.tube([...dome.map(([a, y]) => [a, y]), ...dome.slice(0, -1).reverse().map(([a, y]) => [-a, y])].map(([a, y]) => [0, (y + 0.008) * s, z + a * r]), fine(0.024), steel);
            kit.plate([[-0.04, -0.1], [0.04, -0.1], [0.05, -0.47], [0, -0.52], [-0.05, -0.47]].map(([x, y]) => [x * s, y * s]), { at: [0, 0, z + 1.13 * r], thick: fine(0.02), ...steel });
        }
    });
    return kind;
}
