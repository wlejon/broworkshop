// fires.js — the fires among a set of pieces of wood (wood.js): each a grid
// of gas (gas.js) standing where wood began to burn, fed what the wood in it
// gives off and telling the wood what the gas about it is, drawn (look.js)
// and lighting the place about it. A piece burning outside every fire starts
// one where it lies; a fire with nothing burning in it goes out.

import { createGas } from "/lib/fire/gas.js";
import { createFlames } from "/lib/fire/look.js";
import { embersLight } from "/lib/fire/wood.js";
import { createSparks } from "/lib/fire/sparks.js";
import { createFireSound } from "/lib/fire/sound.js";
import { sootGlow, glowTexture, GLOW_FROM, GLOW_TO, GLOW_N } from "/lib/fire/glow.js";

const T0 = 290;
// Sparks a second off a m2 of char at its hottest under flame.
const SPARKS_PER_M2 = 8;
// A hot surface's luminance, cd/m2 linear sRGB and its luminance (glow.js's
// table: soot's, whose emissivity at 550 nm a black body's matches).
const table = glowTexture().data;
const glowAt = (T) => {
    const u = (T - GLOW_FROM) / (GLOW_TO - GLOW_FROM) * (GLOW_N - 1);
    if (u <= 0) return [0, 0, 0, 0];
    const i = Math.min(Math.floor(u), GLOW_N - 2), f = Math.min(u - i, 1);
    return [0, 1, 2, 3].map((c) => table[4 * i + c] * (1 - f) + table[4 * i + 4 + c] * f);
};
const rotate = ([x, y, z, w], [vx, vy, vz]) => {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};

/**
 * Fires in `scene` (or none drawn, without one), at most `most` at once, on
 * ground at height `ground`. Each wood entry is { piece, pose: [x, y, z, qx,
 * qy, qz, qw] (its middle, its length along its y), carried }.
 */
export async function createFires({ scene = null, audio = null, most = 3, cell = 0.02, ground = 0, knobs = {} } = {}) {
    const fires = [];
    const spare = [];   // grids of fires gone out, kept to be lit again
    const tint = (() => { const c = sootGlow(1300), m = Math.max(...c); return c.map((v) => v / m); })();

    async function start(at) {
        const gas = spare.pop() ?? await createGas({ cell, knobs });
        const foot = [at[0], ground, at[2]];
        const fire = { gas, foot, quiet: 0, power: 0, flames: null, light: null, places: new Float32Array(gas.maxProbes * 4), t: 0 };
        if (scene) {
            fire.flames = await createFlames(scene, gas, foot);
            fire.sparks = await createSparks(scene, gas, foot);
            fire.light = scene.createLight({ type: 'point', color: tint, intensity: 0, range: 25, radius: 0.2, castsShadow: true, position: [foot[0], foot[1] + 0.3, foot[2]] });
            fire.over = scene.createLight({ type: 'point', color: tint, intensity: 0, range: 25, radius: 0.4, castsShadow: false, position: [foot[0], foot[1] + 0.6, foot[2]] });
        }
        if (audio) {
            fire.sound = createFireSound(audio, foot);
            fire.lumMean = 0;
        }
        fires.push(fire);
        return fire;
    }
    const within = (fire, p) => {
        const [w, hgt, d] = fire.gas.extent, m = 4 * cell;
        return Math.abs(p[0] - fire.foot[0]) < w / 2 - m && Math.abs(p[2] - fire.foot[2]) < d / 2 - m && p[1] - fire.foot[1] < hgt * 0.5;
    };

    // `n` sparks off wood `r` m round at `at`, at `heat` K or about it, thrown
    // out at up to `fast` m/s: specks of a few tenths of a mm, most small.
    const fling = (f, at, r, n, heat, fast = 0.8) => {
        // (Heard as it is seen: a crack, or a burst's pop.)
        f.sound?.crack(at, n);
        if (!f.sparks) return;
        for (let k = 0; k < n; k++) {
            const a = 2 * Math.PI * Math.random(), out = fast * Math.random();
            f.sparks.spark({
                at: [at[0] + (Math.random() - 0.5) * r, at[1] + r, at[2] + (Math.random() - 0.5) * r],
                v: [out * Math.cos(a), 0.3 + fast * Math.random(), out * Math.sin(a)],
                heat: Math.max(heat, 1000) + 150 * Math.random(), r: 0.00012 * Math.exp(1.6 * Math.random()),
            });
        }
    };
    let starting = null;
    return {
        fires,
        /**
         * dt s on, for `wood` (see above), the breeze [x, z] m/s. Each
         * piece's segments are heated by what is about them, and give the
         * fire they lie in what they give off.
         */
        async step(dt, wood, wind = [0, 0]) {
            // Where every segment is.
            const places = wood.map(({ piece, pose }) => piece.segs.map((_, i) => {
                const a = rotate(pose.slice(3), [0, piece.along(i), 0]);
                return [pose[0] + a[0], pose[1] + a[1], pose[2] + a[2]];
            }));
            // Which fire each lies in; one burning in none starts one.
            const home = wood.map((w, p) => places[p].map((q) => (w.carried ? null : fires.find((f) => within(f, q)) ?? null)));
            if (!starting && fires.length < most) {
                for (const [p, w] of wood.entries()) {
                    if (w.carried) continue;
                    // (Not beside a fire: what rolls out of one is still its.)
                    const i = w.piece.segs.findIndex((s, j) => !home[p][j] && (s.fuel > 2e-5 || s.Ts > 700 || s.torchFor > 0) &&
                        fires.every((f) => Math.hypot(places[p][j][0] - f.foot[0], places[p][j][2] - f.foot[2]) > 0.9));
                    if (i >= 0) {
                        starting = start(places[p][i]).then(() => { starting = null; }, (e) => { console.error(`fires: a fire would not start: ${e?.stack ?? e}`); });
                        break;
                    }
                }
            }
            // The light of the embers and of each fire's flames on each segment.
            const ember = embersLight(wood.map((w) => w.piece), places);
            // Each flaming segment's flame: as tall as its heat makes it
            // (0.2 Q^0.4 m, Q in kW, as Heskestad's for a small fire), and
            // widening up it. What stands in one is lapped by it, and lit.
            const flames = [];
            wood.forEach((w, p) => w.piece.segs.forEach((s, i) => {
                if (s.flaming && !w.carried) flames.push({ at: places[p][i], tall: 0.2 * (s.fuel * 15e3) ** 0.4, r: s.r });
            }));
            // And the flames of a fire, together: as tall as all its heat
            // makes them (Heskestad's), as wide as what flames under them.
            const merged = fires.map((f) => {
                const at = flames.filter((g) => within(f, g.at));
                if (at.length < 2) return null;
                const c = [0, 1, 2].map((k) => at.reduce((a, g) => a + g.at[k], 0) / at.length);
                // (No narrower than a fire of its heat stands: its flames
                // spread past what burns under them.)
                const D = Math.max(2 * Math.sqrt(at.reduce((a, g) => a + (g.at[0] - c[0]) ** 2 + (g.at[2] - c[2]) ** 2, 0) / at.length) + 0.05, 0.08 * (f.power / 1000) ** 0.4);
                const base = Math.min(...at.map((g) => g.at[1]));
                return { c, D, base, tall: Math.max(0.235 * (f.power / 1000) ** 0.4 - 1.02 * D, 0) };
            }).filter(Boolean);
            const lapped = (q) => {
                let most = 0;
                for (const m of merged) {
                    const up = q[1] - m.base, across = Math.hypot(q[0] - m.c[0], q[2] - m.c[2]);
                    if (up >= 0 && up <= m.tall && across < 0.5 * m.D * (1 - 0.4 * up / m.tall) + 0.03) most = Math.max(most, 1 - 0.6 * up / m.tall);
                }
                for (const f of flames) {
                    if (f.at === q) continue;
                    const up = q[1] - f.at[1] + f.r, across = Math.hypot(q[0] - f.at[0], q[2] - f.at[2]);
                    if (up < 0 || up > f.tall) continue;
                    const wide = f.r + 0.02 + 0.2 * up;
                    if (across < wide) most = Math.max(most, 1 - 0.6 * up / f.tall);
                }
                return most;
            };
            const near = (q) => flames.some((f) => f.at !== q && (f.at[0] - q[0]) ** 2 + (f.at[1] - q[1]) ** 2 + (f.at[2] - q[2]) ** 2 < 0.05 * 0.05);
            for (const [p, { piece, carried }] of wood.entries()) {
                piece.step(dt, (i) => {
                    const lap = lapped(places[p][i]);
                    let q = ember[p][i] + 25e3 * lap;
                    // (Outside the flames, their light: a fifth of their
                    // power, from a third of the way up them; within them,
                    // their lapping has it.)
                    if (lap === 0) {
                        for (const f of fires) {
                            const tall = Math.max(0.15, 0.235 * (f.power / 1000) ** 0.4 - 0.3), c = [f.foot[0], f.foot[1] + tall / 3, f.foot[2]];
                            const [x, y, z] = places[p][i], d2 = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2;
                            q += 0.2 * f.power / (4 * Math.PI * Math.max(d2, 0.09));
                        }
                    }
                    return Math.min(q, 60e3);
                }, (i) => piece.segs[i].torchFor > 0 || near(places[p][i]) || lapped(places[p][i]) > 0, carried);
            }
            // Each fire: its wood's gas in, the gas about its wood out.
            // (Each segment's half length, along its piece.)
            const halves = wood.map(({ piece, pose }) => rotate(pose.slice(3), [0, piece.length / piece.n / 2, 0]));
            for (const f of [...fires]) {
                const sources = [], tags = [];
                let power = 0, n = 0;
                for (const [p, { piece }] of wood.entries()) {
                    piece.segs.forEach((s, i) => {
                        if (home[p][i] !== f) return;
                        const [x, y, z] = places[p][i], at = [x - f.foot[0], y - f.foot[1], z - f.foot[2]];
                        if (n < f.gas.maxProbes) { f.places.set([...at, 0], 4 * n); tags.push([p, i]); n++; }
                        if ((s.fuel > 0 || s.steam > 0) && sources.length < f.gas.maxSources) {
                            // (A flame on it hands the grid its gas alight.)
                            sources.push({ at, along: halves[p], r: s.r + 0.5 * cell, fuel: s.fuel, heat: s.flaming ? 1.0 : (s.gives - T0) / 1000, pale: s.steam });
                            // (Its power: the heat in all the fuel its wood
                            // gives, which its flames burn, whichever wood
                            // they stand on.)
                            power += s.fuel * 15e6;
                        }
                        // A match held to it: its own small flame, under it.
                        if (s.torchFor > 0 && sources.length < f.gas.maxSources) {
                            sources.push({ at: [at[0], Math.max(at[1] - s.r, 0.5 * cell), at[2]], r: 1.5 * cell, fuel: 300 / 15e6, heat: 1.0, pale: 0 });
                        }
                    });
                }
                f.power += (power - f.power) * Math.min(1, dt / 0.5);
                // The light of its wood's glowing surfaces: a patch of area A
                // at a luminance L shows, on the mean over the ways it can
                // face, A/4 of it.
                const embers = [0, 0, 0];
                let emberAt = 0, emberLum = 0;
                for (const [p, { piece }] of wood.entries()) {
                    piece.segs.forEach((s, i) => {
                        if (home[p][i] !== f || s.Ts < 700 || s.r <= 0.002) return;
                        const L = glowAt(s.Ts), A = piece.area(i) * (1 - 0.75 * s.ash) / 4 * 0.9;
                        for (let c = 0; c < 3; c++) embers[c] += L[c] * A;
                        emberLum += L[3] * A;
                        emberAt += L[3] * A * (places[p][i][1] - f.foot[1]);
                    });
                }
                f.gas.step(dt, sources, wind);
                // (What it handed its gas this step, kg/s of fuel, and in how many sources.)
                f.handed = { fuel: sources.reduce((a, s) => a + s.fuel, 0), sources: sources.length, dt };
                const back = f.gas.probe(f.places, n, tags);
                if (back) {
                    back.tag.forEach(([p, i], k) => {
                        const s = wood[p]?.piece.segs[i];
                        if (s) s.gas = Array.from(back.values.subarray(4 * k, 4 * k + 4));
                    });
                }
                f.t += dt;
                // Its light: what its flames' soot and its embers give, cd
                // (the flames as its gas has them: they flicker as it does).
                const shone = f.gas.glow() ?? { rgb: [0, 0, 0], at: 0 };
                const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], flameLum = lum(shone.rgb);
                f.shines = shone.rgb.map((c, k) => c + embers[k]);
                const heart = [0, Math.max((shone.at * flameLum + emberAt) / Math.max(flameLum + emberLum, 1e-6), 0.05), 0];
                if (f.flames) f.flames.update(f.t, { fire: f.shines, heart });
                // Its sparks: specks its hot char flings off, as many as
                // its area makes (a few a second from a fire of 100 kW),
                // and bursts from wood still boiling its water, which pops.
                if (f.sparks || f.sound) {
                    for (const [p, { piece }] of wood.entries()) {
                        piece.segs.forEach((s, i) => {
                            if (home[p][i] !== f || s.r <= 0.002) return;
                            const hot = s.char > 0.0005 ? Math.min(Math.max((s.Ts - 900) / 300, 0), 1) : 0;
                            if (hot > 0 && Math.random() < SPARKS_PER_M2 * piece.area(i) * hot * (s.flaming ? 1 : 0.3) * dt) {
                                fling(f, places[p][i], s.r, 1, s.Ts);
                            }
                            if (s.steam > 2e-6 && Math.random() < 0.03 * dt) fling(f, places[p][i], s.r, 4 + Math.floor(8 * Math.random()), Math.max(s.Ts, 900), 3);
                        });
                    }
                    f.sparks?.step(dt, scene.cameraEye);
                }
                // Its roar as loud as it burns, swelling as its light flares
                // over its mean of the last few seconds; its hiss its steam's.
                if (f.sound) {
                    const lumNow = lum(f.shines);
                    f.lumMean += (lumNow - f.lumMean) * Math.min(1, dt / 3);
                    let steam = 0;
                    for (const [p, { piece }] of wood.entries()) piece.segs.forEach((s, i) => { if (home[p][i] === f) steam += s.steam; });
                    f.sound.update(dt, { power: f.power, flare: f.lumMean > 0 ? lumNow / f.lumMean : 1, steam });
                }
                if (f.light) {
                    const top = Math.max(...f.shines, 1e-6), color = f.shines.map((c) => c / top);
                    // (Its flames stand tall over what is low about them: what of
                    // their light comes from above a stone's or a stick's height
                    // reaches past it, so nothing low is black behind. That share,
                    // the taller they stand, from high in them, unshadowed; the
                    // rest from their heart, shadowed.)
                    const tall = Math.max(0.15, 0.235 * (f.power / 1000) ** 0.4 - 0.3), over = Math.min(Math.max(tall / (tall + 0.7), 0.15), 0.45);
                    f.light.color = color;
                    f.light.intensity = top * (1 - over);
                    f.light.position = [f.foot[0] + heart[0], f.foot[1] + heart[1], f.foot[2] + heart[2]];
                    // (As large as its flames, half their height, about an eighth of
                    // Q^0.4 m: its shadows as soft as theirs, a stone's fading out
                    // within a few of its heights.)
                    f.light.radius = Math.min(Math.max(0.12 * (f.power / 1000) ** 0.4, 0.1), 0.9);
                    f.over.color = color;
                    f.over.intensity = top * over;
                    f.over.position = [f.foot[0], f.foot[1] + Math.max(heart[1], 0.6 * tall), f.foot[2]];
                }
                // Out, once nothing in it has burnt for a while.
                f.quiet = power > 0 ? 0 : f.quiet + dt;
                if (f.quiet > 12) {
                    fires.splice(fires.indexOf(f), 1);
                    f.flames?.node.destroy();
                    f.sparks?.destroy();
                    f.sound?.destroy();
                    f.light?.destroy();
                    f.over?.destroy();
                    spare.push(f.gas);
                }
            }
            // A segment in no fire feels only the night air.
            wood.forEach((w, p) => w.piece.segs.forEach((s, i) => { if (!home[p][i]) s.gas = null; }));
        },
        /**
         * `n` sparks flung from `at` (wood `r` m round, at `heat` K) in the
         * fire it lies in, as a piece breaking there throws them.
         */
        fling(at, n, heat = 1100, r = 0.01) {
            const f = fires.find((f) => within(f, at));
            if (f) fling(f, at, r, n, heat, 1.5);
        },
        /** Once a fire being started has its grid (a script that never yields awaits it). */
        settled() { return starting ?? Promise.resolve(); },
        /** How much heat they all give, W. */
        get power() { return fires.reduce((a, f) => a + f.power, 0); },
    };
}
