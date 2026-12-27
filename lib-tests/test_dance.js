// What lib/draw's dance.js, cloth.js and person.js promise: feet are down on their beats and stay there, the body is falling
// toward a foot before it steps on it, a jump falls as things fall, the hips are there before the hands, an answer is
// the same to the other side; a skirt keeps its length, flies out in a turn and goes on when that stops, and legs do not come
// through it; and what goes round the back of a head is not drawn across its face.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_dance.js
import { createSkirt } from '/lib/draw/cloth.js';
import { createDance, mirror } from '/lib/draw/dance.js';
import { createFigure } from '/lib/draw/figure.js';
import { bones, head, layersOf, limbParts } from '/lib/draw/person.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const throws = (f, about) => { try { f(); } catch (e) { return about.test(e.message); } return false; };
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), beat = (b) => 1 + b * 0.5, body = { leg: 180, trunk: 135, arm: 144 }, T = 2 * Math.PI;

const side = { beats: 4, to: { at: [40, 0] },
    feet: [[0, 'L', [70, 0]], [1, 'R', [30, 0], { weight: 0 }], [2, 'R', [-20, 20]], [3, 'L', [64, 0], { weight: 0.5 }]],
    body: [[0, { hip: 14, level: 0.1 }, 'hit'], [2, { hip: -14, twist: 0.3 }, 'hit']], arms: { L: [[0, 'hang'], [2, 'up', 'hit']], R: [[0, 'hang'], [2, { on: 'chest', at: [10, 0, 50] }, 'hit']] } };
const jump = { beats: 4, feet: [[1, 'L', [30, 0], { over: 0.9, weight: 0.5 }], [1, 'R', [-30, 0], { over: 0.9, weight: 0.5 }], [3, 'R', [-20, 60], { up: 50 }]] };
const turn = { beats: 4, to: { turn: T }, feet: [[0, 'L', [16, 8], { yaw: 1.6 }], [1, 'R', [0, 8], { yaw: 3.2 }], [2, 'L', [0, -8], { yaw: 4.8 }], [3, 'R', [-16, 0], { yaw: T }], [3.5, 'L', [16, 0], { yaw: T }]] };
const still = { beats: 4 }, d = createDance({ beat, body, phrases: [side, mirror(side), jump, turn, still] });

{   // Feet.
    let slid = 0, under = 0, long = 0, bone = 0, away = 0;
    for (const s of d.lands) if (!d.lands.some((q) => q !== s && q.foot === s.foot && q.at > s.at && q.at - s.at < 0.3)) { const a = d.at(s.at + 0.1).points['ball' + s.foot], b = d.at(s.at + 0.2).points['ball' + s.foot]; slid = Math.max(slid, far(a, b)); away = Math.max(away, Math.abs(a[1])); }
    for (let t = 0; t < d.until; t += 1 / 50) { const p = d.at(t).points; for (const f of ['L', 'R']) { under = Math.max(under, p['heel' + f][1], p['ball' + f][1]); long = Math.max(long, far(p['hip' + f], p['ankle' + f]) / 180); bone = Math.max(bone, Math.abs(far(p['shoulder' + f], p['elbow' + f]) - 72), Math.abs(far(p['elbow' + f], p['hand' + f]) - 72)); } }
    check(slid < 0.5 && away < 1, 'a foot that is down stays where it is', [slid, away]); check(under < 1.5, 'and nothing goes into the floor', under); check(long < 1.02, 'legs keep their length', long); check(bone < 2.5, 'and arms', bone);
    check(d.lands.filter((s) => s.how !== 'touch').every((s) => Math.abs(s.at - beat(s.beat)) < 1e-9) && !d.at(beat(4) - 0.05).stands.R && d.at(beat(4) + 0.02).stands.R, 'each is down on its beat and not before', d.lands[4]);
    check(d.lands.some((s) => s.how === 'touch'), 'a touch is known for one', 0);
}
{   // Weight.
    const x = (t) => d.at(t).points.pelvis[0], off = beat(-0.5);
    check(x(beat(0)) - x(off) > 1.5, 'before the first step is down the body is on its way there', x(beat(0)) - x(off)); check(d.at(beat(1)).weight > 0.98 && d.at(beat(2) + 0.12).weight < 0.02 && Math.abs(d.at(beat(3) + 0.12).weight - 0.5) < 0.02, 'a touch takes no weight, a step all of it, a half step half', [d.at(beat(1)).weight, d.at(beat(2) + 0.12).weight]);
    const y = (t) => -d.at(t).points.pelvis[1]; check(y(beat(0) + 0.08) < y(beat(0) - 0.12), 'it comes down as a foot is caught', [y(beat(0) + 0.08), y(beat(0) - 0.12)]);
    const f = d.flights[0], h = 1 / 60, m = (f.from + f.to) / 2, fall = (y(m - h) - 2 * y(m) + y(m + h)) / h / h, g = -5.4 * (180 + 135 + 44);
    // (And one from the kicking foot's hold into the turn, where the other leaves before it is down.)
    check(d.flights.length === 2 && Math.abs(fall / g - 1) < 0.06, 'a jump falls as things fall', [d.flights.length, fall, g]); check(y(f.from - 0.16) < y(f.from) - 5 && y(f.to + 0.12) < y(f.to) - 3, 'after a crouch, and into one', [y(f.from - 0.16), y(f.from), y(f.to), y(f.to + 0.12)]);
    check(-d.at(beat(11) + 0.1).points.ballR[1] > 40 && d.at(beat(11) + 0.1).weight > 0.98, 'a kick hangs in the air and weighs nothing', d.at(beat(11) + 0.1).points.ballR);
}
{   // One thing after another, and an answer.
    const reach = (v) => { const a = v(beat(1.2)), b = v(beat(3)); for (let t = beat(1.2); t < beat(3); t += 1 / 240) if ((v(t) - a) / (b - a) > 0.5) return t; }, hip = reach((t) => { const p = d.at(t); return p.points.pelvis[0] - p.points.chest[0]; }), hand = reach((t) => d.at(t).points.handL[1]);
    check(hip < hand, 'the hips are there before the hands', [hip, hand]);
    const up = d.at(beat(2) + 0.05).points; check(up.handL[1] < up.shoulderL[1] - 90, 'an arm that is to be up on a beat is up', [up.handL, up.shoulderL]);
    let odd = 0; for (let b = 2; b < 3.4; b += 0.1) { const p = d.at(beat(b)).points, q = d.at(beat(b + 4)).points; odd = Math.max(odd, Math.abs(p.handL[1] - q.handR[1]), Math.abs(p.ankleL[1] - q.ankleR[1]), Math.abs((p.handL[0] - p.pelvis[0]) + (q.handR[0] - q.pelvis[0]))); } check(odd < 5, 'an answer is the same to the other side', odd);
    const s = d.spots; check(Math.abs(s[1].x - 40) < 1e-9 && Math.abs(s[2].x) < 1e-9 && Math.abs(s[4].yaw - T) < 1e-9, 'a phrase begins where the last one left her', s);
    let neck = 0, back = 0; for (let t = beat(11.5); t < beat(16); t += 1 / 60) { const g = d.at(t); neck = Math.max(neck, Math.abs(g.pose.head.yaw - g.yaw)); if (Math.cos(g.yaw) < 0 && Math.cos(g.pose.head.yaw) > 0.3) back++; } check(neck < 2 && back > 5, 'in a turn the face stays with whoever looks on', [neck, back]);
    check(throws(() => createDance({ beat, phrases: [{ beats: 1, arms: { L: [[0, 'nowhere']] } }] }), /no pose 'nowhere'.*hang/) && throws(() => createDance({ beat, phrases: [{ beats: 1, body: [[0, { hips: 1 }]] }] }), /no 'hips'.*hip/), 'what it does not know it says, and what it does', 0);
}
{   // A skirt: round for a second, then still.
    const yaw = (t) => (t < 1 ? 0 : t < 2.2 ? (t - 1) * 9 : 10.8), leg = [[[20, 0, 0], [20, 80, 60], 20], [[20, 80, 60], [20, 170, 60], 14]], skirt = createSkirt({ until: 5, rings: [[0, 40], [60, 62], [110, 80]], waist: (t) => ({ at: [0, 0, 0], yaw: yaw(t) }), legs: () => leg });
    const wide = (t) => { const at = skirt.cloth(t); let s = 0; for (let l = 0; l < 360; l += 20) { const p = at(l, 1); s += Math.hypot(p[0], p[2]) / 18; } return s; }, goes = (t) => { const p = skirt.cloth(t)(0, 1), w = skirt.cloth(t)(0, 0); let a = Math.atan2(p[0], p[2]) - Math.atan2(w[0], w[2]); return Math.atan2(Math.sin(a), Math.cos(a)); };
    check(wide(2.1) > wide(0.9) * 1.25, 'a skirt flies out in a turn', [wide(0.9), wide(2.1)]); check(goes(1.15) < -0.08 && goes(2.4) > 0.08, 'late to begin, and late to stop', [goes(1.15), goes(2.4)]); check(Math.abs(wide(4.9) - wide(0.9)) < 6, 'and then it hangs again', [wide(4.9), wide(0.9)]);
    let long = 0, through = 0; for (const t of [0.5, 1.4, 2, 2.3, 3]) { const at = skirt.cloth(t); for (let l = 0; l < 360; l += 11.25) { let s = 0; for (let v = 0; v < 1; v += 0.1) s += far(at(l, v), at(l, v + 0.1)); long = Math.max(long, s / 118); for (let v = 1 / 6; v <= 1; v += 1 / 6) { const p = at(l, v), [a, b, r] = leg[0], ab = b.map((q, e) => q - a[e]), u = Math.min(1, Math.max(0, p.reduce((q, w, e) => q + (w - a[e]) * ab[e], 0) / ab.reduce((q, w) => q + w * w, 0))); through = Math.max(through, r - far(p, a.map((q, e) => q + ab[e] * u))); } } }
    // Thrown round as fast as anybody turns (once in a third of a second), it is a bell and not a plate, and does not crumple.
    const quick = createSkirt({ until: 2, rings: [[0, 40], [60, 62], [110, 80]], waist: (t) => ({ at: [0, 0, 0], yaw: t < 0.5 ? 0 : Math.min(1, (t - 0.5) / 0.7) * 13 }) }); let high = 1e9, short = 1e9; for (let t = 0.5; t < 2; t += 0.05) { const at = quick.cloth(t); for (let l = 0; l < 360; l += 15) { high = Math.min(high, at(l, 1)[1]); short = Math.min(short, far(at(l, 0), at(l, 1)) / 117); } }
    check(high > 50, 'however fast the turn, the hem stays well below the waist', high); check(short > 0.8,'and it does not fold up on itself', short);
    check(long < 1.08, 'it does not stretch', long); check(through < 2.5, 'and no leg comes through', through);
    const s = skirt.sheets(2, { bands: [{ v: [0.8, 0.9], fill: '#fff' }], panels: [{ lon: [-40, 40], v: [0, 0.8], fill: '#eee' }] }); check(s.skirt.outline.length > 40 && s.inside.outline.length > 40 && s.skirt.marks.some((m) => m.line) && s.skirt.marks.some((m) => m.edge), 'it is a drawing: an outline, folds, bands', Object.keys(s));
}
{   // Somebody drawn: hair down the back of a head stays off the face, a belt goes all round.
    const figure = createFigure({ joints: { hips: { at: [0, 0, 0] }, chest: { at: [0, 0, 0] }, head: { at: [0, 0, 0] } }, parts: [...limbParts({ legs: '#eeeeee', shoes: '#335555', arms: '#ddaa88', hands: '#ddaa88' }), { name: 'top', on: 'chest', layer: 4, fill: '#cc3333', rings: [[-70, 20], [-40, 50], [40, 46]], marks: [{ belt: [20, 34], fill: '#00ff00', edgeLine: false }] },
        head({ skin: '#ddaa88', cheek: '#ddaa88', more: () => [{ edge: [[80, -24], [180, -26], [280, -24], [258, 8], [180, 25], [102, 8]], fill: '#0000ff', edgeLine: false }] })] });
    const c = document.createElement('canvas'); c.width = 500; c.height = 560; const ctx = c.getContext('2d', { willReadFrequently: true });
    const count = (yaw) => { ctx.clearRect(0, 0, 500, 560); const g = d.at(beat(17)), t = (j) => ({ ...j, yaw }); figure.draw(ctx, { hips: t(g.pose.hips), chest: t(g.pose.chest), head: t(g.pose.head), face: { open: 1, smile: 0.4 }, limbs: bones(g, { leg: [20, 16, 11], shoe: 10, arm: [15, 13, 10], hand: 10 }), layers: layersOf(g) }, { x: 250 - g.points.pelvis[0], y: 520, scale: 1 }); const p = ctx.getImageData(0, 0, 500, 560).data; let blue = 0, green = 0; for (let i = 0; i < p.length; i += 4) { if (p[i + 2] > 200 && p[i] < 60 && p[i + 1] < 60) blue++; if (p[i + 1] > 200 && p[i] < 60 && p[i + 2] < 60) green++; } return { blue, green }; };
    const front = count(0), back = count(Math.PI), across = count(0.8); check(back.blue > 1200 && front.blue < back.blue * 0.25, 'hair down the back of a head is not drawn over its face', [front.blue, back.blue]); check(across.blue < back.blue * 0.5, 'nor at three quarters', across.blue); check(Math.min(front.green, back.green, across.green) > 0.8 * Math.max(front.green, back.green, across.green) && front.green > 600, 'a belt goes all the way round', [front.green, across.green, back.green]);
}
{   // A sleeve of one piece with what is on the body has no line at its shoulder, and the line of its arm all the same.
    const made = (joined) => createFigure({ joints: { hips: { at: [0, 0, 0] }, chest: { at: [0, 0, 0] } }, parts: limbParts({ legs: '#eeeeee', shoes: '#335555', arms: '#ddaa88', sleeves: '#cc3333', hands: '#ddaa88', joined }) }).shapes({ limbs: { sleeveL: [[0, 0, 0, 15], [60, 0, 0, 14], [110, 0, 0, 12]] } }, { x: 0, y: 0, scale: 2 }).find((s) => s.name === 'sleeveL').open;
    check(made(false).length === 0, 'its own line all round, as it is', made(false)); const [o] = made(true); check(o && o[2] === 15 * 1.3 * 2 && Math.hypot(o[0], o[1]) < 1, 'joined: none at the shoulder', made(true));
}
console.log(failed ? `FAILED ${failed}` : 'all passed'); if (failed) throw new Error(`${failed} failed`);
