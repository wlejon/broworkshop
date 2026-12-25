// lib/place/examples/make.js: every question asked of the town in town.js, told and drawn.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/place/examples/make.js [-- shade] [noise] ...
//
// Prints what each says, and writes its map into tests/out/place as PNG and SVG.

import { Place } from '../index.js';
import { by, plots, town } from './town.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../tests/out'), 'place');
const here = new Place(town()), home = by(-780, 10);
const ALL = {
    walkable: () => here.walkable(),
    wheels: () => here.wheels(),
    'wheels-way': () => here.wheels({ from: by(-150, 400), to: by(-150, -290) }),
    shade: () => here.shade({ day: '2026-07-21' }),
    'cool-way': () => here.coolWay({ from: by(-500, 240), to: by(-150, 10), day: '2026-07-21', hour: 16 }),
    noise: () => here.noise(),
    missing: () => here.missing(),
    within: () => here.within(home),
    homes: () => here.within(),
    water: () => here.water(),
    sight: () => here.sight({ from: by(-70, -70), to: by(-118, 48) }),
    view: () => here.sight({ from: by(-310, 100) }),
    tower: () => here.sight({ to: by(-118, 48) }),
    playground: () => here.siteFor('a playground'),
    bench: () => here.siteFor('a bench: shady, busy, within 3 minutes of a park'),
    plots: () => here.siteFor('a house: quiet, above all dry, sunny, near a school', plots()),
};
const asked = bro.app.argv.filter((a) => ALL[a]);
fs.mkdirSync(OUT, { recursive: true });
for (const [name, ask] of Object.entries(ALL)) {
    if (asked.length && !asked.includes(name)) continue;
    const start = performance.now(), answer = ask(), took = performance.now() - start, map = answer.map(), canvas = document.createElement('canvas');
    canvas.width = map.width * 2;
    canvas.height = map.height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    map.draw(ctx);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    fs.writeFileSync(path.join(OUT, `${name}.png`), bro.image.encodePng(data, canvas.width, canvas.height, 4));
    fs.writeFileSync(path.join(OUT, `${name}.svg`), map.svg());
    console.log(`${name} (${Math.round(took)} ms)\n${answer.text}\nTaken for granted: ${answer.assumed.join(' ')}\n`);
}
