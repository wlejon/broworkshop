// Whether shadows hold steady while something breaks: a building struck (as
// look_wreck.js strikes it), then consecutive frames, one physics step apart,
// shot as they are drawn (tests/out/shots/metropolis-flicker-NN.png), looking
// at the street the buildings shade. Not a test: frames to compare.
//
//   bro-headless --width 1280 --height 720 demos/metropolis \
//       -e "localStorage.setItem('metropolis.carry','{\"tod\":\"day\"}');location.reload()" \
//       demos/metropolis/tests/look_flicker.js -- --building midrise --shot G

import { waitFor, pumpUntil, frames, shot } from "/lib/kit/test.js";
import { wreckSites, STRIKERS, frontPoint } from "/app/tests/wreck_sites.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;

const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;
const bname = arg('--building', 'midrise'), sname = arg('--shot', 'G'), count = +arg('--frames', 24);
const g = wreckSites(m.city, m.site.centers[0])[bname];
const { p, n } = frontPoint(m.city, g, 0.5);
const S = STRIKERS[sname];
// High over the street off the front, looking down across it.
const side = [n[2], 0, -n[0]], back = +arg('--back', 60);
const eye = [p[0] + n[0] * back + side[0] * back * 0.5, p[1] + back * 0.8, p[2] + n[2] * back + side[2] * back * 0.5];
const look = () => m.lookAt(eye, p);
look();
frames(90);
const d = m.destruction;
const step = () => {
    look();
    let done = false;
    d.stepToAsync(d.tick + 1).then(() => { done = true; });
    frames(1);
    pumpUntil(() => done, 5000, 1);
};
shot('flicker-00before');
const from = 14;
d.fire({ shape: S.shape, ...(S.half ? { halfExtents: S.half } : { radius: S.radius }), mass: S.mass,
    position: [p[0] + n[0] * from, p[1], p[2] + n[2] * from], velocity: [-n[0] * S.speed, 0, -n[2] * S.speed] });
for (let i = 0; i < Math.ceil(from / S.speed * 60) + 6; i++) step();
// (--every K: a physics step every K frames drawn, as a window at 360 Hz draws six
// frames a step.)
const every = +arg('--every', 1);
for (let i = 1; i <= count; i++) {
    if (i % every === 0) step(); else { look(); frames(1); }
    shot(`flicker-${String(i).padStart(2, '0')}`);
}
console.log(`look_flicker: ${bname} ${sname}: ${JSON.stringify(d.stats)}`);
