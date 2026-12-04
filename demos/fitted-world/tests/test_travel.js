// Fitted World: a flight over the real map, recorded to
// tests/out/fitted-world-travel-<body>-<lat>-<lon>.webm.
// `-- <body> <lat> <lon> <heading °> <km> <altitude m> <day>` (default from
// the Bernese Oberland south over the Alps' crest to the Po plain, in July).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, realFrom, setDay, look } from "/app/main.js";

const [body = 'earth', lat = '46.8', lon = '7.9', heading = '170', km = '220', alt = '2500', day = '196'] = globalThis.scriptArgs || [];
document.getElementById('rock').value = 'Rock051';
document.getElementById('soil').value = 'Ground054';
const r = realFrom(body, Number(lat), Number(lon));
setDay(Number(day));
const name = `${body}-${lat}-${lon}`;

test('travel', () => {
    const fps = 30, seconds = 20, n = fps * seconds;
    const t0 = Date.now();
    const e = app.eye, hd = Number(heading) * Math.PI / 180, step = (Number(km) * 1000) / n;
    e.heading = hd;
    e.altitude = Number(alt);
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
