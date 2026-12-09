// The page: Earth beside the generator as written, then calibrated; then Mars.
import { check, test as kitTest, done, setValue, shot } from "/lib/kit/test.js";
import { app, load, startCalibration, stepCalibration } from "/app/main.js";
import { hasData } from "/app/dem.js";

// The heights are bro-data's, a separate checkout: without it, nothing to fit.
if (!hasData()) skipTest('bro-data is not checked out beside broworkshop');
const test = hasData() ? kitTest : () => {};

test('earth, as written and calibrated', () => {
    shot('earth-written');
    startCalibration(250);
    while (stepCalibration(25)) { /* stepping */ }
    console.log(document.getElementById('status').textContent);
    check(app.fitted && app.fitted.loss < app.written.loss * 0.3, 'calibrated');
    shot('earth-fitted');
});

test('the moon, calibrated', () => {
    setValue('#body', 'moon');
    load('moon');
    startCalibration(250);
    while (stepCalibration(25)) { /* stepping */ }
    console.log(document.getElementById('status').textContent);
    shot('moon-fitted');
});

done('dem-match view');
