// Fitted World: make a world of three fits, then look at it from 3 km down to 2 m.
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { app, make, setAltitude, groundAt } from "/app/main.js";

test('make', () => {
    const t0 = Date.now();
    const [place = 'grand_canyon', rock = 'Rock051', soil = 'Ground054'] = globalThis.scriptArgs || [];
    make(place, rock, soil);
    console.log(`made in ${Date.now() - t0} ms: ${document.getElementById('fits').textContent}`);
    check(app.world !== null, 'world');
    check(Number.isFinite(groundAt(0, 0)), 'ground');
});

for (const alt of [15000, 3000, 300, 2]) {
    test(`at ${alt} m`, () => {
        setAltitude(alt);
        frames(30);
        shot(`world-${globalThis.scriptArgs?.[0] || 'grand_canyon'}-${alt}m`);
    });
}

done('fitted-world');
