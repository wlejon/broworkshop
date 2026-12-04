// Fitted World: a descent to 2 m (150 m over the real map, keeping its point
// in the middle of the view), recorded to tests/out/fitted-world-descent-<place>.webm.
// `-- <place> <rock> <soil> <from m> <day> <hour>` (default the Grand Canyon
// from 3 km). A place `body,lat,lon` is the real map about that point (its
// 30 m tile fetched first), the day and hour set (a night descent from orbit
// into a city's lights: `-- earth,34.05,-118.25 Rock051 Ground054 400000 265 21`).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, make, realFrom, setDay, setHour, look } from "/app/main.js";
import { fetchGlo30 } from "/lib/match/dem.js";

const [place = 'grand_canyon', rock = 'Rock051', soil = 'Ground054', top = '3000', day, hour] = globalThis.scriptArgs || [];
document.getElementById('rock').value = rock;
document.getElementById('soil').value = soil;
if (place.includes(',')) {
    const [body, lat, lon] = place.split(',');
    if (body === 'earth') await fetchGlo30(Number(lat), Number(lon)).catch(() => false);
    realFrom(body, Number(lat), Number(lon));
} else {
    make(place, rock, soil);
}
if (hour !== undefined) setHour(Number(hour));
if (day !== undefined) setDay(Number(day));
await app.cloudsReady;
// On the real map from high up, looking down steeply (53° from 400 km) and
// moving slowly (the map is 1900 km across), levelling out as it comes down.
const real = place.includes(',');
const down = (alt) => (real ? 0.14 + 1.2 * Math.min(1, Math.log10(alt) / 5.6) ** 3 : undefined);
const name = place.replace(/,/g, '_') + (hour !== undefined ? `-${hour}h` : '');

test('descent', () => {
    const fps = 30, seconds = place.includes(',') ? 20 : 12, n = fps * seconds;
    app.eye.speed = 0;
    const x0 = app.eye.x, z0 = app.eye.z;
    app.eye.altitude = Number(top);
    app.eye.down = down(Number(top));
    if (real) {
        const back = Number(top) / (app.eye.down + 0.02);
        app.eye.x = x0 - Math.sin(app.eye.heading) * back;
        app.eye.z = z0 + Math.cos(app.eye.heading) * back;
    }
    look(0);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-descent-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        // Down to 2 m, slowing as it nears the ground: height falls
        // geometrically, the eye moved on a frame's way at a speed falling with it.
        // (Over the real map to 150 m, over the city's streets rather than among them.)
        const bottom = real ? 150 : 2;
        const alt = Number(top) * Math.pow(bottom / Number(top), Math.min(1, t * 1.15));
        app.eye.altitude = alt;
        app.eye.heading = 0.7 + 0.25 * t;
        if (real) {
            // The point kept in the middle of the view all the way down:
            // the eye back from it by the height over the drop a metre ahead.
            app.eye.down = down(alt);
            const back = alt / (app.eye.down + 0.02);
            app.eye.x = x0 - Math.sin(app.eye.heading) * back;
            app.eye.z = z0 + Math.cos(app.eye.heading) * back;
        } else {
            const step = Math.max(1.2, alt * 0.4) / fps;
            app.eye.x += Math.sin(app.eye.heading) * step;
            app.eye.z -= Math.cos(app.eye.heading) * step;
        }
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % 120 === 0) shot(`descent-${name}-${i / fps}s`);
    }
    enc.finish();
    check(true, 'recorded');
});

done('fitted-world descent');
