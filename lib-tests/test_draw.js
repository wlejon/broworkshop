// What lib/draw promises: a figure's features go round with it and are hidden
// when they should be, a seed draws the same line, and a trail follows.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_draw.js
import { createFigure, egg } from '/lib/draw/figure.js';
import { even } from '/lib/draw/line.js';
import { createTrail, keys } from '/lib/draw/move.js';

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

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
