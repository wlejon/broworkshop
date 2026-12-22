// Fitted World: a year over one place in 12 s, the snow line, the sun and (on
// the real map) the Earth's colour each day's, recorded to
// tests/out/fitted-world-year-<place>.webm. `-- <place> <altitude m>`, the
// place a region or `body,lat,lon` on the real map (default the Swiss Alps
// from 2.5 km, or their stand-in without bro-data; `earth,40.5,-77.5 1500`,
// the Appalachians' ridges, turns green in May and rust in October).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { hasExternalDem } from "/app/fallback_targets.js";
import { app, make, realFrom, setDay, look } from "/app/main.js";

const [place = hasExternalDem() ? 'swiss_alps' : 'alpine_ridge', alt = '2500'] = globalThis.scriptArgs || [];
if (place.includes(',')) {
    const [body, lat, lon] = place.split(',');
    document.getElementById('rock').value = 'Rock051';
    document.getElementById('soil').value = 'Ground054';
    realFrom(body, Number(lat), Number(lon));
} else {
    make(place, 'Rock051', 'Ground054');
}
const name = place.replace(/,/g, '_');

test('year', () => {
    const fps = 30, seconds = 12, n = fps * seconds;
    app.eye.altitude = Number(alt);
    app.eye.speed = 0;
    setDay(0);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-year-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        setDay((i / n) * 365);
        app.eye.heading = 0.7 + 0.5 * Math.sin((2 * Math.PI * i) / n);
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % 90 === 0) shot(`year-${name}-${i / 90}`);
    }
    enc.finish();
    console.log(`  ${document.getElementById('day-value').textContent}`);
    check(true, 'recorded');
});

done('fitted-world year');
