// Whether shadows hold steady while something breaks: a building struck (as
// look_wreck.js strikes it), then consecutive frames, 16 ms apart,
// shot as they are drawn (tests/out/shots/metropolis-flicker-NN.png), looking
// at the street the buildings shade. Not a test: frames to compare, and each
// frame's shadow pages and the casters drawn as moving (cullStats) logged.
// --hz 144 or 360 draws as a window at that rate does, the app stepping its
// physics 120 times a second on its own clock: a shadow lost on the frames a
// step lands shows as a jump in a frame's mean brightness.
//
//   bro-headless --width 1280 --height 720 demos/metropolis \
//       -e "localStorage.setItem('metropolis.carry','{\"tod\":\"day\"}');location.reload()" \
//       demos/metropolis/tests/look_flicker.js -- --building midrise --shot G --settle 120 --hz 144

import { waitFor, frames, shot } from "/lib/kit/test.js";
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
// (A frame of 16 ms, which the app's tick steps the Solid through.)
const step = () => { look(); frames(1); };
// Built before it is struck.
d.build(g);
for (let i = 0; i < 30; i++) step();
shot('flicker-00before');
const from = 14;
d.fire({ shape: S.shape, ...(S.half ? { halfExtents: S.half } : { radius: S.radius }), mass: S.mass,
    position: [p[0] + n[0] * from, p[1], p[2] + n[2] * from], velocity: [-n[0] * S.speed, 0, -n[2] * S.speed] });
for (let i = 0; i < Math.ceil(from / S.speed / 0.016) + 6; i++) step();
// (--settle N: N frames first, so the frames are of the debris pile lying there.)
for (let i = 0; i < +arg('--settle', 0); i++) step();
const shots = !argv.includes('--no-shots');
// (--hz H: frames 1/H s apart, as a window at H Hz draws them, the app stepping the
// Solid on its own clock.)
const hz = +arg('--hz', 0);
for (let i = 1; i <= count; i++) {
    if (hz) { look(); advanceTime(1000 / hz); flush(); }
    else step();
    const s = m.scene.cullStats();
    console.log(`frame ${i}: pages needed ${s.shadowPagesNeeded} resident ${s.shadowPagesResident} drawn ${s.shadowPagesDrawn} `
        + `overlays ${s.shadowPagesDynamic} wanted ${s.shadowPagesWanted} casters ${s.shadowDrawn} moving ${s.shadowMoving.join(',')}`);
    if (shots) shot(`flicker-${String(i).padStart(2, '0')}`);
}
console.log(`look_flicker: ${bname} ${sname}: ${JSON.stringify(d.stats)}`);
