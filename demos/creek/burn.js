// burn.js — the fire's gas as it moves: burn.bk's kernels stepped each frame
// on the GPU, and what they leave for flame.bk to show.
import { source } from "/app/build.js";

const NAMES = ['carry', 'sharpen', 'burn', 'spread', 'press', 'coarsen', 'refine', 'clear', 'settle', 'show'];

export async function createBurn() {
    const m = await bro.kernel.compileAsync(await source('burn'), { file: 'burn.bk' });
    const { NX, NY, NZ, CELL } = m.consts, cells = NX * NY * NZ, size = [NX, NY, NZ];
    const k = Object.fromEntries(NAMES.map((n) => [n, m.kernel(`k_${n}`)]));
    const wide = () => bro.kernel.createBuffer(cells * 16), thin = (n = cells) => bro.kernel.createBuffer(n * 4);
    let vel = wide(), gas = wide();
    const a = wide(), b = wide(), c = wide(), d = wide(), show = bro.kernel.createBuffer(cells * 8), light = bro.kernel.createBuffer(4);
    // The pressure's grids, each half the last: its pressure, a spare, what it is to even out.
    const levels = [0, 1, 2, 3].map((l) => {
        const at = size.map((s) => s >> l), n = at[0] * at[1] * at[2];
        return { at, h: CELL * 2 ** l, p: thin(n), q: thin(n), spread: thin(n) };
    });
    const none = new Int32Array(1), got = new Int32Array(1), waiting = [];
    let t = 0;

    // Carried from x into `into`, through two spares.
    const carry = (x, into, s1, s2, dt) => {
        k.carry.dispatch(size, vel, x, s1, dt);
        k.carry.dispatch(size, vel, s1, s2, -dt);
        k.sharpen.dispatch(size, vel, x, s1, s2, into, dt);
    };
    // Sweeps of one level, an even number, so p holds the last.
    const sweep = ({ at, h, p, q, spread }, n) => {
        for (let i = 0; i < n; i += 2) {
            k.press.dispatch(at, p, spread, q, ...at, h);
            k.press.dispatch(at, q, spread, p, ...at, h);
        }
    };
    const solve = (l) => {
        const here = levels[l], next = levels[l + 1];
        if (!next) return sweep(here, 12);
        sweep(here, 2);
        k.coarsen.dispatch(next.at, here.p, here.spread, next.spread, ...here.at, here.h);
        k.clear.dispatch(next.at, next.p);
        solve(l + 1);
        k.refine.dispatch(here.at, next.p, here.p, ...here.at);
        sweep(here, 2);
    };
    const burn = {
        /** What flame.bk samples, as setShaderTexture takes it. */
        texture: { buffer: show, width: NX, height: NY, depth: NZ, channels: 4, format: 'unorm16' },
        /** The light it gave a few frames ago: about 1 when it burns well. */
        light: 0,
        /** dt s on, `lit` 0 to 1, the air about it moving at [x, z] m/s. */
        step(dt, lit, [wx, wz]) {
            if (dt < 1e-4) return;   // the clock is held
            // In steps short enough that the fastest of it crosses few cells.
            dt = Math.min(dt, 1 / 20);
            const steps = Math.ceil(dt * 100 - 0.2), [top] = levels;
            dt /= steps;
            bro.kernel.batch(() => {
                for (let i = 0; i < steps; i++) {
                    t += dt;
                    carry(gas, c, a, b, dt);
                    carry(vel, d, a, b, dt);
                    k.burn.dispatch(size, d, c, a, gas, dt, t, lit, wx, wz);
                    k.spread.dispatch(size, a, gas, top.spread);
                    solve(0);
                    if (i === steps - 1) solve(0);
                    k.settle.dispatch(size, a, top.p, vel);
                }
                light.write(none);
                k.show.dispatch(size, gas, show, light);
            });
            waiting.push(light.readLater());
            while (waiting.length && waiting[0].ready) {
                const r = waiting.shift();
                r.read(got);
                r.release();
                burn.light = got[0] / 256 / 1900;
            }
        },
    };
    return burn;
}
