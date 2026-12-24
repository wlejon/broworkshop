// What lib/draw promises: a figure's features go round with it and are hidden
// when they should be, a seed draws the same line, and a trail follows.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_draw.js
import { createFigure, egg } from '/lib/draw/figure.js';
import { even } from '/lib/draw/line.js';
import { createTrail, keys } from '/lib/draw/move.js';
import { createWalk } from '/lib/draw/walk.js';
import { createActor, mouthMarks, MOODS } from '/lib/draw/act.js';
import { createWashes } from '/lib/draw/wash.js';
import { layOut } from '/lib/sing/voice.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 300;
const ctx = canvas.getContext('2d');
const head = (marks, more = {}) => createFigure({ ink: '#000000', width: 2, joints: { neck: { at: [0, 0, 0] } }, parts: [{ name: 'head', on: 'neck', fill: '#ffffff', rings: egg(0, 90, 90), marks, ...more }] });
/** Draws it and gives, for the px of a colour, how many there are and how far they reach. */
const seen = (figure, pose, [r, g, b], how = {}) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 300, 300);
    const outlines = figure.draw(ctx, pose, { x: 150, y: 150, tilt: 0, wander: 0, ...how }), d = ctx.getImageData(0, 0, 300, 300).data;
    let n = 0, sum = 0, lo = 300, hi = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 30) { const x = (i / 4) % 300; n++; sum += x; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    return { n, x: sum / n, lo, hi, outlines };
};
const RED = [255, 0, 0], turn = (deg) => ({ neck: { yaw: deg * Math.PI / 180 } });

const eye = head([{ dot: [0, 0, 12, 12], fill: '#ff0000' }]);
const front = seen(eye, turn(0), RED), side = seen(eye, turn(60), RED), back = seen(eye, turn(180), RED);
check(Math.abs(front.x - 150) < 2 && Math.abs(side.x - 150 - 90 * Math.sin(Math.PI / 3)) < 4, 'an eye goes round with the head', [front.x, side.x]);
check(side.n < front.n * 0.7 && back.n === 0, 'narrows, and is not seen from behind', [front.n, side.n, back.n]);
const cheated = seen(head([{ dot: [0, 0, 12, 12], fill: '#ff0000', cheat: 12 }]), turn(45), RED), honest = seen(eye, turn(45), RED);
check(cheated.x < honest.x - 5 && cheated.n > honest.n, '`cheat` draws it nearer us at three quarters', [cheated.x, honest.x]);

const face = head([{ edge: [[-75, -50], [75, -50], [75, 50], [-75, 50]], fill: '#ff0000', edgeLine: false }]);
const seenAt = [0, 45, 90, 135, 180, 225, 270].map((a) => seen(face, turn(a), RED));
check(seenAt[0].n > seenAt[1].n && seenAt[1].n > seenAt[2].n && seenAt[2].n > seenAt[3].n && seenAt[3].n > 0 && seenAt[4].n === 0, 'a face is less and less of what is seen, to none', seenAt.map((s) => s.n));
check(seenAt[3].lo > 200 && seenAt[5].hi < 100, 'its last sliver is on the side it went', [seenAt[3].lo, seenAt[5].hi]);
const back2 = seen(face, { neck: { yaw: Math.PI, pitch: -0.4 } }, RED);
check(back2.n === 0, 'and a head thrown back does not show it behind', back2.n);

const nosed = head(null, { bumps: [{ lon: 0, y: 0, out: 20, wide: 12, tall: 12 }] });
const reach = (deg) => Math.max(...seen(nosed, turn(deg), RED).outlines.head.map((p) => p[0]));
check(reach(90) > reach(0) + 14, 'a nose is there in profile and not from the front', [reach(0), reach(90)]);

const shot = (seed) => { ctx.clearRect(0, 0, 300, 300); eye.draw(ctx, turn(20), { x: 150, y: 150, seed }); return [...ctx.getImageData(0, 0, 300, 300).data]; };
const [a, b, c] = [shot(4), shot(4), shot(5)];
check(a.every((v, i) => v === b[i]), 'the same seed draws the same drawing');
check(a.some((v, i) => Math.abs(v - c[i]) > 60), 'another draws it again');

const line = even([[0, 0], [100, 0], [100, 50]], { step: 10, smooth: 0 });
check(line.length === 16 && line.every((p, i) => !i || Math.abs(Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) - 10) < 0.01), 'even() spaces points evenly', line.length);
const k = keys([[1, 0], [2, 10, 'line'], [3, 4]]);
check(k(0) === 0 && Math.abs(k(1.5) - 5) < 1e-9 && k(9) === 4, 'keys() holds its ends and runs between', [k(0), k(1.5), k(9)]);

const trail = createTrail({ lengths: [20, 20, 20] });
for (let i = 0; i < 24; i++) trail.step([0, 0, 0], [0, 1, 0], 1 / 24);
trail.step([30, 0, 0], [0, 1, 0], 1 / 24);
check(trail.points[0][0] === 30 && trail.points[3][0] < 20, 'a trail comes after what it hangs from', trail.points);
for (let i = 0; i < 96; i++) trail.step([30, 0, 0], [0, 1, 0], 1 / 24);
const p = trail.points;
check(Math.abs(p[3][0] - 30) < 1 && Math.abs(p[3][1] - 60) < 3, 'and hangs still under it in the end', p);

// (Past a nose the far side of a ring is seen again: the eye must not be drawn out to there.)
const far = head([-1, 1].map((k) => ({ cheat: 12, keep: 0.62, dot: [k * 26, 5, 8, 12], fill: '#ff0000' })), { bumps: [{ lon: 0, y: 5, out: 12, wide: 11, tall: 9 }] });
const near1 = head([{ cheat: 12, keep: 0.62, dot: [26, 5, 8, 12], fill: '#ff0000' }], { bumps: [{ lon: 0, y: 5, out: 12, wide: 11, tall: 9 }] });
let widest = [0, 0]; for (let a = -110; a <= 110; a += 2) { const e = seen(near1, turn(a), RED), w = e.n ? e.hi - e.lo : 0; if (w > widest[0]) widest = [w, a]; }
check(widest[0] < 32, 'an eye going round past a nose stays an eye', widest);
check(seen(far, turn(0), RED).n > 1.6 * seen(near1, turn(0), RED).n && seen(far, turn(80), RED).n > 0, 'and of two, the near one is seen from the side');

// A walk: where the body goes is given; the feet do not slide.
const go = keys([[0, 0], [0.5, 0], [3, 420, 'soft'], [4, 420]]), walk = createWalk({ where: (t) => ({ x: go(t), z: 0, yaw: 1.2 }), until: 4, apart: 30, stride: 70 });
check(walk.steps.length >= 5 && walk.steps.every((q, i) => !i || q.foot !== walk.steps[i - 1].foot || q.hard < 0.6), 'it steps from foot to foot', walk.steps.map((q) => q.foot).join(''));
let slid = 0, both = 0, longest = 0;
for (let t = 0.02; t < 4; t += 0.02) {
    const a1 = walk.at(t - 0.02), b1 = walk.at(t); let up = 0;
    for (const k of ['L', 'R']) { const [u, v] = [a1.feet[k].at, b1.feet[k].at]; if (v[1] === 0 && u[1] === 0) slid = Math.max(slid, Math.hypot(u[0] + a1.x - v[0] - b1.x, u[2] - v[2])); else up++; longest = Math.max(longest, Math.hypot(v[0], v[2])); }
    if (up === 2) both++;
}
check(slid < 0.01 && both === 0, 'a foot that is down stays where it is, and one always is', [slid, both]);
check(longest < 110, 'and none is left behind', longest);
const still = walk.at(3.9).feet;
check(Math.abs(Math.hypot(still.L.at[0] - still.R.at[0], still.L.at[2] - still.R.at[2]) - 60) < 14, 'it ends standing, feet side by side', still);

// A face: eyes before the head, a mouth shut on an M, a mood there is.
const line2 = layOut({ bpm: 60, notes: [{ at: 1, for: 1, note: 'A4', sing: 'M AA' }] }), m = line2.sounds.find((q) => q.phone === 'M'), v = line2.sounds.find((q) => q.phone === 'AA');
const her = createActor({ looks: [[0, [0, 0]], [3, [0.8, 0]]], says: [{ at: 0, line: line2 }], until: 5, seed: 2 });
const glance = her.at(3.1), after = her.at(4.4);
check(glance.face.look[0] > 0.6 && glance.head.yaw < 0.2 && after.head.yaw + after.chest.yaw > 0.5, 'the eyes go first and the head comes after', [glance.face.look, glance.head.yaw, after.head.yaw]);
check(her.at((m.from + m.to) / 2).face.mouth.open < 0.09 && her.at((v.from + v.to) / 2).face.mouth.open > 0.6 && her.at(4.4).face.mouth === null, 'lips meet for an M and part for an AH', [m, v]);
check(mouthMarks({ smile: 1, mouth: null }).length === 1 && mouthMarks({ mouth: { open: 1, wide: 1, round: 0, teeth: 1 } }).length > 1, 'a shut mouth is a line, an open one a shape');
let why = ''; try { createActor({ feels: [[0, 'hungry']] }); } catch (e) { why = e.message; }
check(why.includes('hungry') && why.includes(Object.keys(MOODS)[0]), 'a mood there is not says which there are', why);

// A wash: its colour's, uneven, and without a seam where it repeats.
const page = document.createElement('canvas'); page.width = 768; page.height = 256;
{ const g = page.getContext('2d'), sky = g.createLinearGradient(0, 0, 768, 0); sky.addColorStop(0, '#202020'); sky.addColorStop(1, '#f0f0f0'); g.fillStyle = sky; g.fillRect(0, 0, 768, 256); }
const wide = document.createElement('canvas'); wide.width = 1200; wide.height = 40;
const wc = wide.getContext('2d'), washes = createWashes(wc, page, { keep: ['#ffffff'] });
wc.fillStyle = washes('#808080', [600, 20], 0); wc.fillRect(0, 0, 1200, 40);
const row = wc.getImageData(0, 20, 1200, 1).data; let jump = 0, lo = 255, hi = 0;
for (let i = 1; i < 1200; i++) { jump = Math.max(jump, Math.abs(row[i * 4] - row[i * 4 - 4])); lo = Math.min(lo, row[i * 4]); hi = Math.max(hi, row[i * 4]); }
check(hi - lo > 12 && jump <= 3, 'a wash is uneven and has no seam', [lo, hi, jump]);
check(washes('#ffffff', [0, 0], 0) === '#ffffff', 'a colour that is kept is left alone');

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
