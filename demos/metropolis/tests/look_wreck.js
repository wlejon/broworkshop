// A city building struck, in the app as it is drawn: the camera off its
// street front, a striker (wreck_sites.js) thrown into it, and stills before,
// as it meets, and as it settles (tests/out/shots/metropolis-wreck-*.png).
// Not a test: pictures to judge the dent, the breaks and what still stands.
//
//   bro-headless --width 1920 --height 1080 demos/metropolis \
//       -e "localStorage.setItem('metropolis.carry','{\"tod\":\"day\"}');location.reload()" \
//       demos/metropolis/tests/look_wreck.js -- --building tower --shot mech20 --at 0.5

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
const bname = arg('--building', 'tower'), sname = arg('--shot', 'mech20'), at = +arg('--at', 0.5);
const g = wreckSites(m.city, m.site.centers[0])[bname];
if (g < 0) throw new Error('no ' + bname);
const { p, n } = frontPoint(m.city, g, at);
const S = STRIKERS[sname];

// Off the front, to one side and a little up, looking at where it meets.
// (--side K: how far to the side, per metre back; --debug D: destruction.bk's debug view.)
const side = [n[2], 0, -n[0]], back = +arg('--back', bname === 'house' ? 22 : 30), sk = +arg('--side', 0.6);
const eye = [p[0] + n[0] * back + side[0] * back * sk, p[1] + back * 0.12, p[2] + n[2] * back + side[2] * back * sk];
if (argv.includes('--debug')) m.destruction.node.setShaderUniform('debug', +arg('--debug'));
const look = () => m.lookAt(eye, p);
look();
frames(90);

const d = m.destruction;
const step = (k) => {
    for (let i = 0; i < k; i++) {
        look();
        let done = false;
        d.stepToAsync(d.tick + 1).then(() => { done = true; });
        frames(1);
        pumpUntil(() => done, 5000, 1);
    }
    frames(1);
};
const name = (t) => `wreck-${bname}-${sname}-${t}`;
// Woken before it is struck (here the steps run faster than the clock, and a building is
// described and planned by the clock).
d.wake([g]);
pumpUntil(() => d.settled, 20000, 1);
shot(name('0before'));
// Thrown from 14 m out: it meets the front after 14 / speed s.
const from = 14;
d.fire({ shape: S.shape, ...(S.half ? { halfExtents: S.half } : { radius: S.radius }), mass: S.mass,
    position: [p[0] + n[0] * from, p[1], p[2] + n[2] * from], velocity: [-n[0] * S.speed, 0, -n[2] * S.speed] });
const meet = Math.ceil(from / S.speed * 60);
let done = 0;
[0.15, 0.6, 2, 5].forEach((t, i) => {
    const to = meet + Math.round(t * 60);
    step(to - done);
    done = to;
    shot(name(`${i + 1}at${t}s`));
});
console.log(`look_wreck: ${bname} ${sname} at ${at}: ${JSON.stringify(d.stats)}`);
