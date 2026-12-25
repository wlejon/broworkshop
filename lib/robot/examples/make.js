// make.js — the examples, told and drawn.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/robot/examples/make.js [-- stacker] [pair] [mapper] [reach]
//
// Prints what each says, and writes pictures into tests/out/robot.

import { cameraOn, moveJoints, drives, reach, sixAxis } from '../index.js';
import { mapper } from './mapper.js';
import { pair } from './pair.js';
import { stacker } from './stacker.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../tests/out'), 'robot'), names = ['stacker', 'pair', 'mapper', 'reach'], asked = bro.app.argv.filter((a) => names.includes(a)), wanted = (n) => !asked.length || asked.includes(n);
fs.mkdirSync(OUT, { recursive: true });
const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%'; document.body.append(canvas);
const scene = canvas.getContext('scene'), W = 1280, H = 800;
const picture = (camera, name) => {
    scene.setCamera({ ...camera, aspect: W / H });
    let image; for (let i = 0; i < 12; i++) image = scene.captureFrame(W, H);
    const c = document.createElement('canvas'); [c.width, c.height] = [W, H]; c.getContext('2d').putImageData(image, 0, 0);
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(c.toDataURL('image/png').split(',')[1], 'base64'));
};

if (wanted('stacker')) {
    const s = stacker(), show = s.show(scene);
    console.log(`stacker: ${s.text}\n`);
    for (const [k, share] of [0.05, 0.3, 0.62, 0.86, 1].entries()) { show(s.duration * share); picture(cameraOn([0.25, 0, 0.3], 2.1, { turnTo: 0.45 }), `stacker-${k + 1}`); }
    show.close();
}
if (wanted('pair')) {
    const p = pair(), show = p.show(scene);
    console.log(`pair: ${p.text}\n${p.jobs.map((j) => `  ${j.start.toFixed(1)} to ${j.end.toFixed(1)} s: ${j.arm}, ${j.box}${j.waits > 1e-6 ? `, after waiting ${j.waits.toFixed(1)} s` : ''}`).join('\n')}\n`);
    for (const [k, share] of [0.1, 0.35, 0.6, 1].entries()) { show(p.duration * share); picture(cameraOn([0.5, 0, 0.3], 2.7, { turnTo: 0.9 }), `pair-${k + 1}`); }
    show.close();
}
if (wanted('mapper')) {
    const m = mapper(), show = m.show(scene);
    console.log(`mapper: ${m.text}\n`);
    m.figure().save(path.join(OUT, 'mapper-map.png'));
    show(m.time / 2); picture(cameraOn([3.6, 2.4, 0], 9.5, { turnTo: -1.9, up: 0.95 }), 'mapper');
    show.close();
}
if (wanted('reach')) {
    const arm = sixAxis(), r = reach(arm), m = moveJoints(arm, arm.home, [1.2, 0.8, 0.3, 0, 1, 0]), d = drives(arm.holding({ mass: 3 }), m, { rest: 1 });
    console.log(`reach: ${arm.describe()}\n${r.text}\n${m.text} ${d.text}\n`);
    r.figure().save(path.join(OUT, 'reach.png')); m.figure().save(path.join(OUT, 'motion.png')); d.figure().save(path.join(OUT, 'drives.png'));
}
