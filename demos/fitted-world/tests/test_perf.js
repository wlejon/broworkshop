// Fitted World's frame: the GPU ms of a frame in motion at each height.
// `-- <place>` or `-- body,lat,lon` for the real map about a point; default
// the Grand Canyon. `-- <place> <hour> <day>` at that hour (21: the night's
// lights) and day (its clouds over the real Earth).
import { test, done } from "/lib/kit/test.js";
import { app, make, realFrom, setAltitude, setHour, setDay, look } from "/app/main.js";

const [where = 'grand_canyon', hour, day] = globalThis.scriptArgs || [];
if (where.includes(',')) {
    const [body, lat, lon] = where.split(',');
    realFrom(body, Number(lat), Number(lon));
} else {
    make(where, 'Rock051', 'Ground054');
}
if (hour !== undefined) setHour(Number(hour));
if (day !== undefined) setDay(Number(day));
await app.cloudsReady;
for (const alt of [3000, 300, 30, 2]) {
    test(`at ${alt} m`, () => {
        setAltitude(alt);
        // The hook's pipelines built first: a land still compiling is not drawn, and costs nothing.
        const s = perf.settle({ maxFrames: 4000 });
        if (!s.settled) console.log(`  unsettled: ${JSON.stringify(s.pending)}`);
        app.eye.speed = alt;
        const r = perf.measure({ frames: 60, warm: 10, step: () => look(1 / 60) });
        const passes = Object.entries(r.passes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
        console.log(`${alt} m: total median ${r.total.median.toFixed(2)} ms, p90 ${r.total.p90.toFixed(2)}; ${passes}`);
        app.eye.speed = 0;
    });
}
done('fitted-world perf');
