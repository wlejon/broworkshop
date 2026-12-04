// Fitted World: a year over one place in 12 s, the snow line and the sun
// each day's, recorded to tests/out/fitted-world-year-<place>.webm.
// `-- <place> <altitude m>` (default the Swiss Alps from 2.5 km).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, make, setDay, look } from "/app/main.js";

const [place = 'swiss_alps', alt = '2500'] = globalThis.scriptArgs || [];
make(place, 'Rock051', 'Ground054');

test('year', () => {
    const fps = 30, seconds = 12, n = fps * seconds;
    app.eye.altitude = Number(alt);
    app.eye.speed = 0;
    setDay(0);
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-year-${place}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        setDay((i / n) * 365);
        app.eye.heading = 0.7 + 0.5 * Math.sin((2 * Math.PI * i) / n);
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % 90 === 0) shot(`year-${place}-${i / 90}`);
    }
    enc.finish();
    console.log(`  ${document.getElementById('day-value').textContent}`);
    check(true, 'recorded');
});

done('fitted-world year');
