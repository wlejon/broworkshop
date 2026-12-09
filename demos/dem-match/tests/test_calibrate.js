// planet.bk fitted to each body's statistics comes much closer than as written.
import { check, test as kitTest, done } from "/lib/kit/test.js";
import { BODIES, hasData } from "/app/dem.js";

// The heights are bro-data's, a separate checkout: without it, nothing to fit.
if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};
import { loadPlanet, compilePlanet, prepareBody, calibrate, lossAt, KNOBS } from "/app/calibrate.js";

const planet = compilePlanet(await loadPlanet());

for (const id of Object.keys(BODIES)) {
    test('calibrating to ' + BODIES[id].label, () => {
        const t0 = Date.now();
        const target = prepareBody(planet, id);
        const b = target.bins;
        console.log(`${id}: loaded in ${Date.now() - t0} ms; heights ${b.h0.toFixed(2)} .. ${(b.h0 + 24 * b.dh).toFixed(2)} km, slope 10^${b.l0.toFixed(2)} .. 10^${(b.l0 + 12 * b.dl).toFixed(2)}`);
        const before = lossAt(planet, target, planet.hand).loss;
        const r = calibrate(planet, target, { steps: 250 });
        console.log(`  loss ${before.toFixed(5)} as written -> ${r.loss.toFixed(5)} fitted in ${r.ms} ms; ` +
            KNOBS.map((k) => `${k} ${r.values[k].toFixed(3)}`).join(', '));
        check(r.loss < before * 0.3, 'the fit cuts the loss by 70% at least');
    });
}

done('dem-match calibrate');
