// lib/sky/examples/make.js: the examples, told and drawn.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/sky/examples/make.js [-- night] [dials] [voyage]
//
// Prints what each says, and writes its drawings into tests/out/sky as PNG and SVG.

import { analemmaChart, toCanvas, toSVG } from '../index.js';
import { townNamed } from '../when.js';
import { night, nextPath } from './night.js';
import { dials, printed } from './dials.js';
import { voyage } from './voyage.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../tests/out'), 'sky'), ALL = ['night', 'dials', 'voyage'], asked = bro.app.argv.filter((a) => ALL.includes(a)), wanted = (n) => !asked.length || asked.includes(n), OSLO = townNamed('Oslo');
fs.mkdirSync(OUT, { recursive: true });
function draw(name, d) {
    const c = toCanvas(d, d.unit === 'mm' ? 6 : 1), px = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    fs.writeFileSync(path.join(OUT, `${name}.png`), bro.image.encodePng(px.data, c.width, c.height, 4));
    fs.writeFileSync(path.join(OUT, `${name}.svg`), toSVG(d));
}

if (wanted('night')) {
    const n = night(OSLO, '2027-02-10'), next = nextPath('2027-07-01T00:00Z');
    console.log(`${n.text}\n`);
    for (const [name, d] of Object.entries(n.drawings)) draw(name, d);
    draw('eclipse', next.map);
    draw('analemma', analemmaChart(OSLO, { year: 2027 }));
}
if (wanted('dials')) {
    const d = dials(OSLO);
    console.log(`${d.text}\n`);
    for (const [name, plan] of Object.entries(d.plans)) draw(`dial-${name}`, plan);
    fs.writeFileSync(path.join(OUT, 'dial-wall.dxf'), bro.cad.encodeOutline(d.outlines().layers, 'dxf'));
    const p = printed(d);
    console.log(`The table's dial on a printer: ${p.describe()}\n`);
    p.write(path.join(OUT, 'dial-table.3mf'));
}
if (wanted('voyage')) console.log(`${voyage().text}\n`);
