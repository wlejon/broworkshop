// Fitted World: make a world of three fits, then look at it from 3 km down to 2 m.
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { app, make, setAltitude, groundAt } from "/app/main.js";

test('make', () => {
    const t0 = Date.now();
    make('grand_canyon', 'Rock051', 'Ground054');
    console.log(`made in ${Date.now() - t0} ms: ${document.getElementById('fits').textContent}`);
    check(app.world !== null, 'world');
    check(Number.isFinite(groundAt(0, 0)), 'ground');
});

for (const alt of [3000, 300, 30, 2]) {
    test(`at ${alt} m`, () => {
        setAltitude(alt);
        frames(30);
        shot(`world-${alt}m`);
    });
}

done('fitted-world');
