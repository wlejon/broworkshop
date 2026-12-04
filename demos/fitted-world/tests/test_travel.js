// Fitted World: a flight over the land as it follows the real one, recorded
// to tests/out/fitted-world-travel-<body>.webm.
// `-- <body> <lat> <lon> <heading °> <km> <altitude m>` (default from the
// Tibetan plateau south over the Himalaya to the Ganges plain).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, travelFrom, look } from "/app/main.js";

const [body = 'earth', lat = '30.5', lon = '86.5', heading = '180', km = '700', alt = '12000'] = globalThis.scriptArgs || [];
document.getElementById('rock').value = 'Rock051';
document.getElementById('soil').value = 'Ground054';
const r = travelFrom(body, Number(lat), Number(lon));
const name = `${body}-${lat}-${lon}`;

test('travel', () => {
    const fps = 30, seconds = 20, n = fps * seconds;
    const t0 = Date.now();
    app.eye.heading = Number(heading) * Math.PI / 180;
    app.eye.altitude = Number(alt);
    app.eye.speed = Number(km) * 1000 / seconds;
    look(0);
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-travel-${name}.webm`, width, height, fps, quality: 'good' });
    const cells = new Set();
    for (let i = 0; i < n; i++) {
        look(1 / fps);
        cells.add(app.travel.cell);
        frames(1);
        enc.addViewportFrame();
        if (i % 150 === 0) shot(`travel-${name}-${i / fps}s`);
    }
    enc.finish();
    console.log(`  from ${r.title}: ${km} km over ${cells.size} cells (${[...cells].join(' ')}) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    check(cells.size > 1, 'crossed cells');
});

done('fitted-world travel');
