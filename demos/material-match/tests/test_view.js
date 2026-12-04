// The page: materials as written and calibrated, swatches, statistics and slabs.
import { check, test, done, setValue, shot, frames } from "/lib/kit/test.js";
import { app, load, startCalibration, stepCalibration } from "/app/main.js";

for (const id of ['Bark001', 'Gravel022', 'Bark006', 'Rock051', 'Lava004']) {
    test(id, () => {
        setValue('#swatch', id);
        load(id);
        startCalibration(400);
        while (stepCalibration(40)) { /* stepping */ }
        console.log(document.getElementById('status').textContent);
        check(app.fitted && app.fitted.loss < app.written.loss * 0.4, 'calibrated');
        frames(30);
        shot(id);
    });
}

done('material-match view');
