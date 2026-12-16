// Explore: after a fit, endless land made like the place, flown over.
import { check, test as kitTest, done, setValue, shot, frames } from "/lib/kit/test.js";
import { hasData } from "/lib/match/dem.js";
import { app, load, startCalibration, stepCalibration, explore, flyStep } from "/app/main.js";

if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};

for (const label of ['sognefjord', 'appalachian_ridges', 'everest_himalaya']) {
    test(label, () => {
        setValue('#region', label);
        load(label);
        startCalibration(300);
        while (stepCalibration(30)) { /* stepping */ }
        explore(true);
        const t0 = Date.now();
        let missing = 1;
        for (let i = 0; i < 400 && missing > 0; i++) missing = flyStep(0, 12);
        console.log(`${label}: ${Date.now() - t0} ms to build the land about the camera`);
        check(missing === 0, 'built');
        for (let i = 0; i < 40; i++) flyStep(1 / 30, 2);
        frames(20);
        shot('explore-' + label);
    });
}

done('landform-match explore');
