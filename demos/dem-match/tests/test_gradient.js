// The knob gradient (the statistics' adjoint, then brokernel's knob AD through
// the generator) is the loss's: against central differences, on the Moon,
// for knobs of every kind (levels, a threshold, octaves, a frequency, craters).
// The histograms sum by float atomics on the GPU, whose order varies, so the
// loss carries noise that small steps amplify: steps of 0.6% of the value,
// and agreement within 20%.
import { check, test as kitTest, done } from "/lib/kit/test.js";
import { hasData } from "/app/dem.js";

// The heights are bro-data's, a separate checkout: without it, nothing to fit.
if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};
import { loadPlanet, compilePlanet, prepareBody, calibration, lossAt } from "/app/calibrate.js";

const planet = compilePlanet(await loadPlanet());

test('gradient against finite differences', () => {
    const target = prepareBody(planet, 'moon');
    const c = calibration(planet, target);
    const { g } = c.gradient();
    for (const k of ['OCEAN', 'SEA', 'A1', 'CF', 'C3']) {
        const v = planet.hand[k], eps = 6e-3 * Math.max(0.3, Math.abs(v));
        const fd = (lossAt(planet, target, { ...planet.hand, [k]: v + eps }).loss - lossAt(planet, target, { ...planet.hand, [k]: v - eps }).loss) / (2 * eps);
        console.log(`${k}: gradient ${g[k].toExponential(3)}, finite difference ${fd.toExponential(3)}`);
        check(Math.abs(g[k] - fd) < 0.2 * Math.abs(fd) + 3e-4, k + ' matches');
    }
});

done('dem-match gradient');
