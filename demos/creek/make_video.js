// make_video.js: a film of a year by the creek, the hours and the seasons
// running by, and between them what lives there, near. Not a test.
//
// Each shot is a file of its own, its picture by VideoEncoder and its sound as
// the audio engine mixed it, and they are joined after with dissolves
// (join_video.sh):
//   ../bro/build/Release/bro-headless.exe --grant declared,files --width 2560 --height 1440 demos/creek \
//       demos/creek/make_video.js [-- shot ...] [--stills N]
// With no shot named, all of SHOTS. --stills N: N pictures over each shot
// (tests/out/film/NAME-0.png ...), and no film.
import { middle, halfWidth, landAt, soilAt } from "/app/land.js";
import { SEASONS } from "/app/year.js";

const argv = bro.app.argv, flag = (name, or) => { const i = argv.indexOf(name); return i < 0 ? or : Number(argv[i + 1]); };
const STILLS = flag('--stills', 0), FPS = 60, DT = 1 / FPS;
const OUT = `${String(bro.appDir).replace(/\\/g, '/')}/../../tests/out/film`;
require('fs').mkdirSync(OUT, { recursive: true });

for (let i = 0; i < 12000 && !globalThis.creek; i++) { wallSleep(10); advanceTime(16); }
if (!globalThis.creek) throw new Error('the creek did not load');
const creek = globalThis.creek, { scene, day, year, weather, cam, breeze, clouds, sound, treadAt, VIEWS } = creek;
const { dipper, deer, heron, finches, geese, life, dragonflies, log, fire } = creek;
for (const id of ['bar', 'status', 'tip', 'cover']) document.getElementById(id).style.display = 'none';

// ── The camera ─────────────────────────────────────────────────────────────

const mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const ease = (t) => t * t * (3 - 2 * t);
/** One of VIEWS as it stands in the world: [eye, at, fov]. */
const view = (name) => {
    const { eye: [x, y, z], at: [u, v, w], fov } = VIEWS[name], X = middle(z) + x;
    return [[X, Math.max(0, creek.groundAt(X, z)) + y, z], [middle(w) + u, v, w], fov];
};
const aim = (eye, at, fov) => {
    const d = at.map((v, i) => v - eye[i]);
    Object.assign(cam, { eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov });
};
/** From pose a to pose b, t of the way. */
const move = (a, b, t) => aim(mix3(a[0], b[0], t), mix3(a[1], b[1], t), mix(a[2], b[2], t));
/** A place `far` m off p at `angle` round it, `up` m over where it is or over the land there. */
const round = (p, angle, far, up) => {
    const x = p[0] + far * Math.sin(angle), z = p[2] + far * Math.cos(angle);
    return [x, Math.max(p[1] + up, Math.max(0, landAt(x, z)) + 0.12), z];
};
/** The angle round a thing that the sun shines on it from. */
const sunward = () => { const [x, y, z] = creek.sun.direction, s = y < 0 ? -1 : 1; return Math.atan2(s * x, s * z); };
/** What follows a thing about, a little behind it. */
const follower = (quick) => { let at = null; return (p) => (at = at ? mix3(at, p, 1 - Math.exp(-DT * quick)) : [...p]); };

// ── The time and the weather ───────────────────────────────────────────────

const when = (at, hour) => { day.hour = hour; year.apply(at); };
const sky = (grey = 0, rain = 0, wet = 0, pour = 0) => { weather.set({ grey, rain, wet, pour }); };
/** The clouds go by `times` as fast. */
const hurry = (times) => clouds.update(DT * (times - 1), breeze.way, cam.eye);
/** A creature lives as if the eye were far off. */
const held = [];
const unseen = (who, eye) => {
    const real = who.update;
    held.push(() => { who.update = real; });
    who.update = (dt, _, ...rest) => real.call(who, dt, typeof eye === 'function' ? eye() : eye ?? [0, 60, 400], ...rest);
};
const live = (who, seconds, eye) => { for (let i = 0; i < seconds * 30; i++) who.update(1 / 30, eye, day, breeze); };

/** The tops of the stones in the stream, as the dipper finds them, the nearest the bank first. */
const TOPS = [];
for (let i = 0; i < 4000; i++) {
    if (!dipper.aloft) { if (!TOPS.includes(dipper.at)) TOPS.push(dipper.at); dipper.leave([0, 0, 400]); }
    dipper.update(0.1, [0, 60, 400], { elevation: 30, rain: 0, grey: 0 });
}
TOPS.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
console.log(`make_video: stones ${TOPS.map((p) => p.map((v) => v.toFixed(1)).join()).join(' ')}`);

// ── The film ───────────────────────────────────────────────────────────────

const { spring, summer, autumn, winter } = SEASONS;

/**
 * Each shot: `secs` long; `set` makes it ready and gives what is done before
 * each of its frames, told t (0 to 1) and the frame's number; `warm` s are let
 * go by before it, at t = 0; `loud`, what its sound is turned down to, so near.
 */
const SHOTS = {
    dawn: { secs: 4.6, set() {
        const a = view('bank'), b = [[a[0][0] + 0.35, a[0][1] - 0.15, a[0][2] - 0.9], a[1], 44];
        return (t) => { sky(); when(spring + 0.12, mix(5.9, 9, ease(t))); hurry(10); move(a, b, t); };
    } },
    web: { secs: 2.4, set() {
        when(spring + 0.2, 8); sky();
        const { line, along } = log.boughs.find((b) => b.along[0][1] > 0.28), at = (t) => line[Math.round(t * (line.length - 1))];
        const rim = [at(0.82), at(0.66), at(0.5), ...along], hub = [0, 1, 2].map((j) => rim.reduce((s, q) => s + q[j], 0) / rim.length);
        const u = rim[0].map((v, j) => v - hub[j]), w = along[2].map((v, j) => v - hub[j]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...f);
        const side = f[1] > 0 ? -1 : 1, from = (over, up) => hub.map((v, j) => v + side * f[j] / l * 0.6 + over * u[j] + (j === 1 ? up : 0));
        return (t) => aim(mix3(from(-0.15, 0.2), from(0.15, 0.14), t), hub, mix(28, 26, t));
    } },
    dipper: { secs: 3, set() {
        when(spring + 0.3, 12.5); sky();
        // (It keeps to its stone until it is told to go.)
        let stay = true;
        const real = dipper.update;
        held.push(() => { dipper.update = real; });
        dipper.update = (dt, _, now) => real(dt, [0, 60, 400], stay ? Object.assign(Object.create(now), { rain: 1 }) : now);
        const p = TOPS[0], a = sunward() + 0.5;
        // (Till it has come down on it half turned to the eye.)
        const turned = () => { for (let i = 0; i < 60; i++) dipper.update(DT, null, day); const off = dipper.yaw - a, by = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))); return by > 0.5 && by < 1.4; };
        while (dipper.aloft || dipper.at !== p || !turned()) { if (!dipper.aloft) dipper.leave([0, 0, 400]); dipper.update(DT, null, day); }
        return (t) => {
            if (t > 0.8 && stay) { stay = false; dipper.leave([p[0], 1, p[2] + 40]); }
            aim(round(p, a, 0.62, 0.12), [p[0], p[1] + 0.06, p[2]], mix(27, 24, t));
        };
    } },
    trout: { secs: 2.8, set() {
        when(summer - 0.3, 11); sky();
        unseen(life);
        // (One that holds over the open bed, off the stones that stand out of the water.)
        const clear = (f) => Math.min(...TOPS.map((p) => Math.hypot(p[0] - f.at[0], p[2] - f.at[2])));
        const f = life.trout.each.filter((o) => clear(o) > 1.1).sort((a, b) => Math.abs(a.at[2]) - Math.abs(b.at[2]))[0];
        let up = false;
        f.left = 60;
        return (t) => {
            if (t > 0.35 && !up) { up = true; life.trout.rise(f); }
            aim([f.at[0] + 0.6, 0.68, f.at[2] + 0.42], [f.at[0] - 0.02, -0.05, f.at[2] - 0.02], mix(42, 39, t));
        };
    } },
    finches: { secs: 3, set() {
        when(summer - 0.2, 10); sky();
        const eye = view('bank')[0];
        unseen(finches, eye);
        // (On the shingle, where they are seen.)
        const bare = () => finches.each.every((b) => soilAt(b.at[0], b.at[2]) < 0.35);
        for (let i = 0; i < 400; i++) { finches.settle(eye); if (finches.place === 'ground' && bare()) break; }
        const mid = [0, 1, 2].map((j) => finches.each.reduce((s, b) => s + b.at[j], 0) / finches.each.length), from = round(mid, sunward() + 0.6, 2.3, 0.5);
        let off = false;
        return (t) => { if (t > 0.68 && !off) { off = true; finches.leave(eye); } aim(from, [mid[0], mid[1] + mix(0.05, 0.3, ease(Math.max(0, (t - 0.6) / 0.4))), mid[2]], mix(30, 34, t)); };
    } },
    summer: { secs: 4.4, set() {
        const a = view('downstream'), b = [[a[0][0] + 0.5, a[0][1] + 0.1, a[0][2] + 0.4], a[1], 48];
        return (t) => { sky(); when(mix(0.8, 1.1, t), mix(10.5, 16.5, t)); hurry(16); move(a, b, t); };
    } },
    dragonfly: { secs: 2.4, set() {
        when(summer, 13); sky();
        unseen(dragonflies);
        const d = dragonflies.each[0], perch = [TOPS[2][0], TOPS[2][1] + 0.015, TOPS[2][2]], a = sunward() + 0.5;
        let off = false;
        return (t) => {
            if (t < 0.78) Object.assign(d, { out: true, perch: -1, hover: 0, rest: 5, yaw: a + 0.9, p: [...perch], v: [0, 0, 0] });
            else if (!off) { off = true; Object.assign(d, { perch: -1, rest: 0, left: 60 }); }
            aim(round(perch, a, 0.6, 0.4), perch, mix(13, 11, t));
        };
    } },
    butterfly: { secs: 2.5, set() {
        when(summer + 0.25, 12); sky();
        const eye = view('bank')[0];
        unseen(life, eye);
        life.update(DT, eye, day, breeze);
        // (Basking on a stone by the water, its wings to the sun.)
        const b = life.flutterers.each.find((e) => !e.lost && e.kind === 3) ?? life.flutterers.each.find((e) => !e.lost), p = TOPS[1], a = sunward();
        return (t) => {
            if (t < 0.8) Object.assign(b, { p: [p[0], p[1] + 0.005, p[2]], rest: 3, lost: false, yaw: a + 0.8 }); else b.rest = Math.min(b.rest, 0.01);
            aim(round(p, a + 0.4, 0.36, 0.26), [p[0], p[1] + 0.02, p[2]], mix(16, 14, t));
        };
    } },
    heron: { secs: 3.2, set() {
        when(summer + 0.3, 16); sky();
        unseen(heron, () => [heron.at[0] + 60, 0, heron.at[2]]);
        live(heron, 12, null);
        const { x, y, z, yaw } = heron.bird;
        let struck = false;
        return (t) => {
            if (t === 0) heron.hold('watch');
            if (t > 0.42 && !struck) { struck = true; heron.hold('strike', 0.42); }
            aim(round([x, y, z], yaw + 1.2, 2.5, 0.75), [x + 0.15 * Math.sin(yaw), y + 0.5, z + 0.15 * Math.cos(yaw)], mix(40, 37, t));
        };
    } },
    rain: { secs: 3.2, warm: 3, set() {
        when(summer + 0.4, 15);
        const a = view('waterline'), b = [[a[0][0], a[0][1] + 0.08, a[0][2] - 0.4], a[1], 40];
        return (t) => { sky(1, 1, 1, mix(0.35, 1, ease(t))); move(a, b, t); };
    } },
    turning: { secs: 6, set() {
        const a = view('bank'), b = [[a[0][0] - 0.3, a[0][1] + 0.1, a[0][2] + 0.5], [a[1][0] - 0.3, a[1][1] + 0.3, a[1][2]], 48];
        return (t) => { sky(); when(mix(1.45, 2.5, t), mix(14, 16.5, t)); hurry(25); move(a, b, t); };
    } },
    drink: { secs: 3, set() {
        when(autumn, 16); sky();
        const far = () => [deer.home[0] + 70, 0, deer.home[1]], told = deer.onDrink;
        let d = null;
        deer.onDrink = (one) => { d ??= one; told(one); };
        for (let i = 0; i < 400 * 30 && !d; i++) deer.update(1 / 30, far(), day);
        deer.onDrink = told;
        live(deer, 1, far());
        unseen(deer, far);
        d.left = 60;
        const s = Math.sin(d.yaw), c = Math.cos(d.yaw), from = (a, b, h) => [d.x + a * s + b * c, h, d.z + a * c - b * s], at = [d.x + 0.5 * s, d.high + 0.55, d.z + 0.5 * c];
        // (From the side the others are not on.)
        const room = (p) => Math.min(...deer.each.map((o) => Math.hypot(o.x - p[0], o.z - p[2]))), side = [1, -1].sort((i, j) => room(from(4.6, 3.6 * j, 1)) - room(from(4.6, 3.6 * i, 1)))[0];
        const a = from(5.2, 3.4 * side, 1.0), b = from(4.6, 3.9 * side, 0.95);
        // (At the hour the sun is most behind the eye.)
        const lit = (h) => { day.apply(h); return Math.cos(sunward() - Math.atan2(a[0] - d.x, a[2] - d.z)); };
        when(autumn, [9, 10, 11, 12, 13, 14, 15, 16, 17].sort((g, h) => lit(h) - lit(g))[0]);
        return (t) => aim(mix3(a, b, t), at, 36);
    } },
    stag: { secs: 3.4, warm: 5, loud: 0.3, set() {
        when(autumn, 18.9); sky();
        const d = deer.each[0], far = () => [deer.home[0] + 70, 0, deer.home[1]];
        unseen(deer, far);
        // On the shingle, side on, the low sun behind it.
        const a = sunward() + Math.PI + 0.25;
        d.z = -13; d.x = middle(d.z) - halfWidth(d.z) - 2; d.high = landAt(d.x, d.z); d.yaw = a + 1.75; d.speed = 0;
        const p = [d.x, d.high + 1.3, d.z], x = d.x + 5.5 * Math.sin(a), z = d.z + 5.5 * Math.cos(a), from = [x, treadAt(x, z) + 1.1, z];
        Object.assign(d, { left: 100, to: null, run: false, down: 0, look: 0.4 });
        // (Alone: the rest would stand before it or look out from behind.)
        for (const o of deer.each) if (o !== d) { o.node.visible = false; held.push(() => { o.node.visible = true; }); }
        let called = false;
        return (t) => { if (t > 0.12 && !called) { called = true; sound.sing('stag', cam.eye); d.left = 100; } aim(from, p, mix(36, 32, t)); };
    } },
    geese: { secs: 3, set() {
        when(autumn + 0.05, 19.2); sky();
        const eye = view('bank')[0];
        geese.pass(eye, -1);
        live(geese, 31.5, eye);
        const mid = () => [0, 1, 2].map((j) => geese.each.reduce((s, b) => s + b.p[j], 0) / geese.each.length), follow = follower(8);
        return () => aim(eye, follow(mid()), 24);
    } },
    nightfall: { secs: 5.2, set() {
        const a = view('bank'), b = [a[0], [a[1][0], a[1][1] + 0.35, a[1][2]], 47];
        return (t) => { sky(); when(autumn + 0.1, mix(19.3, 23.2, t)); hurry(18); move(a, b, ease(t)); };
    } },
    fire: { secs: 2.9, warm: 4, set() {
        when(autumn + 0.1, 23); sky();
        const [x, y, z] = fire.foot;
        return (t) => aim([x - 0.55 + 0.12 * t, y + 0.55, z + 1.5], [x, y + 0.24, z], 35);
    } },
    snowfall: { secs: 5.2, warm: 3, set() {
        const a = view('downstream'), b = [[a[0][0] + 0.4, a[0][1], a[0][2] + 0.3], a[1], 48];
        return (t) => { when(mix(2.56, 3, ease(t)), mix(12, 15.5, t)); const clears = ease(Math.max(0, (t - 0.55) / 0.45)); sky(0.9 * (1 - clears), 0.9 * (1 - ease(Math.min(1, clears * 1.6)))); hurry(16); move(a, b, t); };
    } },
    snownight: { secs: 3.4, warm: 4, set() {
        when(winter, 22.5);
        const [x, y, z] = fire.foot, a = [[x - 1.3, y + 1.0, z + 3.4], [x + 0.1, y + 0.35, z], 40];
        return (t) => { sky(0.8, 0.8); move(a, [[a[0][0] + 0.2, a[0][1] - 0.1, a[0][2] - 0.4], a[1], 38], t); };
    } },
    thaw: { secs: 5.6, set() {
        const a = view('bank');
        return (t) => { sky(); when(mix(3.2, 4.15, t), mix(8, 10.5, t)); hurry(25); move([[a[0][0] + 0.3, a[0][1] - 0.1, a[0][2] - 0.6], a[1], 45], a, ease(t)); };
    } },
};

require('fs').writeFileSync(`${OUT}/film.txt`, Object.entries(SHOTS).map(([name, { secs, loud = 1 }]) => `${name} ${secs} ${loud}\n`).join(''));
const named = argv.filter((a) => SHOTS[a]);
const tick = (each, t, i) => { each(t, i); advanceTime(1000 * DT); };
for (const name of named.length ? named : Object.keys(SHOTS)) {
    const { secs, warm = 1.5, set } = SHOTS[name], frames = Math.round(secs * FPS);
    weather.shower(false);
    const each = set();
    for (let i = 0; i < warm * FPS; i++) { tick(each, 0, 0); fire.smoke = 0; }
    let enc = null;
    if (!STILLS) {
        enc = new VideoEncoder({ path: `${OUT}/${name}.webm`, width: innerWidth, height: innerHeight, fps: FPS, codec: 'av1', bitrateKbps: 90000 });
        sound.ctx.startRecording({ channels: 2, seconds: secs + 1 });
    }
    for (let i = 0; i < frames; i++) {
        tick(each, i / (frames - 1), i);
        if (enc) enc.addViewportFrame();
        else if ((i + 1) % Math.floor(frames / STILLS) === 0) screenshot(`${OUT}/${name}-${Math.floor((i + 1) / Math.floor(frames / STILLS)) - 1}.png`);
    }
    if (enc) {
        enc.finish();
        const heard = sound.ctx.stopRecording();
        sound.ctx.exportRecordingToWav(`${OUT}/${name}.wav`);
        console.log(`make_video: ${name} ${enc.framesWritten} frames by ${enc.backend}, ${(heard.length / 2 / sound.ctx.sampleRate).toFixed(3)} s of sound`);
    } else console.log(`make_video: ${name}`);
    while (held.length) held.pop()();
}
