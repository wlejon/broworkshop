// What whole people, clothes, rooms and groups promise (lib/paint: posture, person, furniture, space, group): a
// posture is read from words, a body keeps its lengths and stands on the ground, everything is seen by one eye,
// and a group says what is wrong with it. It leaves two people at a table in tests/out/shots/paint-figures.png.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_figures.js
import { createPainting } from '/lib/paint/painting.js';
import { solid } from '/lib/paint/solid.js';
import { sizeOf } from '/lib/paint/form.js';
import { camera } from '/lib/paint/plan.js';
import { looker } from '/lib/paint/look.js';
import { postureOf } from '/lib/paint/posture.js';
import { ARMS } from '/lib/paint/arms.js';
import { WEAR, person } from '/lib/paint/person.js';
import { HELD, bench, chair, counter, holding, table } from '/lib/paint/furniture.js';
import { placeIn, room, stairs, wall } from '/lib/paint/space.js';
import { gather, paintGroup } from '/lib/paint/group.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };
const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const span = (s, e = 1) => { const v = s.outlines()[0].map((q) => q[e]); return [Math.min(...v), Math.max(...v)]; };

// ── words ──
{
    const lean = postureOf('leaning on the counter, tired'), sit = postureOf('sitting at the table, reading, legs crossed');
    check(lean.pose.right === 'forearm' && lean.pose.surface > 1 && lean.pose.curve > 0.3 && lean.read.length === 2 && !lean.unread.length, 'leaning on a counter, tired, is read whole', lean);
    check(sit.pose.seat > 0.3 && sit.pose.holds.right === 'book' && sit.pose.cross, 'so is sitting with a book', sit.pose);
    check(postureOf('standing, holding a cup of tea').pose.holds.right === 'cup', 'and what is held');
    check(postureOf('sitting and juggling').unread.join() === 'juggling', 'a word it does not know is told', postureOf('sitting and juggling').unread);
    check(refused(() => postureOf('juggling')).includes('leaning on'), 'and words it knows are given when it knows none');
}

// ── a body ──
{
    const seen = (o) => { const w = person(o), s = solid(w.parts, { at: [200, 400], scale: 200, cells: 130 }); return { w, s, y: span(s) }; };
    const grown = seen({ age: 35 }), child = seen({ age: 7 }), sat = seen({ say: 'sitting' }), stoops = seen({ say: 'leaning on the counter, tired' });
    check(Math.abs(grown.y[1] - 400) < 10 && Math.abs(400 - grown.y[0] - 340) < 28, 'someone grown stands on the ground, 1.7 m high', grown.y);
    check(Math.abs(child.y[1] - 400) < 10 && child.w.metres / child.w.hm < grown.w.metres / grown.w.hm - 0.8 && child.w.metres < 1.35, 'a child is smaller, and fewer heads high', [child.y, child.w.metres]);
    check(sat.y[0] > grown.y[0] + 50 && stoops.y[0] > grown.y[0] + 15, 'who sits is lower, and who leans', [grown.y[0], sat.y[0], stoops.y[0]]);
    const tall = [35, 7].map((age) => { const w = person({ age }); return w.metres / w.hm; });
    check(tall[0] >= 7 && tall[0] <= 7.5 && tall[1] >= 5 && tall[1] <= 6, 'seven heads to someone grown, five or six to a child', tall);
    const wrong = [];
    for (const k of Object.keys(ARMS)) { const { joints: j } = person({ say: 'sitting at the table', pose: { right: k, left: k } }); for (const s of ['right', 'left']) { const o = j[s]; if (Math.abs(apart(o.shoulder, o.elbow) - 1.34 * j.K) > 0.04 || Math.abs(apart(o.elbow, o.wrist) - 1.06 * j.K) > 0.04) wrong.push([k, s, apart(o.shoulder, o.elbow), apart(o.elbow, o.wrist)]); } }
    check(!wrong.length, 'an arm keeps its length whatever it does', wrong);
    const bare = [];
    for (const k of Object.keys(WEAR)) { const w = person({ wear: k === 'shirt' ? ['shirt'] : ['shirt', k], called: 'ana' }), s = solid(w.parts, { at: [200, 400], scale: 200, cells: 110 }), n = `${k.split(' ').pop()} ana`; if (!s.names.includes(n) || !s.outlines(n).length) bare.push(k); }
    check(!bare.length, 'every garment is seen on whoever wears it', bare);
    for (const k of Object.keys(HELD)) if (holding(k, { side: -1 }).parts.length <= holding(k).fingers.length) check(false, `${k} is not in the hand`);
    check(refused(() => person({ wear: ['toga'] })).includes('apron') && refused(() => holding('sword')).includes('spoon') && refused(() => person({ pose: { right: 'juggle' } })).includes('pocket'), 'what it does not know is refused with what it does');
}

// ── a room ──
const cam = camera({ horizon: 200, center: 240, height: 1.5, focal: 420 }), page = [480, 480];
{
    const who = placeIn(cam, person({}), { at: [0.5, 4], face: 0.7 }), foot = who.to([0, 0, 0]), top = who.to([0, -1.5 / who.hm, 0]);
    check(apart(foot.slice(0, 2), cam.at([0.5, 0, 4])) < 1e-6 && Math.abs(top[1] - 200) < 1e-6, 'someone stands where they are put, and what is as high as the eye is on the horizon', [foot, top]);
    const far = solid(placeIn(cam, chair(), { at: [0, 6] }).parts, { cells: 90 }), close = solid(placeIn(cam, chair(), { at: [0, 3] }).parts, { cells: 90 }), h = (s) => span(s)[1] - span(s)[0];
    check(h(close) / h(far) > 1.8 && h(close) / h(far) < 2.5, 'twice as far is half as large', [h(close), h(far)]);
    const hall = room(cam, { left: -2, right: 2, back: 5, high: 2.6, page }), [, , c, d] = hall.outlines.back, sun = hall.wall('left').opening(3.8, 0.9, 0.9, 1.2).sun([-0.6, -0.6, 0.2]);
    check(Math.abs(c[0] - (240 + 2 / 5 * 420)) < 1e-6 && Math.abs(d[1] - (200 + 1.5 / 5 * 420)) < 1e-6, 'a room\'s back wall is where the eye would see it', hall.outlines.back);
    check(sun && sun.every((q) => q[1] > 200) && hall.wall('left').opening(3.8, 0.9, 0.9, 1.2).sun([0.6, -0.6, 0.2]) === null, 'sun comes in by the window that faces it, and falls on the floor', sun);
    const glass = hall.wall('back').opening(-0.5, 1, 1, 1);
    check(glass.bars.length === 3 && Math.abs(sizeOf(glass.glass)) < Math.abs(sizeOf(glass.outline)) && glass.reveal.length > 0, 'a window stands back in its wall', [glass.bars.length, glass.reveal.length]);
    const up = stairs(cam, { at: [1, 3], steps: 8, way: 'away', page });
    check(Math.abs(up.top[1] - 8 * 0.17) < 1e-9 && up.faces.filter((f) => f.kind === 'riser').length === 8 && !up.faces.some((f) => f.kind === 'tread' && f.step === 0 && f.outline.length < 3), 'stairs go up a step at a time', [up.top, up.faces.length]);
    check(wall(cam, { side: 'right', at: 2, page }).windows({ from: 4, to: 12, floors: 2 }).length > 3 && refused(() => hall.wall('north')).includes('back'), 'a house front has its windows');
}

// ── together ──
{
    const row = gather(cam, [-1.3, 0, 1.3].map((x, i) => ({ called: 'abc'[i], at: [x, 5], age: 40 })), { page, cells: 120 }), kinds = row.notes.map((n) => n.kind);
    check(['level', 'spacing', 'row'].every((k) => kinds.includes(k)), 'three in a row are told of', kinds);
    const behind = gather(cam, [{ called: 'near', at: [0, 3.4], age: 40 }, { called: 'far', at: [0, 4.4], age: 40 }], { page, cells: 120 });
    check(behind.notes.some((n) => n.kind === 'hidden' && n.said.startsWith('far')) && behind.solids[0].names[0] === 'far', 'so is a face that is hidden, and the far one is painted first', behind.said);
    const pair = gather(cam, [{ called: 'ana', age: 34, at: [-0.3, 4], looks: 'mia', face: 0 }, { called: 'mia', age: 6, at: [0.32, 4], looks: 'ana', face: 0 }], { hands: [['ana', 'left', 'mia', 'right']], page, cells: 120 });
    const [a, m] = [pair.who('ana').placed, pair.who('mia').placed], gap = apart(a.hands[1].to([0, 0.5, 0]), m.hands[0].to([0, 0.5, 0])) / a.metre;
    check(gap < 0.2, 'hands that are held meet', gap);
    check(pair.who('ana').wanted > 0 && pair.who('mia').wanted < 0, 'and each looks at the other', [pair.who('ana').wanted, pair.who('mia').wanted]);
    check(refused(() => gather(cam, [{ called: 'ana', at: [0, 3], looks: 'zed' }], { page })).includes('ana'), 'someone who is not there cannot be looked at');
}

if (bro.kernel?.gpu) {
    const p = await createPainting({ width: 480, height: 480, surface: 'board', palette: ['ochre', 'vermilion', 'burntSienna', 'umber', 'ultramarine', 'viridian', 'black', 'white'], keeps: 0 });
    const g = gather(cam, [
        { called: 'ana', age: 34, at: [-0.62, 3.1], face: 0.9, looks: 'ben', set: 'here', say: 'sitting, happy', wear: ['jumper', 'skirt'], head: { hair: 'bun' } }, { called: 'seat', thing: chair(), at: [-0.62, 3.1], face: 0.9, set: 'here' },
        { called: 'round', thing: table({ round: true, wide: 0.7 }), at: [0, 2.9], set: 'here' }, { called: 'ben', age: 61, at: [0.62, 3.5], face: -0.5, looks: 'ana', set: 'here', say: 'standing, holding a cup' },
    ], { page, cells: 240 });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
    paintGroup(p, g, { looks: { ana: { skin: '#c48e6c', hair: '#4a2f24', jumper: '#8d3c40', skirt: '#39465a', shoe: '#2a2320' }, seat: { chair: '#8a6240' }, round: { table: '#a87c50' }, ben: { skin: '#b98562', hair: '#8f8a82', shirt: '#5c7f96', trousers: '#4b4438', shoe: '#2a2320', cup: '#e6dfcc' } } });
    const im = p.image(), at = ([x, y]) => { const k = (Math.round(y) * im.width + Math.round(x)) * 4; return im.data[k] + im.data[k + 1] + im.data[k + 2]; }, chest = g.who('ana').placed, j = g.who('ana').plain;
    check(p.ops.length > 150 && at(chest.to(j.joints.waist)) < 560, 'they are painted where they are', [p.ops.length, at(chest.to(j.joints.waist))]);
    if (typeof writeFile === 'function') looker(p).write(im, 'tests/out/shots/paint-figures.png');
    check(refused(() => paintGroup(p, g, { looks: { ana: { skin: '#c48e6c' } }, much: 0 })).includes('seat'), 'and nothing is painted without being given colours');
    p.destroy();
}
check(solid(counter().parts, { scale: 100 }).names.length === 2 && bench().seat < 0.5, 'a counter has a top of its own');

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
