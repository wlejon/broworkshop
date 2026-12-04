// Fitted World: a flight over the real map, recorded to
// tests/out/fitted-world-travel-<body>-<lat>-<lon>.webm.
// `-- <body> <lat> <lon> <heading °> <km> <altitude m> <day>` (default from
// the Bernese Oberland south over the Alps' crest to the Po plain, in July).
// On the Earth the 1° GLO-30 tile under the start is fetched first (kept in
// bro-data): within it the land is 30 m texels, real canyon walls (`-- earth
// 36.75 -111.72 200 65 2300a` flies down Marble Canyon).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, realFrom, setDay, look, groundAt } from "/app/main.js";
import { fetchGlo30 } from "/lib/match/dem.js";

// An altitude ending in 'a' is above the datum, held level (`9000a`): over a
// canyon the eye stays up while the ground falls away.
const [body = 'earth', lat = '46.8', lon = '7.9', heading = '170', km = '220', alt = '2500', day = '196'] = globalThis.scriptArgs || [];
const level = alt.endsWith('a');
document.getElementById('rock').value = 'Rock051';
document.getElementById('soil').value = 'Ground054';
if (body === 'earth') await fetchGlo30(Number(lat), Number(lon)).catch((e) => console.log(`  no 30 m tile: ${e.message}`));
const r = realFrom(body, Number(lat), Number(lon));
setDay(Number(day));
const name = `${body}-${lat}-${lon}`;

test('travel', () => {
    const fps = 30, seconds = 20, n = fps * seconds;
    const t0 = Date.now();
    const e = app.eye, hd = Number(heading) * Math.PI / 180, step = (Number(km) * 1000) / n;
    const over = () => { if (level) e.altitude = Math.max(50, parseFloat(alt) - groundAt(e.x, e.z)); };
    e.heading = hd;
    e.altitude = parseFloat(alt);
    over();
    // The eye moved here, a frame's way each frame: the app's own frame loop
    // moves it by its speed too, so that stays 0.
    e.speed = 0;
    look(0);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-travel-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        e.x += Math.sin(hd) * step;
        e.z -= Math.cos(hd) * step;
        over();
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % 150 === 0) shot(`travel-${name}-${i / fps}s`);
    }
    enc.finish();
    console.log(`  from ${r.title}: ${km} km at ${alt} m in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    check(true, 'recorded');
});

done('fitted-world travel');
