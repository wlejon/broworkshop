// What lib/draw/face.js promises: muscles take the skin the way they are said to, one side
// without the other; what is on the skin goes with it and with the head; and a thought comes to the
// eyes before the brows, and to the brows before the mouth.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_face.js
import { createFace, createMind } from '/lib/draw/face.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 500;
const ctx = canvas.getContext('2d'), HOW = { x: 200, y: 240, scale: 1 };
const face = createFace({ age: 0, colors: { iris: '#00ff00', white: '#ffffff', inside: '#0000ff', skin: '#e0b090' } });
const shot = (pose) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 400, 500); face.draw(ctx, pose, { ...HOW, seed: 1, shade: 0.4 }); return ctx.getImageData(0, 0, 400, 500).data; };
const count = (d, is) => { let n = 0, x = 0, y = 0; for (let i = 0; i < d.length; i += 4) if (is(d[i], d[i + 1], d[i + 2])) { n++; x += (i / 4) % 400; y += Math.floor(i / 1600); } return { n, x: x / n, y: y / n }; };
const green = (r, g, b) => g > r + 40 && g > b + 40, blue = (r, g, b) => b > r + 60 && b > g + 60;
const at = (pose, x, y) => face.place(pose, [x, y], HOW), rest = (x, y) => at({}, x, y);

const [cx, cy] = rest(46, 128), [sx, sy] = at({ smile: 1 }, 46, 128), [dx, dy] = at({ sad: 1 }, 46, 128);
check(sy < cy - 10 && sx > cx + 10 && dy > cy + 8, 'a smile takes the lips up and out, and grief takes them down', [[cx, cy], [sx, sy], [dx, dy]]);
const one = { smile: [1, 0] };
check(at(one, -46, 128)[1] < cy - 10 && Math.abs(at(one, 46, 128)[1] - cy) < 2, 'one side goes without the other', [at(one, -46, 128), at(one, 46, 128)]);
check(at({ innerUp: 1 }, 26, -48)[1] < rest(26, -48)[1] - 12 && Math.abs(at({ innerUp: 1 }, 110, -40)[1] - rest(110, -40)[1]) < 4, 'worry lifts the inner end of a brow and leaves the outer');
check(at({ knit: 1 }, 26, -48)[1] > rest(26, -48)[1] + 8 && at({ knit: 1 }, 26, -48)[0] < rest(26, -48)[0] - 6, 'a frown brings it down and in');
check(at({ jaw: 1 }, 0, 180)[1] > rest(0, 180)[1] + 30 && Math.abs(at({ jaw: 1 }, 0, 60)[1] - rest(0, 60)[1]) < 1, 'the jaw takes the chin and not the nose');
check(at({ yaw: 0.4 }, 0, 68)[0] > at({ yaw: 0.4 }, 0, 5)[0] + 5, 'turned, the tip of the nose goes further than its root');

const open = count(shot({}), green), left = count(shot({ look: [-1, 0] }), green), right = count(shot({ look: [1, 0] }), green), shut = count(shot({ shut: 1 }), green);
const eye = (r, g, b) => green(r, g, b) || Math.min(r, g, b) > 190, [seen, narrow, wide] = [{}, { tight: 1 }, { wide: 1 }].map((pose) => count(shot(pose), eye).n);
check(open.n > 200 && shut.n === 0 && narrow < 0.8 * seen && wide > 1.1 * seen, 'the lids cover the eyes as they are told', [open.n, shut.n, narrow, seen, wide]);
check(left.x < open.x - 6 && right.x > open.x + 6, 'the eyes look where they are told', [left.x, open.x, right.x]);
check(count(shot({}), blue).n === 0 && count(shot({ jaw: 0.7, part: 1 }), blue).n > 150, 'the mouth is shut until it is opened');
const a = shot({ smile: 0.5 }), b = shot({ smile: 0.5 });
check(a.every((v, i) => v === b[i]), 'the same pose and seed draw the same face');

const mind = createMind([{ at: 0, feel: {} }, { at: 1, feel: { innerUp: 1, smile: [1, 0.4] }, look: [1, 0], head: { yaw: 0.3 }, blink: true }, { at: 3, feel: { knit: 1 }, keep: ['mouth'], shake: 2, far: 0.1 }], { seed: 2 });
const when = (get) => { for (let t = 1; t < 3; t += 0.01) if (get(mind(t)) > 0.5) return t; return 9; };
const times = [when((p) => p.look[0]), when((p) => p.innerUp[0]), when((p) => p.smile[0])];
check(times[0] < times[1] && times[1] < times[2] && times[2] < 2, 'a thought comes to the eyes, then the brows, then the mouth', times);
check(mind(1.03).shut[0] > 0.6 && mind(0.8).shut[0] === 0 && mind(1.6).shut[0] === 0, 'and she blinks as it comes');
const late = mind(2.95), after = mind(4.4);
check(Math.abs(late.smile[1] / late.smile[0] - 0.4) < 0.02 && after.innerUp[0] < 0.05 && after.knit[0] > 0.95 && Math.abs(after.smile[0] - 1) < 0.02, 'what is kept stays when the rest has gone', [late.smile, after]);
const eyes = createMind([{ at: 0 }, { at: 1, feel: { size: 1.2 } }, { at: 2, feel: { smile: 1 } }]);
check(eyes(0.5).size === 1 && Math.abs(eyes(1.9).size - 1.2) < 0.01 && Math.abs(eyes(3).size - 1) < 0.01, 'pupils no thought speaks of are as they usually are', [eyes(0.5).size, eyes(1.9).size, eyes(3).size]);
const dark = (r, g, b) => r < 60 && g < 40 && b < 45, pupils = (size) => { const d = shot({ size, look: [0, 0] }); return count(d, dark).n; };
check(pupils(1.2) > pupils(0.6) + 40, 'and they open and close', [pupils(1.2), pupils(0.6)]);
const yaws =Array.from({ length: 60 }, (_, i) => mind(3.2 + i / 60).yaw); check(Math.max(...yaws) - Math.min(...yaws) > 0.1, 'the head shakes', yaws);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
