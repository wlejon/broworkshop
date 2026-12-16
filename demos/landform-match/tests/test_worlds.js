// terrain.bk on other worlds: the Moon's and Mars's land (LOLA, MOLA) fitted
// beside Earth's. The craters are fitted where there are craters: a cratered
// place's fit comes from the craters start and keeps them deep, Earth's not.
import { check, test as kitTest, done } from "/lib/kit/test.js";
import { regions, hasData } from "/lib/match/dem.js";
import { loadTerrain, compileTerrain, prepareRegion, calibrate, lossAt, generate, N } from "/lib/match/terrain_fit.js";

if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};

const t = compileTerrain(await loadTerrain());
const R = hasData() ? Object.fromEntries(regions().map((r) => [r.label, r])) : {};
const shots = [];

const grey = (h, lo, hi) => {
    const img = new Uint8Array(N * N * 4);
    // Hill-shaded from the north-west, tinted by height.
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        const dx = h[i + 1] - h[i - 1], dy = h[i + N] - h[i - N];
        const s = Math.max(0, Math.min(1, 0.55 - 6 * (dx + dy)));
        const e = (h[i] - lo) / (hi - lo + 1e-6);
        const v = 255 * s * (0.7 + 0.3 * e);
        img.set([v, v * 0.97, v * 0.92, 255], 4 * i);
    }
    return img;
};

for (const label of (globalThis.scriptArgs?.[0]?.split(',') || ['moon_farside_highlands', 'moon_copernicus', 'mars_terra_sabaea', 'mars_valles_marineris', 'grand_canyon'])) {
    test(label, () => {
        const target = prepareRegion(t, R[label]);
        const w = lossAt(t, target, t.hand).loss;
        const r = calibrate(t, target);
        const C = ['C0', 'C1', 'C2'].map((k) => r.values[k].toFixed(3)).join(' / ');
        console.log(`  ${label} (cell ${target.cell.toFixed(2)} km): loss ${w.toFixed(4)} -> ${r.loss.toFixed(4)} from ${r.from} (finals ${JSON.stringify(r.finals)}); craters ${C} km; ${Object.entries(r.scouts).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ')}`);
        let lo = Infinity, hi = -Infinity;
        for (const v of target.heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
        const k = 0.15 / target.cell;
        const fit = generate(t, r.values, N);
        bro.image.encodePngFile(`tests/out/worlds-${label}-real.png`, grey(target.heights.map((v) => v * k), lo * k, hi * k), N, N, 4);
        bro.image.encodePngFile(`tests/out/worlds-${label}-fit.png`, grey(fit.map((v) => v * k), lo * k, hi * k), N, N, 4);
        shots.push(label);
        check(r.loss < 0.5 * w, 'fitted');
    });
}

done('landform-match worlds');
