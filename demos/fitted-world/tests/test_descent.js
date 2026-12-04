// Fitted World: a descent to 2 m, recorded to tests/out/fitted-world-descent-<place>.webm.
// `-- <place> <rock> <soil> <from m>` (default the Grand Canyon from 3 km).
import { test, done, frames, check } from "/lib/kit/test.js";
import { app, make, setAltitude, look } from "/app/main.js";

const [place = 'grand_canyon', rock = 'Rock051', soil = 'Ground054', top = '3000'] = globalThis.scriptArgs || [];
make(place, rock, soil);
const stage = document.getElementById('stage');

test('descent', () => {
    const fps = 30, seconds = 12, n = fps * seconds;
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-descent-${place}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        // Down from 3 km to 2 m, slowing as it nears the ground: height falls geometrically, speed with it.
        const alt = Number(top) * Math.pow(2 / Number(top), Math.min(1, t * 1.15));
        app.eye.altitude = alt;
        app.eye.speed = Math.max(1.2, alt * 0.4);
        app.eye.heading = 0.7 + 0.25 * t;
        look(1 / fps);
        frames(1);
        enc.addViewportFrame();
    }
    enc.finish();
    check(true, 'recorded');
});

done('fitted-world descent');
