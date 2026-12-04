// Fitted World: a descent from 3 km to 2 m, recorded to tests/out/fitted-world-descent.webm.
import { test, done, frames, check } from "/lib/kit/test.js";
import { app, make, setAltitude, look } from "/app/main.js";

const place = globalThis.__args?.place || 'grand_canyon';
make(place, 'Rock051', 'Ground054');
const stage = document.getElementById('stage');

test('descent', () => {
    const fps = 30, seconds = 12, n = fps * seconds;
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: 'tests/out/fitted-world-descent.webm', width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        // Down from 3 km to 2 m, slowing as it nears the ground: height falls geometrically, speed with it.
        const alt = 3000 * Math.pow(2 / 3000, Math.min(1, t * 1.15));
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
