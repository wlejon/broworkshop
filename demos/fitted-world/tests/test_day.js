// Fitted World: a day over one point of the real map in 15 s, from before
// sunrise to after sunset, recorded to tests/out/fitted-world-day-<point>.webm.
// `-- <body,lat,lon> <altitude m> <heading °> <day of year>` (default the
// Grand Canyon from over Desert View looking west, at midsummer).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, realFrom, setDay, setHour, look } from "/app/main.js";
import { fetchGlo30 } from "/lib/match/dem.js";

const [point = 'earth,36.04,-111.83', alt = '700', heading = '275', day = '171'] = globalThis.scriptArgs || [];
const [body, lat, lon] = point.split(',');
document.getElementById('rock').value = 'Rock051';
document.getElementById('soil').value = 'Ground054';
if (body === 'earth') await fetchGlo30(Number(lat), Number(lon)).catch(() => false);
realFrom(body, Number(lat), Number(lon));
const name = point.replace(/,/g, '_');

test('day', () => {
    const fps = 30, seconds = 15, n = fps * seconds;
    app.eye.altitude = Number(alt);
    app.eye.speed = 0;
    app.eye.heading = Number(heading) * Math.PI / 180;
    setDay(Number(day));
    setHour(4.5);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-day-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        setHour(4.5 + (i / n) * 15.5);
        frames(1);
        enc.addViewportFrame();
        if (i % 75 === 0) shot(`day-${name}-${i / 75}`);
    }
    enc.finish();
    console.log(`  ${document.getElementById('day-value').textContent}`);
    check(true, 'recorded');
});

done('fitted-world day');
