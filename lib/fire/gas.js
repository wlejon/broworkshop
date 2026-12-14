// gas.js — a fire's gas (shaders/gas.bk) stepped on the GPU: what wood
// gives off, burning, rising and glowing over a grid of cells standing on
// the fire's foot. Places are in m from the grid's foot, y up.
import { glowTexture } from "/lib/fire/glow.js";

const NAMES = ['flux', 'flux_smoke', 'mix', 'carry_flow', 'sharpen_flow', 'burn', 'push', 'spread', 'light', 'lighter', 'press', 'coarsen', 'refine', 'clear', 'settle', 'show', 'meter', 'probe'];
const MAX_SOURCES = 256, MAX_PROBES = 512;
const ROW = 16;   // the meter's floats a row (gas.bk's ROW)

const compiled = new Map();
/** gas.bk compiled, with any of its @knobs set otherwise. */
async function module(knobs = {}) {
    const key = JSON.stringify(knobs);
    if (!compiled.has(key)) {
        compiled.set(key, (async () => bro.kernel.compileAsync(await (await fetch('/lib/fire/shaders/gas.bk')).text(), { file: 'gas.bk', knobs }))());
    }
    return compiled.get(key);
}

/**
 * A grid of `cell` m cells (NX x NY x NZ of them, gas.bk's); `knobs` sets
 * any of gas.bk's @knobs otherwise.
 * step(dt, sources, wind) moves it on; each source is
 * { at: [x, y, z], r, fuel (kg/s), heat ((T - T0) / 1000 K), pale (kg/s),
 * along: [x, y, z] } (along, if given, half the stretch it lies along: it
 * gives within r of the line from at - along to at + along).
 */
export async function createGas({ cell = 0.02, knobs = {} } = {}) {
    const m = await module(knobs);
    const { NX, NY, NZ, T0, HEAT, SHOW_HEAT, SHOW_SOOT, FASTEST } = m.consts, cells = NX * NY * NZ, size = [NX, NY, NZ];
    const k = Object.fromEntries(NAMES.map((n) => [n, m.kernel(`k_${n}`)]));
    const wide = () => bro.kernel.createBuffer(cells * 16), thin = (n = cells) => bro.kernel.createBuffer(n * 4);
    // (The gas starts as the still air's: its density, nothing in it.)
    const air = new Float32Array(cells * 4);
    for (let i = 0; i < cells; i++) air[4 * i] = m.consts.RHO0;
    let vel = wide(), gas = bro.kernel.createBuffer(air);
    const a = wide(), b = wide(), c = wide(), d = wide(), swell = bro.kernel.createBuffer(cells * 8), show = bro.kernel.createBuffer(cells * 8), pale = thin();
    const sourceBuf = bro.kernel.createBuffer(MAX_SOURCES * 48), sourceData = new Float32Array(MAX_SOURCES * 12);
    // (The pale smoke, kg/m3, its own store carried as the gas is; and two to step it through.)
    const smoke = wide(), smokeA = wide(), smokeB = wide();
    const rows = bro.kernel.createBuffer(NY * ROW * 4), glow = bro.kernel.createBuffer(glowTexture().data);
    const lightRows = bro.kernel.createBuffer(NY * ROW * 4), lit = [];
    let shone = null;
    const probeAt = bro.kernel.createBuffer(MAX_PROBES * 16), probeOut = bro.kernel.createBuffer(MAX_PROBES * 16), asked = [];
    let answered = null;
    const levels = [0, 1, 2, 3].map((l) => {
        const at = size.map((s) => s >> l), n = at[0] * at[1] * at[2];
        return { at, h: cell * 2 ** l, p: thin(n), q: thin(n), spread: thin(n), b: thin(n) };
    });

    // How many cells' middles lie within r of a place (as gas.bk's k_burn
    // finds them), so that a source gives all it gives however it lies on them.
    // (Within r of the line from it `ax` either way.)
    const cellsWithin = ([px, py, pz], r, [ax, ay, az] = [0, 0, 0]) => {
        let n = 0;
        const aa = ax * ax + ay * ay + az * az;
        const lo = (p, a, half) => Math.max(0, Math.floor((p - Math.abs(a) - r) / cell + half)), hi = (p, a, half, N) => Math.min(N - 1, Math.ceil((p + Math.abs(a) + r) / cell + half));
        for (let z = lo(pz, az, (NZ - 1) / 2); z <= hi(pz, az, (NZ - 1) / 2, NZ); z++) {
            for (let y = lo(py, ay, -0.5); y <= hi(py, ay, -0.5, NY); y++) {
                for (let x = lo(px, ax, (NX - 1) / 2); x <= hi(px, ax, (NX - 1) / 2, NX); x++) {
                    let dx = (x - (NX - 1) / 2) * cell - px, dy = (y + 0.5) * cell - py, dz = (z - (NZ - 1) / 2) * cell - pz;
                    const t = aa > 1e-12 ? Math.min(Math.max((dx * ax + dy * ay + dz * az) / aa, -1), 1) : 0;
                    dx -= t * ax; dy -= t * ay; dz -= t * az;
                    if (dx * dx + dy * dy + dz * dz <= r * r) n++;
                }
            }
        }
        return Math.max(n, 1);
    };
    // (On the finest level, the open cells about the grid hold no pressure.)
    const sweep = ({ at, h, p, q, spread, b }, n, fine) => {
        for (let i = 0; i < n; i += 2) {
            k.press.dispatch(at, p, b, spread, q, ...at, h, fine);
            k.press.dispatch(at, q, b, spread, p, ...at, h, fine);
        }
    };
    // (Each level's lightness first, from the gas's.)
    const lighten = () => {
        k.light.dispatch(size, gas, levels[0].b);
        for (let l = 1; l < levels.length; l++) k.lighter.dispatch(levels[l].at, levels[l - 1].b, levels[l].b, ...levels[l - 1].at);
    };
    const solve = (l) => {
        const here = levels[l], next = levels[l + 1], fine = l === 0 ? 1 : 0;
        if (!next) return sweep(here, 12, fine);
        sweep(here, 2, fine);
        k.coarsen.dispatch(next.at, here.p, here.b, here.spread, next.spread, ...here.at, here.h, fine);
        k.clear.dispatch(next.at, next.p);
        solve(l + 1);
        k.refine.dispatch(here.at, next.p, here.p, ...here.at, fine);
        sweep(here, 2, fine);
    };

    let owed = 0;    // s it has yet to step
    const gasGrid = {
        cell, size, consts: m.consts,
        /** Its stores, for other kernels to read: the flow on its cells' faces, and its gas (gas.bk's). */
        stores: { vel, gas },
        /** The grid's extent, m: [wide, tall, deep]. */
        extent: [NX * cell, NY * cell, NZ * cell],
        /** What fire.bk samples, as setShaderTexture takes it. */
        texture: { buffer: show, width: NX, height: NY, depth: NZ, channels: 4, format: 'unorm16' },
        /** Its scales, for the shader: heat at a shown 1, soot at a shown 1 (as its root). */
        showScale: [SHOW_HEAT, SHOW_SOOT],
        /**
         * dt s on, with the given sources, the air beyond it moving at [x,
         * z] m/s: in even steps of `substep` s, what is left over carried to
         * the next (so that what it burns in a step, which its light and
         * its meter read, is the same however the frames come).
         */
        step(dt, sources, [wx, wz] = [0, 0], { substep = 1 / 120, cycles = 2 } = {}) {
            owed = Math.min(owed + dt, 0.1);
            const steps = Math.floor(owed / substep + 1e-6);
            if (!steps) return;
            owed -= steps * substep;
            const count = Math.min(sources.length, MAX_SOURCES);
            for (let i = 0; i < count; i++) {
                const s = sources[i], r = Math.max(s.r, 0.7 * cell), ax = s.along ?? [0, 0, 0];
                sourceData.set([s.at[0], s.at[1], s.at[2], r, s.fuel ?? 0, s.heat ?? 0, s.pale ?? 0, 1 / (cellsWithin(s.at, r, ax) * cell ** 3), ax[0], ax[1], ax[2], 0], 12 * i);
            }
            if (count) sourceBuf.write(sourceData.subarray(0, 12 * count));
            const [top] = levels, h = substep;
            bro.kernel.batch(() => {
                for (let i = 0; i < steps; i++) {
                    // (The gas through the faces in steps short enough
                    // that at the fastest none crosses a third of a cell.)
                    const fluxes = Math.max(2, 2 * Math.ceil(FASTEST * h / cell * 1.5));
                    k.flux.dispatch(size, vel, gas, c, h / fluxes, cell);
                    for (let j = 1; j < fluxes; j++) k.flux.dispatch(size, vel, j & 1 ? c : a, j & 1 ? a : c, h / fluxes, cell);
                    // (Its smoke as its gas, so none is made or lost on the way.)
                    k.flux_smoke.dispatch(size, vel, smoke, smokeB, h / fluxes, cell);
                    for (let j = 1; j < fluxes; j++) k.flux_smoke.dispatch(size, vel, j & 1 ? smokeB : smokeA, j & 1 ? smokeA : smokeB, h / fluxes, cell);
                    k.mix.dispatch(size, vel, a, b, h, cell);
                    // (The flow on itself, sharpened as the gas is.)
                    k.carry_flow.dispatch(size, vel, vel, a, h, cell);
                    k.carry_flow.dispatch(size, vel, a, c, -h, cell);
                    k.sharpen_flow.dispatch(size, vel, a, c, d, h, cell);
                    k.burn.dispatch(size, d, b, smokeA, sourceBuf, gas, smoke, swell, pale, count, h, cell);
                    k.push.dispatch(size, d, gas, pale, a, h, cell, wx, wz);
                    k.spread.dispatch(size, a, swell, top.spread, cell);
                    lighten();
                    for (let j = 0; j < cycles; j++) solve(0);
                    k.settle.dispatch(size, a, top.p, top.b, vel, cell);
                }
                k.show.dispatch(size, vel, gas, swell, show);
            });
        },
        /**
         * Its rows summed, now: per height (each `cell` m), the heat its
         * burning gives (W), the light it radiates (W), its heat on the centre
         * line (K over T0), its speed up there (m/s), the soot's visible glow
         * (W), soot (kg), fuel unburnt (kg), pale smoke (kg).
         */
        meter() {
            k.meter.dispatch([NY], vel, gas, swell, glow, rows, cell);
            const out = new Float32Array(NY * ROW);
            rows.read(out);
            const get = (j) => Float32Array.from({ length: NY }, (_, y) => out[ROW * y + j]);
            return {
                heat: get(0), light: get(1), centre: get(2), up: get(3), seen: get(4), soot: get(5), fuel: get(6), pale: get(7),
                red: get(8), green: get(9), blue: get(10), paleUp: get(11), sootUp: get(12), fvMost: get(13),
            };
        },
        /**
         * The whole of the gas now, for a close look: a cell's [heat ((T - T0) /
         * 1000 K), fuel, soot (mass fractions), share of its oxygen spent].
         */
        readGas() {
            const out = new Float32Array(cells * 4);
            gas.read(out);
            for (let i = 0; i < out.length; i += 4) {
                const rho = out[i];
                out[i] = (m.consts.RHO0 * T0 / rho - T0) / 1000;
                out[i + 1] /= rho; out[i + 2] /= rho; out[i + 3] /= rho;
            }
            return out;
        },
        RHO0: m.consts.RHO0,
        /** How far its flow is from making the room its heat asks (1/s), its largest and mean: the pressure's miss. */
        miss() {
            k.spread.dispatch(size, vel, swell, b, cell);
            const out = new Float32Array(cells); b.read(out);
            let big = 0, all = 0; for (const v of out) { big = Math.max(big, Math.abs(v)); all += Math.abs(v); }
            return [big, all / cells];
        },
        /**
         * The gas at places (Float32Array, x y z w a place, m from the grid's
         * foot, at most MAX_PROBES), as of the last asked for that the GPU has
         * answered, a frame or two late, without waiting: per place its heat
         * (K), how fast it burns (W/m3), its share of the air's oxygen, its
         * upward flow (m/s); as { values, tag }, `tag` what was given with
         * the places it answers. Null until the first answer.
         */
        probe(places, count = places.length / 4, tag = null) {
            count = Math.min(count, MAX_PROBES);
            if (count) {
                probeAt.write(places.subarray(0, 4 * count));
                k.probe.dispatch([MAX_PROBES], vel, gas, swell, probeAt, probeOut, count, cell);
                asked.push({ back: probeOut.readLater(0, count * 16), count, tag });
            }
            while (asked.length && asked[0].back.ready) {
                const { back, count: n, tag: t } = asked.shift();
                const values = new Float32Array(n * 4);
                back.read(values);
                back.release();
                answered = { values, tag: t };
            }
            return answered;
        },
        /**
         * The light its soot gives, as of the last asked for that the GPU has
         * answered, without waiting: { rgb: luminous intensity, cd, linear
         * sRGB; at: its middle's height (m), weighted by it }. Null until
         * the first answer.
         */
        glow() {
            k.meter.dispatch([NY], vel, gas, swell, glow, lightRows, cell);
            lit.push(lightRows.readLater(0, NY * ROW * 4));
            while (lit.length && lit[0].ready) {
                const back = lit.shift(), out = new Float32Array(NY * ROW);
                back.read(out);
                back.release();
                const rgb = [0, 0, 0];
                let lum = 0, at = 0;
                for (let y = 0; y < NY; y++) {
                    for (let c = 0; c < 3; c++) rgb[c] += out[ROW * y + 8 + c];
                    lum += out[ROW * y + 4];
                    at += out[ROW * y + 4] * (y + 0.5) * cell;
                }
                shone = { rgb, at: lum > 0 ? at / lum : 0 };
            }
            return shone;
        },
        maxProbes: MAX_PROBES,
        maxSources: MAX_SOURCES,
        /** Its velocity now, [x, y, z, pale smoke] a cell. */
        readVel() { const out = new Float32Array(cells * 4); vel.read(out); return out; },
        T0, HEAT,
    };
    return gasGrid;
}
