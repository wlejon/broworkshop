// Fitted World's frame: the GPU ms of a frame in motion at each height.
import { test, done } from "/lib/kit/test.js";
import { app, make, setAltitude, look } from "/app/main.js";

make('grand_canyon', 'Rock051', 'Ground054');
for (const alt of [3000, 300, 30, 2]) {
    test(`at ${alt} m`, () => {
        setAltitude(alt);
        app.eye.speed = alt;
        const r = perf.measure({ frames: 60, warm: 10, step: () => look(1 / 60) });
        const passes = Object.entries(r.passes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
        console.log(`${alt} m: total median ${r.total.median.toFixed(2)} ms, p90 ${r.total.p90.toFixed(2)}; ${passes}`);
        app.eye.speed = 0;
    });
}
done('fitted-world perf');
