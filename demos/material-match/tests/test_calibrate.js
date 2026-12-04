// material.bk against photoscans: the adjoint along directional differences,
// the knob gradient against central differences, and fits.
import { check, test, done } from "/lib/kit/test.js";
import { SWATCHES, loadSwatch } from "/lib/match/swatches.js";
import { loadMaterial, compileMaterial, prepareSwatch, calibration, calibrate, lossAt, planesLoss, renderPlanes, KNOBS, N } from "/lib/match/material_fit.js";

const t = compileMaterial(await loadMaterial());
const S = Object.fromEntries(SWATCHES.map((s) => [s.id, s]));
const target = prepareSwatch(t, loadSwatch(S.Bark001, N));

test('adjoint against directional differences', () => {
    const X = renderPlanes(t, t.hand, N);
    const { A } = planesLoss(t, target, X, { adjoint: true });
    const nn = N * N;
    const other = renderPlanes(t, { ...t.hand, ANG: 1, CL: 0.4, HL: 0.6, CA: 0.03 }, N);
    const dirs = {
        'height only': X.map((v, i) => (i < nn ? other[i] - v : 0)),
        'lightness only': X.map((v, i) => (i >= nn && i < 2 * nn ? other[i] - v : 0)),
        'colour only': X.map((v, i) => (i >= 2 * nn ? other[i] - v : 0)),
        'all': X.map((v, i) => other[i] - v),
    };
    for (const [name, d] of Object.entries(dirs)) {
        let ad = 0;
        for (let i = 0; i < d.length; i++) ad += A[i] * d[i];
        const e = 0.02;
        const at = (s) => planesLoss(t, target, X.map((v, i) => v + s * d[i])).loss;
        const fd = (at(e) - at(-e)) / (2 * e);
        console.log(`${name}: adjoint ${ad.toExponential(3)}, difference ${fd.toExponential(3)}`);
        check(Math.abs(ad - fd) < 0.05 * Math.abs(fd) + 1e-5, name);
    }
});

test('gradient against finite differences', () => {
    const { g } = calibration(t, target).gradient();
    for (const k of ['A2', 'V0', 'PEB', 'CL', 'HL', 'CB', 'PL']) {
        const v = t.hand[k], eps = 6e-3 * Math.max(0.3, Math.abs(v));
        const fd = (lossAt(t, target, { ...t.hand, [k]: v + eps }).loss - lossAt(t, target, { ...t.hand, [k]: v - eps }).loss) / (2 * eps);
        console.log(`${k}: gradient ${g[k].toExponential(3)}, finite difference ${fd.toExponential(3)}`);
        check(Math.abs(g[k] - fd) < 0.2 * Math.abs(fd) + 3e-4, k);
    }
});

for (const id of ['Bark001', 'Gravel022', 'Rock051', 'Bark006']) {
    test(id, () => {
        const tg = id === 'Bark001' ? target : prepareSwatch(t, loadSwatch(S[id], N));
        const w = lossAt(t, tg, t.hand).loss;
        const r = calibrate(t, tg);
        console.log(`  ${id}: loss ${w.toFixed(4)} as written -> ${r.loss.toFixed(4)} in ${r.ms} ms`);
        console.log('    ' + KNOBS.map((k) => `${k} ${r.values[k].toFixed(3)}`).join(', '));
        check(r.loss < 0.4 * w, 'fitted');
    });
}

done('material-match calibrate');
