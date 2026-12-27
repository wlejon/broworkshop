// What lib/draw promises: a figure's features go round with it and are hidden
// when they should be, a seed draws the same line, and a trail follows.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_draw.js
import { amiss } from '/lib/draw/amiss.js';
import { createFigure, egg } from '/lib/draw/figure.js';
import { even } from '/lib/draw/line.js';
import { createTrail, keys } from '/lib/draw/move.js';
import { createWalk } from '/lib/draw/walk.js';
import { createActor, eyeMarks, mouthMarks, MOODS } from '/lib/draw/act.js';
import { createWashes } from '/lib/draw/wash.js';
import { arm, createHands } from '/lib/draw/limb.js';
import { createLight } from '/lib/draw/light.js';
import { createShots, createStage, unheard } from '/lib/draw/stage.js';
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
const eyes = eyeMarks({ open: 1, look: [1, 0] }, { lon: 30, w: 10, h: 12, white: '#ffffff' }), dots = eyes.filter((q) => q.dot);
check(dots.length === 6 && dots[1].dot[0] > dots[0].dot[0] && dots[1].dot[0] + dots[1].dot[2] < dots[0].dot[0] + dots[0].dot[2] + 1 && eyeMarks({ open: 0.1 }, {}).every((q) => q.line), 'eyes with a white look aside and stay in it, and shut they are lines', dots.map((q) => q.dot));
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

// Hands: they get to what they reach for, stay with it when it moves, and say when.
const cup = (t) => [40 + 10 * t, -20, 0], hands = createHands({ places: { hang: (t, s) => [s * 50, 60, 0], cup }, L: [[0, 'hang'], [1, 'cup', { over: 0.5, hold: 1 }]], R: [[0, 'hang']] });
const held = hands.at(3), rest = hands.at(0.9);
check(rest.L.at[1] === 60 && rest.L.hold === 0 && Math.hypot(...held.L.at.map((q, i) => q - cup(3)[i])) < 1e-9 && held.L.hold === 1, 'a hand that has hold of a thing goes with it', [rest, held]);
check(hands.at(1.25).L.moving > 0.9 && held.L.moving === 0 && hands.lands.length === 1 && hands.lands[0].at === 1.5, 'and it is known when it gets there', hands.lands);
const limb = arm({ shoulder: [0, 0, 0], to: [300, 0, 0], long: 100, names: ['a', 'h'] }), least = arm({ shoulder: [0, 0, 0], to: [60, 0, 0], long: 100, names: ['a', 'h'] });
check(Math.abs(limb.h[1][0] - 98.5) < 0.01 && Math.abs(least.h[1][0] - 60) < 0.01, 'an arm is as long as it is', [limb.h[1], least.h[1]]);
try { createHands({ places: { hang: () => [0, 0, 0] }, L: [[0, 'hnag']] }); why = ''; } catch (e) { why = e.message; }
check(why.includes('hnag') && why.includes('hang'), 'a place there is not says which there are', why);

// A stage: what a camera looks at is in the middle; what is far off goes by slower; a draft is the same picture.
const stage = createStage({ width: 960, height: 540, home: [0, -100], wide: 1920 }); stage.look([200, -100, 960]);
const mid = stage.to([200, -100]), sky = stage.to([0, -100], 0);
check(Math.abs(mid[0] - 480) < 1e-9 && Math.abs(mid[1] - 270) < 1e-9 && Math.abs(stage.size() - 1) < 1e-9 && Math.abs(sky[0] - 480) < 1e-9 && Math.abs(stage.size(0) - 0.5) < 1e-9, 'what is looked at is in the middle, and the sky stays', [mid, sky, stage.size(), stage.size(0)]);
check(stage.sees([600, -100]) && !stage.sees([700, -100]) && stage.sees([700, -100], 40) && stage.line < 1, 'it knows what is in the picture', [stage.to([600, -100]), stage.to([700, -100])]);
const shots = createShots([{ at: 0, name: 'far', cam: [0, 0, 1920] }, { at: 2, name: 'near', cam: [[0, [0, 0, 900]], [1, [100, 0, 900]]] }], { until: 5 }), cut = shots.at(2.5);
check(shots.at(1.99).shot.name === 'far' && cut.shot.name === 'near' && cut.u === 0.5 && cut.shot.cam(0.5)[0] > 0 && cut.shot.cam(0.5)[0] < 100 && cut.shot.long === 3, 'shots follow each other', cut);
try { createShots([{ at: 3, name: 'late' }, { at: 1, name: 'early' }], { until: 5 }); why = ''; } catch (e) { why = e.message; } check(why.includes('late'), 'and only forward', why);
const quiet = unheard([{ at: 1, what: 'step' }, { at: 2, what: 'knock' }, { at: 4, what: 'step' }], [{ at: 1.05 }], { shots, shows: (s) => s.name === 'far' || s.at === 2 });
check(quiet.map((q) => q.at).join(' ') === '2 4', 'what is seen and not heard is found', quiet);

// Light: the dark is as it was said, a white lamp stays white wherever it reaches, and the side to it is brighter.
const lamp = createLight({ width: 300, height: 300 }), now = { dark: '#203060', lamps: [{ x: 0, y: 150, reach: 260, color: '#ffffff', power: 1 }] };
ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 300, 300); lamp.over(ctx, now);
const lit = Array.from({ length: 30 }, (_, i) => [...ctx.getImageData(i * 10 + 5, 150, 1, 1).data]), hue = lit.map(([r, g, b]) => (255 - r) * (255 - 0x60) - (255 - b) * (255 - 0x20));
check(Math.abs(lit[29][0] - 0x20) < 3 && Math.abs(lit[29][2] - 0x60) < 3 && lit[0][0] > 235, 'dark where no lamp reaches, light at it', [lit[0], lit[29]]);
check(hue.every((v) => Math.abs(v) < 255 * 6) && lit.every((q, i) => !i || q[0] <= lit[i - 1][0] + 1), 'and no other colour on the way', lit);
ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 300, 300); lamp.drawn(ctx, now, (g) => { g.fillStyle = '#808080'; g.fillRect(100, 100, 100, 100); }, { across: [100, 200], middle: 150, round: 14 });
const [to, from, off] = [103, 197, 60].map((x) => ctx.getImageData(x, 150, 1, 1).data[0]); check(to > 140 && from < 125 && off === 128, 'a thing is bright towards the lamp and shaded away from it', [to, from, off]);
const g2 = lamp.layer('one'); g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, 100, 300); lamp.over(g2, now, { within: true }); check(g2.getImageData(200, 150, 1, 1).data[3] === 0 && g2.getImageData(50, 150, 1, 1).data[3] === 255, 'a layer is lit where something is on it');

// A hat's brim, tipped toward us and turned, is a smooth oval as wide as it is, and tipped back only its near half.
const hat = createFigure({ joints: { hat: { at: [0, 0, 0] } }, parts: [{ name: 'brim', on: 'hat', fill: '#884400', worn: true, rings: [[-25, 40, 40, 0], [-21, 60, 62, 1], [-17, 58, 60, 1]] }] });
const brim = (pitch, yaw) => hat.shapes({ hat: { yaw, pitch } }, { tilt: 0.12 })[0].outline, span = (o, e) => Math.max(...o.map((p) => p[e])) - Math.min(...o.map((p) => p[e]));
for (const [pitch, yaw] of [[0.5, 0], [0.7, 0.6], [0.35, -0.9]]) { const o = brim(pitch, yaw), n = o.length, bends = o.filter((p, i) => { const a = o[(i + n - 4) % n], b = o[(i + 4) % n]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) < -0.6; }).length; check(bends === 0 || bends === n, 'a brim has no dents', [pitch, yaw, bends, n]); check(span(o, 0) > 112 && span(o, 0) < 130, 'and its whole width', span(o, 0)); }
check(span(brim(-0.6, 0), 1) < span(brim(0.6, 0), 1) * 0.75, 'tipped back, the far half is behind the head', [span(brim(-0.6, 0), 1), span(brim(0.6, 0), 1)]);

// A raised arm: before the head, and its shoulder still under the scarf; and what amiss() says when it is not.
const wearer = (root) => createFigure({ width: 2, joints: { c: { at: [0, 0, 0] } }, parts: [
    { name: 'body', on: 'c', layer: 0, fill: '#888888', rings: [[0, 60, 60], [100, 70, 60]] },
    { name: 'scarf', on: 'c', layer: 2, around: true, fill: '#ff0000', rings: [[-10, 50, 50], [10, 60, 55], [30, 50, 50]] },
    { name: 'armL', on: 'c', layer: 5, ...(root ? { root: { layer: 1 } } : {}), fill: '#0000ff', limb: [[55, 30, 0, 18], [100, 20, 20, 16], [70, -60, 40, 14]] },
] });
const over = amiss(wearer(false).shapes({})), under = amiss(wearer(true).shapes({})), split = wearer(true).shapes({}).map((s) => s.name).join();
check(over.length === 1 && over[0].part === 'armL' && /scarf/.test(over[0].what), 'a shoulder over a scarf is amiss', over);
check(!under.length && split === 'body,armL,scarf,armL', 'with a `root` it is under it and the hand in front', [under, split]);
const eared = (z) => createFigure({ width: 2, joints: { h: { at: [0, 0, 0] } }, parts: [{ name: 'head', on: 'h', layer: 2, fill: '#888888', rings: egg(0, 60, 60) }, ...[-1, 1].flatMap((s) => [
    { name: 'ear' + s, on: 'h', layer: 1, fill: '#888888', limb: [[s * 60, -40, 0, 26], [s * 64, -46, 0, 24]] }, { name: 'inner' + s, on: 'h', layer: s < 0 ? z : 3, fill: '#ff0000', limb: [[s * 41, -30, 0, 7], [s * 42, -30, 0, 7]] }])] });
check(amiss(eared(1.5).shapes({})).some((a) => a.part === 'inner-1') && !amiss(eared(3).shapes({})).length, 'one ear with its pink and one without is amiss', amiss(eared(1.5).shapes({})));

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
