// What painting people and animals promises (lib/paint): forms in the round seen right from any side, heads that
// go with their age, hands that are held as they are told to be, and a commission tried before it is painted.
// It leaves a head, a hand and a dog to look at in tests/out/shots/paint-people.png.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_people.js
import { createPainting } from '/lib/paint/painting.js';
import { aimed, ball, carried, limb, paintParts, pose, reach, solid } from '/lib/paint/solid.js';
import { HAIR, head, headAt, paintFace, paintHair } from '/lib/paint/head.js';
import { HANDS, arm, bendFolds, hand, handAt, paintHand } from '/lib/paint/people.js';
import { beast, paintFur, paintMuzzle } from '/lib/paint/animals.js';
import { ASKED, commission, repaint, tryPlan } from '/lib/paint/commission.js';
import { branches, broken, disc, sizeOf } from '/lib/paint/form.js';
import { glints, grouped } from '/lib/paint/passage.js';
import { tonesOf, valueOf } from '/lib/paint/palette.js';
import { box, createPlan } from '/lib/paint/plan.js';
import { looker } from '/lib/paint/look.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };
const near = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) <= by);
const wideOf = (o) => Math.max(...o.map((q) => q[0])) - Math.min(...o.map((q) => q[0]));
/** How light a picture is about a place, given as solid.place() gives one: [x, y] and maybe how near. */
const light = (im, x, y) => { const r = 3; let s = 0, n = 0; for (let v = Math.round(y) - r; v <= y + r; v++) for (let u = Math.round(x) - r; u <= x + r; u++) { const k = (v * im.width + u) * 4; s += im.data[k] + im.data[k + 1] + im.data[k + 2]; n += 3; } return s / n; };

// ── forms in the round ──
{
    const s = solid([ball([0, 0, 0], 0.5)], { at: [200, 200], scale: 100 }), o = s.outlines()[0], face = s.facing();
    check(Math.abs(wideOf(o) - 100) < 6 && s.outlines().length === 1, 'a ball is seen as round and as large as it is', [wideOf(o), s.outlines().length]);
    check(near(face(200, 200), [0, 0, 1], 0.06) && near(face(240, 200), [0.8, 0, 0.6], 0.08) && face(270, 200) === null, 'and faces every way there is', [face(200, 200), face(240, 200)]);
    check(Math.abs(s.depth(200, 200) - 50) < 2 && s.on(200, 200) === 'form' && s.on(300, 300) === null, 'its front is where it should be', s.depth(200, 200));

    const two = [ball([0, 0, 0], 0.5, { name: 'far' }), ball([0.3, 0, 0.6], 0.3, { name: 'near' })], t = solid(two, { at: [200, 200], scale: 100 });
    check(t.on(230, 200) === 'near' && t.on(165, 200) === 'far' && t.sees([0.3, 0, 0.9]) && !t.sees([0.3, 0, 0.3]), 'what is nearer hides what is behind it', [t.on(230, 200), t.on(165, 200)]);
    const cut = solid([ball([0, 0, 0], 0.5), ball([0, 0, 0.5], 0.25, { cut: true })], { at: [200, 200], scale: 100 });
    check(cut.depth(200, 200) < 32, 'what is cut away is gone', cut.depth(200, 200));
    const under = solid([ball([0, -1, 0], 0.3, { name: 'above' }), ball([0, 0.5, 0], 0.6, { name: 'below' })], { at: [200, 200], scale: 100 }).shadow([0, -1, 0.01]);
    check(under(200, 195) > 0.5 && under(250, 225) < 0.25, 'and keeps the light from what is under it', [under(200, 195), under(250, 225)]);

    check(near(pose({ turn: [Math.PI / 2, 0, 0] })([0, 0, 1]), [1, 0, 0], 1e-6), 'a yaw turns what faces us to the right');
    check(near(pose({ way: aimed([1, 0, 0], [0, 0, 1]) })([0, 1, 0]), [1, 0, 0], 1e-6), 'and a thing is aimed the way it is told');
    const joint = reach([0, 0, 0], [1, 0, 0], [0.8, 0.7], [0, 1, 0]);
    check(Math.abs(Math.hypot(...joint) - 0.8) < 1e-3 && Math.abs(Math.hypot(joint[0] - 1, joint[1], joint[2]) - 0.7) < 1e-3 && joint[1] > 0, 'an elbow keeps both lengths, and bends the way it is asked', joint);
    const way = s.combed({ from: [0, -0.5, 0] });
    check(Math.abs(Math.cos(way(200, 230))) < 0.2 && Math.sin(way(200, 230)) > 0.9, 'hair from the crown lies down', way(200, 230));
}

// ── heads and hands ──
{
    const grown = head({ age: 35, hair: 'none' }), child = head({ age: 7, hair: 'none' });
    check(child.marks.ey > grown.marks.ey + 0.04 && child.marks.nb > grown.marks.nb, 'a child\'s eyes are lower in its head', [child.marks.ey, grown.marks.ey]);
    const h = headAt(grown, [0, 0, 0], [0.7, 0, 0]), s = solid(h.parts, { at: [200, 200], scale: 200 });
    check(s.sees(h.to([-0.36, 0.085, -0.04]), 0.03) && !s.sees(h.to([0.36, 0.085, -0.04]), 0.03), 'turned to the right it hides the ear on that side, and shows the other');
    const [nose] = s.place(h.to(h.on(0, 0.17))); check(nose > 250, 'and its nose goes to the right', nose);
    for (const hair of HAIR) if (hair !== 'none') { const m = head({ hair }), q = solid(m.parts, { at: [100, 100], scale: 120, cells: 90 }); check(q.outlines('hair').length > 0 && q.on(...q.place(m.on(0, 0.12))) === 'skin' && q.sees(m.on(m.marks.ex, m.marks.ey), 0.04), `${hair}: there is hair, and it leaves the face`, q.on(...q.place(m.on(0, 0.12)))); }
    check(refused(() => head({ hair: 'quiff' })).includes('bun') && refused(() => hand({ pose: 'wave' })).includes('fist') && refused(() => beast({ kind: 'yak' })).includes('dog'), 'words it does not know are refused with those it does');
    const long = Object.fromEntries(Object.keys(HANDS).map((k) => { const o = solid(hand({ pose: k }).parts, { at: [0, 0], scale: 100, cells: 80 }).outlines()[0]; return [k, Math.max(...o.map((q) => q[1]))]; }));
    check(long.open > 88 && long.open < 106 && long.fist < long.open * 0.75 && Object.values(long).every((v) => v > 35), 'an open hand is one long, and a fist much less', long);
}

// ── trees, ruts and texture ──
{
    const tree = branches([0, 0], { tall: 300, seed: 3 }), top = Math.min(...tree.flat().map((q) => q[1])), turns = tree.map((l) => Math.atan2(l[4][1] - l[0][1], l[4][0] - l[0][0])), longs = tree.map((l) => Math.hypot(l[4][0] - l[0][0], l[4][1] - l[0][1]));
    check(tree.length > 40 && tree.length < 400 && top < -170 && top > -440, 'a tree is about as tall as it was asked to be', [tree.length, top]);
    check(tree[0][0][2] >= tree[tree.length - 1][0][2] * 4 && new Set(turns.map((a) => Math.round(a * 20))).size > 25 && Math.max(...longs) > Math.min(...longs) * 6, 'and no two of its limbs are alike', [turns.length, Math.max(...longs), Math.min(...longs)]);
    const rut = broken([[0, 0, 4], [600, 0, 4]], { seed: 2 }), far = rut.map((l) => l[l.length - 1][0] - l[0][0]), gone = far.reduce((a, b) => a + b, 0);
    check(rut.length > 5 && gone < 560 && gone > 200 && Math.max(...far) > Math.min(...far) * 2 && rut.flat().every((q) => q[2] <= 4.01 && Math.abs(q[1]) < 6), 'a rut comes and goes', [rut.length, gone, far]);
    const some = grouped({ size: 120, much: 0.4, seed: 4 }); let n = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) n += some(x * 40, y * 40) > 0.5 ? 1 : 0;
    check(n / 3600 > 0.2 && n / 3600 < 0.6, 'texture is in some places and not in others', n / 3600);
}

// ── a commission ──
{
    const why = refused(() => commission('A cat on a wall.', { light: 'the moon', focus: 'cat' }));
    check(why.includes('moment') && why.includes('leave') && !why.includes('light ('), 'a sentence is not begun on until the rest is said', why);
    const whole = commission('A cat on a wall.', { ...Object.fromEntries(Object.keys(ASKED).map((k) => [k, 'said'])), focus: 'cat' });
    check(whole.focus.join() === 'cat' && whole.sentence === 'A cat on a wall.', 'and then it is kept');
    const at = createPlan({ width: 400, height: 300 });
    at.shape('wall', box(0, 0, 400, 200), { value: 0.3 }); at.shape('floor', box(0, 200, 400, 100), { value: 0.38 });
    at.shape('lamp', disc(280, 90, 26), { value: 0.95 }); at.shape('sheet', box(60, 60, 60, 80), { value: 0.8 }); at.shape('chair', box(180, 120, 50, 60), { value: 0.42 });
    const right = tryPlan(at, { focus: 'lamp' }), wrong = tryPlan(at, { focus: 'chair' });
    check(right.reads && right.pulls[0].name === 'lamp' && right.steps >= 4, 'a plan says where the eye will go', right);
    check(!wrong.reads && wrong.said.includes('lamp'), 'and that it is not where it was meant to', wrong.said);
    if (bro.kernel?.gpu) {
        const q = await createPainting({ width: 400, height: 300, keeps: 0 }), todo = repaint(looker(q, { plan: at }), { focus: 'lamp' });
        check(todo[0]?.kind === 'values' && todo.some((t) => t.kind === 'value') && todo.length <= 8 && todo.every((t) => t.said), 'what is to be painted again is listed, the gravest first', todo);
        q.destroy();
    }
}

// ── painted ──
if (bro.kernel?.gpu) {
    const p = await createPainting({ width: 1000, height: 460, surface: 'board', palette: ['ochre', 'vermilion', 'burntSienna', 'umber', 'ultramarine', 'black', 'white'], keeps: 0 }), L = [-0.6, -0.5, 0.6];
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
    const skin = tonesOf('#c48e6c', { dark: '#3d201c' }), hair = tonesOf('#4a2f24', { dark: '#120d0c', high: 0.5 }), h = headAt(head({ age: 40 }), [0, 0, 0], [0.45, 0, 0]), s = solid(h.parts, { at: [190, 210], scale: 330 }), way = s.combed({ from: h.to(h.marks.parting) });
    paintParts(p, s, { skin, hair: { tones: hair, along: way } }, { light: L });
    let im = p.image();
    const cheek = s.place(h.to(h.on(-0.16, 0.14))), dim = s.place(h.to(h.on(0.17, 0.2)));
    check(light(im, ...cheek) > light(im, ...dim) + 12, 'the cheek toward the light is the lighter', [light(im, ...cheek), light(im, ...dim)]);
    paintFace(p, s, h, { skin, light: L }); paintHair(p, s, 'hair', hair, { way, light: L, n: 50 });
    im = p.image();
    const eye = s.place(h.to(h.on(-h.marks.ex, h.marks.ey - 0.006)));
    check(light(im, ...eye) < light(im, ...cheek) - 45, 'its eyes are dark in it', [light(im, ...eye), light(im, ...cheek)]);
    check(light(im, 20, 440) > 200, 'and nothing is painted where it is not', light(im, 20, 440));

    const wrist = [0.7, 0.4, 0.4], bent = reach([-0.6, -0.5, 0], wrist, [0.9, 0.8], [0, 1, 0]), mine = handAt(hand({ pose: 'rest' }), wrist, { along: [0.6, 0.7, 0.2], back: [0.2, -0.3, 1] }), a = solid([...arm([-0.6, -0.5, 0], bent, wrist, { thick: [0.3, 0.24, 0.16], hang: 0.05 }), ...mine.parts], { at: [500, 190], scale: 130 }), cloth = tonesOf('#6a8296');
    paintParts(p, a, { sleeve: cloth, skin }, { light: L }); paintHand(p, a, mine, { skin, light: L });
    const from = p.ops.length; bendFolds(p, a, 'sleeve', [[-0.6, -0.5, 0], bent, wrist], { thick: 0.24, tones: cloth, light: L });
    check(p.ops.length > from + 3 && p.ops.slice(from).every((op) => op.line.every(([x, y]) => x > 340 && x < 660)), 'folds begin where the cloth is held', p.ops.length - from);

    const rex = carried(beast({ pose: 'sit', look: [0.3, 0, 0.1] }), { turn: [-0.6, 0, 0] }), d = solid(rex.parts, { at: [830, 420], scale: 300 }), brown = tonesOf('#8a5a38', { dark: '#1c120e' });
    check(d.outlines().length === 1 || Math.abs(sizeOf(d.outlines()[1])) < 60, 'a dog is all of one piece', d.outlines().map((o) => Math.round(sizeOf(o))));
    paintParts(p, d, { fur: brown, nose: ['#0d0b0b', '#1c1816', '#4a413d'] }, { light: L });
    paintFur(p, d, ['fur', 'fur head', 'fur ear'], { tones: brown, light: L, way: d.combed({ from: rex.to(rex.marks.brow) }), size: 4, length: 18 });
    paintMuzzle(p, d, rex, { light: L }); glints(p, d.outlines('fur')[0], '#f0d0a0', { light: L, facing: d.facing('fur'), n: 5, size: 5 });
    im = p.image();
    check(light(im, ...d.place(rex.to(rex.marks.nose))) < 110 && valueOf(brown[4]) > valueOf(brown[0]) + 0.3, 'and has a dark nose', light(im, ...d.place(rex.to(rex.marks.nose))));
    if (typeof writeFile === 'function') looker(p).write(im, 'tests/out/shots/paint-people.png');
    p.destroy();
}
check(limb([[0, 0, 0, 1]]).at.length === 1, 'a limb of one place is a ball');

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
