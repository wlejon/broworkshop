// terrain.bk against real tiles: the gradient is the loss's (central
// differences), and fits bring the loss well down for unlike landscapes.
import { check, test as kitTest, done } from "/lib/kit/test.js";
import { regions, hasData } from "/lib/match/dem.js";
import { loadTerrain, compileTerrain, prepareRegion, calibration, calibrate, lossAt, heightsLoss, generate, anisotropy, KNOBS, N } from "/lib/match/terrain_fit.js";

if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};

const t = compileTerrain(await loadTerrain());
const R = hasData() ? Object.fromEntries(regions().map((r) => [r.label, r])) : {};

// The hand-written adjoint: the loss's slope along a change of every cell's
// height, against Σ A·δ: a long wave, the relief scaled about its mean, and
// the field swapped toward itself turned a radian.
test('adjoint against a directional difference', () => {
    const target = prepareRegion(t, R.appalachian_ridges);
    const h = generate(t, t.hand, N);
    const { A } = heightsLoss(t, target, h, { adjoint: true });
    const mean = h.reduce((a, b) => a + b, 0) / h.length;
    const turned = generate(t, { ...t.hand, ANG: t.hand.ANG + 1 }, N);
    const wave = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) wave[y * N + x] = 0.05 * Math.sin((3 * x) / N + 1) * Math.cos((5 * y) / N);
    const dirs = { wave, relief: h.map((v) => v - mean), turned: turned.map((v, i) => v - h[i]) };
    for (const [name, d] of Object.entries(dirs)) {
        let ad = 0;
        for (let i = 0; i < N * N; i++) ad += A[i] * d[i];
        const e = 0.02;
        const at = (s) => heightsLoss(t, target, h.map((v, i) => v + s * d[i])).loss;
        const fd = (at(e) - at(-e)) / (2 * e);
        console.log(`${name}: adjoint ${ad.toExponential(3)}, difference ${fd.toExponential(3)}`);
        check(Math.abs(ad - fd) < 0.05 * Math.abs(fd) + 1e-5, 'matches');
    }
});

// Through the generator. Not ANG: the statistics but the grain are blind to a
// turn of the land, so the loss hardly moves with it, under the atomics' noise.
test('gradient against finite differences', () => {
    const target = prepareRegion(t, R.appalachian_ridges);
    const { g } = calibration(t, target, { start: t.hand }).gradient();
    for (const k of ['BASE', 'A1', 'R0', 'V1', 'PEAK', 'G0']) {
        const v = t.hand[k], eps = 6e-3 * Math.max(0.3, Math.abs(v));
        const fd = (lossAt(t, target, { ...t.hand, [k]: v + eps }).loss - lossAt(t, target, { ...t.hand, [k]: v - eps }).loss) / (2 * eps);
        console.log(`${k}: gradient ${g[k].toExponential(3)}, finite difference ${fd.toExponential(3)}`);
        check(Math.abs(g[k] - fd) < 0.2 * Math.abs(fd) + 3e-4, k + ' matches');
    }
});

for (const label of ['grand_canyon', 'everest_himalaya', 'appalachian_ridges', 'hawaii_volcanoes', 'sognefjord']) {
    test(label, () => {
        const target = prepareRegion(t, R[label]);
        const w = lossAt(t, target, t.hand).loss;
        const r = calibrate(t, target);
        const a = anisotropy(target.stats.J), af = anisotropy(r.best.stats.J);
        console.log(`  ${label}: loss ${w.toFixed(4)} as written -> ${r.loss.toFixed(4)} in ${r.ms} ms from ${r.from} (${Object.entries(r.scouts).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ')}); grain ${a.map((v) => v.toFixed(2))} vs ${af.map((v) => v.toFixed(2))}`);
        console.log('    ' + KNOBS.map((k) => `${k} ${r.values[k].toFixed(3)}`).join(', '));
        check(r.loss < 0.4 * w, 'fitted');
    });
}

done('landform-match calibrate');
