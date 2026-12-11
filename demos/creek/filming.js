// filming.js: what the creek's films (make_video.js, make_year.js) are shot
// with, run by bro-headless: the creek, waited for, its controls put away; the
// camera; the hour, the year and the weather set outright; and its creatures
// let live as if no one were by.
import { middle, landAt } from "/app/land.js";

export const FPS = 60, DT = 1 / FPS;
/** Where films go: tests/out/film. */
export const OUT = `${String(bro.appDir).replace(/\\/g, '/')}/../../tests/out/film`;
require('fs').mkdirSync(OUT, { recursive: true });
export const argv = bro.app.argv;
/** The number after `name` among the arguments, or `or`. */
export const flag = (name, or) => { const i = argv.indexOf(name); return i < 0 ? or : Number(argv[i + 1]); };

for (let i = 0; i < 12000 && !globalThis.creek; i++) { wallSleep(10); advanceTime(16); }
if (!globalThis.creek) throw new Error('the creek did not load');
export const creek = globalThis.creek;
const { day, year, weather, cam, breeze, clouds, dipper, VIEWS } = creek;
for (const id of ['bar', 'status', 'tip', 'cover']) document.getElementById(id).style.display = 'none';

// ── The camera ─────────────────────────────────────────────────────────────

export const mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
export const ease = (t) => t * t * (3 - 2 * t);
/** A view as VIEWS has them (x from the stream's middle, the eye's height over the ground) as it stands in the world: [eye, at, fov]. */
export const placed = ({ eye: [x, y, z], at: [u, v, w], fov }) => {
    const X = middle(z) + x;
    return [[X, Math.max(0, creek.groundAt(X, z)) + y, z], [middle(w) + u, v, w], fov];
};
export const view = (name) => placed(VIEWS[name]);
export const aim = (eye, at, fov) => {
    const d = at.map((v, i) => v - eye[i]);
    Object.assign(cam, { eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov });
};
/** From pose a to pose b, t of the way. */
export const move = (a, b, t) => aim(mix3(a[0], b[0], t), mix3(a[1], b[1], t), mix(a[2], b[2], t));
/** A place `far` m off p at `angle` round it, `up` m over where it is or over the land there. */
export const round = (p, angle, far, up) => {
    const x = p[0] + far * Math.sin(angle), z = p[2] + far * Math.cos(angle);
    return [x, Math.max(p[1] + up, Math.max(0, landAt(x, z)) + 0.12), z];
};
/** The angle round a thing that the sun shines on it from. */
export const sunward = () => { const [x, y, z] = creek.sun.direction, s = y < 0 ? -1 : 1; return Math.atan2(s * x, s * z); };
/** What follows a thing about, a little behind it. */
export const follower = (quick) => { let at = null; return (p) => (at = at ? mix3(at, p, 1 - Math.exp(-DT * quick)) : [...p]); };

// ── The time and the weather ───────────────────────────────────────────────

export const when = (at, hour) => { day.hour = hour; year.apply(at); };
export const sky = (grey = 0, rain = 0, wet = 0, pour = 0) => { weather.set({ grey, rain, wet, pour }); };
/** The clouds go by `times` as fast. */
export const hurry = (times) => clouds.update(DT * (times - 1), breeze.way, cam.eye);

// ── The creatures ──────────────────────────────────────────────────────────

const held = [];
/** Put back all that was changed for a shot, and what `undo` adds. */
export const release = () => { while (held.length) held.pop()(); };
export const undo = (back) => held.push(back);
/** It lives as if the eye were far off, or at `eye` (or what that gives). */
export const unseen = (who, eye, as = (now) => now) => {
    const real = who.update;
    undo(() => { who.update = real; });
    who.update = (dt, _, now, ...rest) => real.call(who, dt, typeof eye === 'function' ? eye() : eye ?? [0, 60, 400], as(now), ...rest);
};
/** For unseen: as if it rained, when none of them goes anywhere of itself. */
export const staying = (now) => Object.assign(Object.create(now), { rain: 1 });
export const live = (who, seconds, eye) => { for (let i = 0; i < seconds * 30; i++) who.update(1 / 30, eye, day, breeze); };

/** The tops of the stones in the stream, as the dipper finds them, the nearest the bank first. */
export const TOPS = [];
for (let i = 0; i < 4000; i++) {
    if (!dipper.aloft) { if (!TOPS.includes(dipper.at)) TOPS.push(dipper.at); dipper.leave([0, 0, 400]); }
    dipper.update(0.1, [0, 60, 400], { elevation: 30, rain: 0, grey: 0 });
}
TOPS.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
