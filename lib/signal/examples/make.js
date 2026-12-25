// make.js — the three examples, told and drawn.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/signal/examples/make.js [-- bearing] [pendulum] [room]
//
// Prints what each says, and writes its figures into tests/out/signal.

import { study } from '../index.js';
import { bearing } from './bearing.js';
import { pendulum } from './pendulum.js';
import { room } from './room.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../tests/out'), 'signal'), asked = bro.app.argv.filter((a) => ['bearing', 'pendulum', 'room'].includes(a)), wanted = (n) => !asked.length || asked.includes(n);
fs.mkdirSync(OUT, { recursive: true });
const told = (name, r, figures) => { console.log(`${name}: ${r.text}\n`); for (const f in figures) figures[f].save(path.join(OUT, `${f}.png`)); };

if (wanted('bearing')) {
    const b = bearing(), s = study({ x: b.x, rate: b.rate }, 'is something knocking in this bearing?', { unit: 'g' });
    told('bearing', b, { bearing: b.figure() });
    console.log(`what study() says, not knowing the bearing: ${s.answer}\n`);
    s.save(OUT);
}
if (wanted('pendulum')) { const p = pendulum(); told('pendulum', p, { pendulum: p.figure() }); }
if (wanted('room')) { const r = room(); told('room', r, { room: r.figure(), 'room-model': r.identified.figure() }); }
