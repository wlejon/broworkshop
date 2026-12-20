// chair.js — what one sits down on out of doors: a chair, a bench if it is
// wide, and with `rocks` a rocking chair, all of it the part 'rocker', which
// sways (the role) about the middle of the round its runners are cut from.
import { known } from "/app/make/parts.js";

const on = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/** Make the chair `o` with `kit`, its front to +z. Returns { seat: how high it is, seats }. */
export function chair(kit, o, want, say) {
    known(o, 'chair', ['wide', 'high', 'arms', 'rocks', 'of', 'tint', 'cushion'], say);
    const wide = want.number(o.wide ?? 0.56, "chair's wide", 0.4, 4), tall = want.number(o.high ?? 1.05, "chair's high", 0.7, 2.4), wood = { of: o.of ?? 'oak', ...(o.tint ? { tint: o.tint } : {}) }, rocks = !!o.rocks, arms = o.arms !== false, R = 1.15;
    if (o.cushion) want.light(o.cushion, "chair's cushion");
    const w = wide / 2, d = 0.23, up = 0.43, under = [-w, w].flatMap((x) => [-d, d].map((z) => kit.ground(x, z))), base = Math.max(...under, kit.ground(0, 0));

    /** It, with `k`, its own y 0 where it stands. */
    const make = (k, y0) => {
        const at = (x, y, z) => [x, y0 + y, z], foot = (x, z) => (rocks ? R - Math.sqrt(R * R - z * z) + 0.045 : kit.ground(x, z) - base - 0.06);
        const lean = (y) => -d - 0.02 - 0.2 * (y - up) / (tall - up) * (tall - up > 0.3 ? 1 : 0.6);
        for (const x of [-w + 0.03, w - 0.03]) {
            k.beam(at(x, foot(x, d), d), at(x, arms ? up + 0.23 : up - 0.03, d - 0.005), { wide: 0.05, ...wood });
            k.beam(at(x, foot(x, -d), -d - 0.03), at(x, up, lean(up)), { wide: 0.05, ...wood });
            k.beam(at(x, up - 0.02, lean(up)), at(x, tall - 0.03, lean(tall)), { wide: 0.05, ...wood });
            k.beam(at(x, up - 0.06, -d), at(x, up - 0.06, d), { wide: 0.035, thick: 0.07, ...wood });
            k.beam(at(x, 0.2, -d - 0.02), at(x, 0.2, d), { wide: 0.026, round: true, ...wood });
            if (arms) k.beam(at(x, up + 0.245, lean(up + 0.24)), at(x, up + 0.235, d + 0.07), { wide: 0.075, thick: 0.03, ...wood });
            if (rocks) { const run = on(-0.43, 0.4, 14); for (let i = 0; i < 14; i++) { const [a, b] = [run[i], run[i + 1] + 0.004].map((z) => at(x, R - Math.sqrt(R * R - z * z) + 0.024, z)); k.beam(a, b, { wide: 0.044, thick: 0.05, ...wood }); } }
        }
        if (wide > 1.5) for (const z of [-d, d]) k.beam(at(0, kit.ground(0, z) - base - 0.06, z), at(0, up - 0.03, z), { wide: 0.05, ...wood });
        for (const z of [-d + 0.02, d - 0.02]) k.beam(at(-w + 0.03, up - 0.07, z), at(w - 0.03, up - 0.07, z), { wide: 0.03, thick: 0.07, ...wood });
        for (let i = 0; i < 5; i++) { const z = -d + 0.02 + i * (2 * d + 0.02) / 5; k.box([wide + 0.02, 0.022, 0.085], { at: at(0, up - 0.012, z + 0.03), ease: 0.006, ...wood }); }
        k.beam(at(-w + 0.02, tall - 0.06, lean(tall - 0.06)), at(w - 0.02, tall - 0.06, lean(tall - 0.06)), { wide: 0.1, thick: 0.032, tilt: 0, ...wood });
        k.beam(at(-w + 0.03, up + 0.09, lean(up + 0.09)), at(w - 0.03, up + 0.09, lean(up + 0.09)), { wide: 0.06, thick: 0.026, ...wood });
        const slats = Math.max(4, Math.round((wide - 0.1) / 0.085));
        for (let i = 0; i < slats; i++) { const x = ((i + 0.5) / slats - 0.5) * (wide - 0.1); k.beam(at(x, up + 0.08, lean(up + 0.08)), at(x, tall - 0.08, lean(tall - 0.08)), { wide: rocks || wide < 0.9 ? 0.02 : 0.04, thick: 0.016, round: rocks, ...wood }); }
        if (o.cushion) k.box([wide - 0.12, 0.075, 2 * d - 0.04], { at: at(0, up + 0.035, 0.01), ease: 0.035, of: 'cloth', tint: o.cushion });
    };
    if (rocks) kit.part('rocker', { at: [0, base + R, 0] }, (k) => make(k, -R)); else make(kit, base);
    const seats = Math.max(1, Math.min(6, Math.round(wide / 0.62)));
    for (let i = 0; i < seats; i++) kit.spot(seats > 1 ? `seat ${i + 1}` : 'seat', [((i + 0.5) / seats - 0.5) * (wide - 0.08), base, 0.02], { seat: up + (o.cushion ? 0.07 : 0), ...(rocks ? { part: 'rocker' } : {}) });
    return { seat: base + up, seats };
}
