// The page: a place as written and calibrated, maps, statistics and 3D.
import { check, test as kitTest, done, setValue, shot, frames } from "/lib/kit/test.js";
import { hasData } from "/lib/match/dem.js";
import { app, load, startCalibration, stepCalibration } from "/app/main.js";

if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};

for (const label of ['grand_canyon', 'everest_himalaya', 'appalachian_ridges', 'sognefjord']) {
    test(label, () => {
        setValue('#region', label);
        load(label);
        startCalibration(300);
        while (stepCalibration(30)) { /* stepping */ }
        console.log(document.getElementById('status').textContent);
        check(app.fitted && app.fitted.loss < app.written.loss * 0.4, 'calibrated');
        frames(30);
        shot(label);
    });
}

done('landform-match view');
