// Fitted World: land fitted about any point of a world's global map.
// `-- body,lat,lon body,lat,lon ...` (default the Himalaya, Iceland, Hellas's rim).
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { app, makeAt, drawMap, setAltitude, groundAt } from "/app/main.js";

const args = globalThis.scriptArgs?.length ? globalThis.scriptArgs : ['earth,28.0,86.9', 'earth,64.8,-18.5', 'mars,-36,64'];

for (const a of args) {
    const [body, lat, lon] = a.split(',');
    test(a, () => {
        const t0 = Date.now();
        drawMap(body);
        const r = makeAt(body, Number(lat), Number(lon));
        console.log(`  ${r.title}: made in ${Date.now() - t0} ms; ${document.getElementById('fits').textContent}; tile ${(app.fits.land.tile / 1000).toFixed(0)} km`);
        check(Number.isFinite(groundAt(0, 0)), 'ground');
        for (const alt of [8000, 300]) {
            setAltitude(alt);
            frames(20);
            shot(`anywhere-${r.label}-${alt}m`);
        }
    });
}

done('fitted-world anywhere');
