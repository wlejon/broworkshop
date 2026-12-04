// Fitted World on the real map: the body's own heights about a point, the
// place's fit giving everything finer. `-- body,lat,lon ...` (default the
// Alps, the Himalaya, the Moon's Tycho); a still at each of four heights.
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { app, realFrom, setAltitude, setDay, groundAt } from "/app/main.js";

const args = globalThis.scriptArgs?.length ? globalThis.scriptArgs : ['earth,46.5,7.9', 'earth,27.99,86.93', 'moon,-43.3,-11.2'];
document.getElementById('rock').value = 'Rock051';
document.getElementById('soil').value = 'Ground054';

for (const a of args) {
    const [body, lat, lon] = a.split(',');
    test(a, () => {
        const t0 = Date.now();
        const r = realFrom(body, Number(lat), Number(lon));
        setDay(196);      // mid-July: the land, not the winter's snow
        console.log(`  ${r.title}: ${Date.now() - t0} ms; ${document.getElementById('status').textContent}`);
        check(Number.isFinite(groundAt(0, 0)), 'ground');
        console.log(`  ground under the eye ${groundAt(0, 0).toFixed(0)} m`);
        for (const alt of [30000, 6000, 800, 3]) {
            setAltitude(alt);
            perf.settle({ maxFrames: 4000 });
            frames(5);
            shot(`real-${body}-${lat}-${lon}-${alt}m`);
        }
    });
}

done('fitted-world real');
