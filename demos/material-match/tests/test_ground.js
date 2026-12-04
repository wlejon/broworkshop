// Ground: after a fit, the renderer draws material.bk itself over a ground plane.
import { check, test, done, setValue, shot, frames } from "/lib/kit/test.js";
import { app, load, startCalibration, stepCalibration, ground, walkStep } from "/app/main.js";

for (const id of ['Gravel022', 'Rock051', 'Lava004', 'Bark001']) {
    test(id, () => {
        setValue('#swatch', id);
        load(id);
        startCalibration(400);
        while (stepCalibration(40)) { /* stepping */ }
        ground(true);
        walkStep(2);
        frames(30);
        check(app.fitted !== null, 'fitted');
        shot('ground-' + id);
        ground(false);
    });
}

done('material-match ground');
