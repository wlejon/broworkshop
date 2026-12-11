// clam.js — a giant clam, wedged in the rock with its folds to the light: two
// fluted valves, and the mantle that lies out over their rims. clam.bk
// colours it, and shuts it on one who comes near.
import { grid } from "/lib/nature/build.js";
import { noise } from "/lib/nature/noise.js";
import { joined } from "/app/corals.js";

const TAU = 2 * Math.PI, WIDE = 1.25, TALL = 0.27, FOLDS = 5;

/**
 * Its hinge at the origin, its gape up +Y, its length along x. A vertex's
 * colour: x how far it is from the hinge (a valve) or from the slit (the
 * mantle), y how open it lies, z how far over in the gape it is (-1 to 1, as
 * 0 to 1), w 0 for a valve and 1 for the mantle.
 */
export function clam(seed, level) {
    const across = [96, 48, 20][level], up = [14, 7, 4][level], own = seed * 3.7;
    const far = (a) => TALL * (1 - 0.1 * (a / WIDE) ** 2 + 0.03 * noise(a * 2 + own, 0.5, 0.5)), fold = (a) => Math.cos(a / (2 * WIDE) * FOLDS * TAU + 0.4 * noise(a * 1.5, own, 0.5));
    /** The middle between the valves at `a`, v of the way up, and how far each stands from it. */
    const middle = (a, v) => 0.036 * fold(a) * v * v, half = (a, v) => (0.1 * Math.sin(2.5 * v) ** 0.8 + 0.04 * v) * Math.cos(a) ** 0.7;
    const place = (o, a, v, z) => { const r = far(a) * v; o.p[0] = 1.2 * r * Math.sin(a); o.p[1] = r * Math.cos(a) - 0.085; o.p[2] = z; };
    const valve = (s) => grid(across, up, (u, v, o) => {
        const a = (1 - 2 * u) * s * WIDE;
        place(o, a, v, middle(a, v) + s * half(a, v));
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = v; o.c[1] = 0.25 + 0.75 * v; o.c[2] = 0.5 + 0.5 * s; o.c[3] = 0;
    });
    const mantle = grid(across, level === 2 ? 6 : 18, (u, v, o) => {
        const a = (2 * u - 1) * WIDE * 0.97, q = 2 * v - 1, out = Math.abs(q), over = Math.max(0, out - 0.78) / 0.22;
        place(o, a, 1, middle(a, 1) + q * half(a, 1) * (1.16 + 0.12 * Math.sin(a * 23 + own) * over));
        // It lies full in the gape, with a slit down its middle and a spout to one side; at its edge it frills, and hangs over the rim.
        const spout = Math.exp(-(((a + 0.5) / 0.11) ** 2) - (q / 0.3) ** 2), hole = Math.exp(-(((a + 0.5) / 0.05) ** 2) - (q / 0.12) ** 2);
        o.p[1] += (0.012 + 0.02 * (1 - q * q) - 0.035 * Math.exp(-((q / 0.06) ** 2)) * (1 - spout) + 0.035 * spout - 0.06 * hole + 0.011 * Math.sin(a * 23 + own) * out ** 3 - 0.03 * over * over) * Math.cos(a) ** 0.5;
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = out; o.c[1] = 1 - 0.8 * Math.max(hole, Math.exp(-((q / 0.05) ** 2))); o.c[2] = 0.5 + 0.5 * q; o.c[3] = 1;
    });
    return joined([valve(1), valve(-1), mantle]);
}
