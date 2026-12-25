// What painting by strokes promises (lib/paint): how each medium lies and moves, that a painting
// is the same painted again, and that looking tells what is so.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_painting.js
import { createPaper } from '/lib/paint/paper.js';
import { createPainting, openPainting } from '/lib/paint/painting.js';
import { gesture, hatch, lengthOf, tracker } from '/lib/paint/hand.js';
import { between, mixer, recipe, labOf, valueOf } from '/lib/paint/palette.js';
import { box, camera, createPlan, turned } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, grade, lose, model, rim, shade, tape } from '/lib/paint/passage.js';
import * as example from '/lib/paint/example.js';
import { looker, mirrored, spacing } from '/lib/paint/look.js';
import { disc, within } from '/lib/paint/form.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
/** The mean colour of a part of a picture. */
const mean = (im, x0, y0, x1, y1) => {
    const s = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) s[c] += im.data[(y * im.width + x) * 4 + c];
    return s.map((v) => v / ((x1 - x0) * (y1 - y0)));
};
const light = (c) => (c[0] + c[1] + c[2]) / 3;
const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const most = (a, b) => { let m = 0; for (let i = 0; i < a.data.length; i++) m = Math.max(m, Math.abs(a.data[i] - b.data[i])); return m; };
/** How much a part varies from px to px. */
const rough = (im, x0, y0, x1, y1) => { const m = light(mean(im, x0, y0, x1, y1)); let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += Math.abs(light([0, 1, 2].map((c) => im.data[(y * im.width + x) * 4 + c])) - m); return s / ((x1 - x0) * (y1 - y0)); };
const row = (y, x0 = 40, x1 = 360, press = 0.8) => [[x0, y, press], [x1, y, press]];

// ── the media ──
{
    const p = await createPaper({ width: 400, height: 400 }), bare = p.image(), white = mean(bare, 100, 10, 300, 30);
    p.load('ultramarine', 'lemon', 'white', 'black', 'graphite', 'vermilion');
    check(p.draw(row(50), { ultramarine: 0.8 }, { medium: 'oil', brush: 'flat', size: 30 }) !== null, 'a stroke says what box it changed');
    p.draw(row(120), { black: 1 }, { medium: 'charcoal', size: 24 });
    p.draw(row(190, 40, 360, 0.7), { black: 1 }, { medium: 'pen', size: 5 });
    p.draw(row(250), { graphite: 1 }, { medium: 'pencil', size: 8 });
    p.draw(row(320), { vermilion: 0.8 }, { medium: 'marker', size: 30 });
    let im = p.image();
    check(light(mean(im, 150, 44, 250, 56)) < light(white) - 60, 'oil covers', mean(im, 150, 44, 250, 56));
    check(apart(mean(im, 100, 150, 300, 165), white) < 2, 'and leaves alone what it does not touch', mean(im, 100, 150, 300, 165));
    check(rough(im, 100, 114, 300, 126) > rough(im, 100, 44, 300, 56) * 1.3, 'charcoal catches on the grain', [rough(im, 100, 114, 300, 126), rough(im, 100, 44, 300, 56)]);
    check(light(mean(im, 150, 189, 250, 191)) < 110, 'a pen is dark', mean(im, 150, 189, 250, 191));
    const lead = light(mean(im, 100, 248, 300, 252)); check(lead < light(white) - 12 && lead > 70, 'a pencil is grey', lead);

    p.draw([[200, 116, 0.9], [200, 160, 0.9]], {}, { medium: 'smudge', size: 26 });
    const smudged = p.image();
    check(light(mean(smudged, 192, 140, 208, 150)) < light(mean(im, 192, 140, 208, 150)) - 5, 'charcoal is dragged by a finger', [mean(smudged, 192, 140, 208, 150), mean(im, 192, 140, 208, 150)]);
    const before = light(mean(smudged, 280, 112, 320, 128));
    for (let i = 0; i < 3; i++) p.draw([[270, 120, 1], [330, 120, 1]], {}, { medium: 'eraser', size: 30 });
    const rubbed = light(mean(p.image(), 280, 112, 320, 128));
    check(rubbed > before + (light(white) - before) * 0.6, 'and lifts with a rubber', [before, rubbed]);
    p.destroy();
}
{
    // Oil: a brush through wet paint comes out with some of it; through dry, it does not.
    const trial = async (dry) => {
        const p = await createPaper({ width: 420, height: 160, surface: 'canvas' });
        p.load('ultramarine', 'lemon', 'white');
        for (const y of [60, 80, 100]) p.draw([[110, y, 1], [200, y, 1]], { ultramarine: 1.2 }, { medium: 'oil', brush: 'flat', size: 34 });
        if (dry) p.dry();
        p.draw([[40, 80, 0.8], [380, 80, 0.8]], { lemon: 0.8, white: 0.3 }, { medium: 'oil', brush: 'flat', size: 30 });
        const im = p.image(); p.destroy();
        return [mean(im, 50, 74, 90, 86), mean(im, 240, 74, 290, 86)];
    };
    const [clean, wet] = await trial(false), [, over] = await trial(true);
    check(clean[0] > clean[2] + 60, 'yellow is yellow', clean);
    check(wet[0] < over[0] - 12, 'a brush that went through wet blue is greener after', { wet, over });

    // Body paint covers what is under it, open or set, and dark over light as well as light over dark.
    for (const medium of ['gouache', 'oil', 'pastel']) for (const dry of [false, true]) {
        const q = await createPaper({ width: 420, height: 160, surface: 'board' });
        q.load('ultramarine', 'burntSienna', 'white');
        const dark = { ultramarine: 0.5, burntSienna: 0.5 }, pale = { white: 1 }, lay = (paint, x0, x1) => { for (const y of [60, 80, 100]) q.draw([[x0, y, 0.8], [x1, y, 0.8]], paint, { medium, brush: 'flat', size: 34 }); };
        lay(dark, 40, 190); lay(pale, 230, 380);
        if (dry) q.dry();
        const one = q.image(), wasDark = light(mean(one, 90, 70, 140, 90)), wasPale = light(mean(one, 280, 70, 330, 90));
        lay(pale, 60, 170); lay(dark, 250, 360);
        const two = q.image(), nowPale = light(mean(two, 90, 70, 140, 90)), nowDark = light(mean(two, 280, 70, 330, 90)), gap = wasPale - wasDark;
        check(gap > 80 && nowPale > wasPale - gap * 0.3 && nowDark < wasDark + gap * 0.3, `${medium} covers ${dry ? 'dry' : 'open'} paint`, { wasDark, nowPale, wasPale, nowDark });
        q.destroy();
    }

    const p = await createPaper({ width: 420, height: 160, surface: 'canvas' });
    p.load('ochre', 'white');
    const flat = rough(p.image(), 100, 60, 300, 100);
    p.draw([[60, 80, 0.8], [360, 80, 0.8]], { ochre: 0.4, white: 1.2 }, { medium: 'impasto', size: 44 });
    check(rough(p.image(), 100, 66, 300, 94) > flat * 1.5, 'thick paint is lit along its ridges', [rough(p.image(), 100, 66, 300, 94), flat]);

    // The same stroke, however it is cut up on the way.
    const a = await createPaper({ width: 420, height: 160 }), b = await createPaper({ width: 420, height: 160 }), pts = Array.from({ length: 41 }, (_, i) => [40 + i * 8, 80 + 20 * Math.sin(i / 6), 0.7, 1, 0, 0]);
    for (const q of [a, b]) q.load('crimson');
    let hand = a.begin({ crimson: 1 }, { medium: 'gouache', seed: 4 }); hand.to(pts); hand.end();
    hand = b.begin({ crimson: 1 }, { medium: 'gouache', seed: 4 }); for (const q of pts) hand.to([q]); hand.end();
    check(most(a.image(), b.image()) <= 1, 'a stroke given point by point is the stroke given whole', most(a.image(), b.image()));

    // To come back to.
    const was = a.image(), kept = a.keep();
    a.area(box(20, 20, 200, 100), { crimson: 0.4 }); a.flow(30); a.mask(box(0, 0, 50, 50));
    a.load('viridian'); a.draw([[50, 40], [300, 120]], { viridian: 1 }, { medium: 'oil' });
    check(most(a.image(), was) > 30, 'the page moved on');
    kept.restore();
    check(most(a.image(), was) === 0 && a.names.join() === 'crimson', 'and comes back as it was', most(a.image(), was));
    a.blank();
    const fresh = await createPaper({ width: 420, height: 160 });
    check(most(a.image(), fresh.image()) === 0, 'a blank sheet is a new one', most(a.image(), fresh.image()));
    // Water, by hairs.
    fresh.load('indigo');
    fresh.draw([[40, 80, 0.8], [380, 80, 0.8]], { indigo: 0.7 }, { medium: 'watercolour', size: 40 }); fresh.dry();
    const washed = fresh.image();
    check(light(mean(washed, 150, 74, 250, 86)) < light(mean(washed, 150, 20, 250, 32)) - 25, 'a wet brush lays a wash', mean(washed, 150, 74, 250, 86));
    for (const q of [p, a, b, fresh]) q.destroy();
    kept.destroy();
}

// ── the hand ──
{
    const line = [[0, 0], [200, 0]], flick = gesture(line, 'flick', { seed: 3 }), slow = gesture(line, 'drag slowly', { seed: 3 }), again = gesture(line, 'drag slowly', { seed: 3 });
    check(flick[flick.length - 1][2] < 0.05 && slow[slow.length - 1][2] > 0.4, 'a flick leaves the page as it goes; a drag stays on it', [flick[flick.length - 1], slow[slow.length - 1]]);
    check(flick[10][3] > slow[10][3] * 3, 'and is quicker');
    check(JSON.stringify(slow) === JSON.stringify(again) && JSON.stringify(slow) !== JSON.stringify(gesture(line, 'drag slowly', { seed: 4 })), 'the same hand twice only from the same seed');
    check(Math.abs(lengthOf(slow) - 200) < 40 && slow.some((q) => Math.abs(q[1]) > 0.1), 'it trembles, and gets there', lengthOf(slow));
    let why = ''; try { gesture(line, 'waggle'); } catch (e) { why = e.message; }
    check(why.includes('flick'), 'a manner it does not know is refused with those it does', why);
    let t = 0; const pen = tracker({ now: () => (t += 16) }), points = [0.2, 0.6, 0.9, 0.9].flatMap((pressure, i) => pen.add({ pressure, tiltX: 30 }, i * 12, 0));
    check(pen.feels && points[3][2] > points[0][2] + 0.3 && points[1][4] === 30, 'a pen\'s pressure and tilt go through', points);
    const mouse = tracker({ now: () => (t += 16) }); for (let i = 0; i < 5; i++) mouse.add({ pressure: 0.5 }, i * 12, 0);
    check(!mouse.feels, 'a mouse is known for one');
    const ring = disc(100, 100, 60);
    check(hatch(ring, { every: 10, loose: 0 }).every(([a, b]) => within(ring, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), 'hatching keeps inside its outline');
}

// ── the palette ──
{
    const mix = mixer(['lemon', 'vermilion', 'ultramarine', 'phthalo', 'white']), green = mix.near('#5f9050'), orange = mix.near('#d98030'), pale = mix.near('#d8dde4');
    check(green.off < 0.06 && 'lemon' in green.paint && ('phthalo' in green.paint || 'ultramarine' in green.paint), 'green comes from yellow and blue', green);
    check(orange.off < 0.08 && orange.recipe.includes('vermilion'), 'orange from yellow and red, and the recipe says so', orange);
    check(Object.keys(pale.paint)[0] === 'white', 'a pale colour is mostly white', pale);
    const row = mix.string('#8a7a50', 5).map((m) => mix.value(m.paint));
    check(row.every((v, i) => !i || v > row[i - 1]), 'a string goes from dark to light', row);
    check(recipe({ white: 1, ochre: 0.5, umber: 0.05 }) === '2 parts white, 1 ochre, a touch of umber', 'a recipe in words', recipe({ white: 1, ochre: 0.5, umber: 0.05 }));

    // What it says is what the page shows.
    const p = await createPaper({ width: 300, height: 120, tooth: 0.2, relief: 0, impasto: 0 });
    p.load('lemon', 'vermilion', 'ultramarine', 'phthalo', 'white');
    for (let k = 0; k < 6; k++) for (const y of [40, 60, 80]) p.draw([[20, y, 1], [280, y, 1]], green.paint, { medium: 'oil', brush: 'flat', size: 40, reach: 1e6, gloss: 0 });
    const got = labOf(mean(p.image(), 120, 54, 180, 66)), said = labOf(green.color);
    check(Math.hypot(...got.map((v, i) => v - said[i])) < 0.07, 'a mixture looks on the page as it was foretold', { got, said });
    p.destroy();
}

// ── a painting ──
const p = await createPainting({ width: 480, height: 360, surface: 'canvas', every: 5, keeps: 2 });
p.use({ medium: 'oil', size: 30, layer: 'under' });
p.brush([[40, 80], [440, 90]], '#8090b0');
p.use({ layer: 'over' });
for (let i = 0; i < 9; i++) p.brush([[60, 140 + i * 18], [420, 150 + i * 18]], ['#a07040', '#607040', '#c0a060'][i % 3], { manner: i % 2 ? 'sweep' : 'drag slowly' });
const full = p.image();
{
    check(p.ops.length === 10 && p.layers().map((l) => l.strokes).join() === '1,9', 'it keeps what was done, by layer', p.layers());
    p.undo(); const less = p.image(); p.redo();
    check(most(less, full) > 20 && most(p.image(), full) === 0, 'a stroke taken back and put again is the same stroke', most(p.image(), full));
    p.undo(9); p.redo(9);
    check(most(p.image(), full) === 0, 'and nine of them', most(p.image(), full));
    p.passage('two', () => { p.brush([[50, 50], [100, 300]], '#202020'); p.brush([[90, 50], [140, 300]], '#202020'); });
    check(p.passages().pop().strokes === 2 && p.undo('passage') === 2 && most(p.image(), full) === 0, 'a passage is taken back whole');
    p.hide('over'); const under = p.image(); p.hide('over', false);
    check(apart(mean(under, 100, 200, 380, 260), mean(full, 100, 200, 380, 260)) > 20 && most(p.image(), full) === 0, 'a layer is hidden and shown', mean(under, 100, 200, 380, 260));
    const q = await openPainting(p.save());
    check(most(q.image(), full) === 0, 'a saved painting is painted again the same', most(q.image(), full));
    const watched = await openPainting(p.save(), { blank: true });
    check(most(watched.image(), full) > 20 && watched.seek(99) === 10 && most(watched.image(), full) === 0, 'and can be watched from a blank page');
    q.destroy(); watched.destroy();
    const near = await p.study([200, 120, 120, 90], { scale: 3 }), big = near.image();
    check(big.width === 360 && apart(mean(big, 60, 60, 300, 210), mean(full, 220, 140, 300, 190)) < 14, 'a study is the same place, larger', [mean(big, 60, 60, 300, 210), mean(full, 220, 140, 300, 190)]);
    near.brush([[220, 160], [300, 170]], '#f0f0f0', { size: 12 });
    p.adopt(near);
    check(p.ops.length === 11 && light(mean(p.image(), 240, 160, 280, 168)) > light(mean(full, 240, 160, 280, 168)) + 20, 'and what is painted in it is taken over', p.ops.length);
    near.destroy(); p.undo();
    const live = p.live('#a02020', { size: 14 });
    for (let i = 0; i < 12; i++) live.add([[60 + i * 30, 40 + (i % 2) * 20, 0.3 + i / 20, 1, 0, 0]]);
    live.end(); const drawn = p.image(); p.undo(); p.redo();
    check(most(p.image(), drawn) === 0, 'a stroke from a pointer is kept as it was drawn', most(p.image(), drawn));
    p.undo();
}

// ── looking ──
{
    const look = looker(p); look.mark();
    p.brush([[300, 40], [420, 60]], '#101010', { size: 24 });
    const c = look.changed();
    check(c.box && c.box[0] > 270 && c.box[0] < 310 && c.now[0] < c.was[0] && c.said.includes('darker'), 'what changed, and which way', c);
    const sheet = look.sheet(); check(sheet.width > sheet.height && Math.ceil(sheet.width / 28) * Math.ceil(sheet.height / 28) <= 4784, 'a sheet of it that an eye can take', [sheet.width, sheet.height]);
    check(look.views(['painting', 'values', 'squint', 'flipped']).width > 400, 'views in one picture');
    const back = mirrored(mirrored(look.image())); check(most(back, look.image()) === 0, 'flipped twice is not flipped');
    check(look.crop([300, 30, 80, 60]).width >= 500, 'a part is enlarged');
    p.destroy();

    const q = await createPainting({ width: 480, height: 360, tooth: 0.3 }), plan = createPlan({ width: 480, height: 360 });
    plan.shape('wall', box(0, 0, 480, 360), { color: '#d8d0c0' });
    plan.shape('block', box(120, 100, 160, 140), { color: '#604030' });
    const at = looker(q, { plan });
    q.use({ medium: 'gouache', brush: 'flat' });
    blockIn(q, plan.get('wall').outline, '#d8d0c0', { size: 60, edge: false, bleed: 30 }); q.dry();
    blockIn(q, box(120, 100, 176, 140), '#604030', { size: 26, angle: 0.02 });
    const seen = at.compare(), block = seen.shapes.find((o) => o.name === 'block');
    check(seen.alike > 0.75 && Math.abs(block.off) < 0.12, 'near the plan it says so', seen);
    check(seen.masses > 0.9 && seen.ordered === 1 && !seen.order.length, 'and that its big shapes are the right way about', seen);
    const turnedOver = createPlan({ width: 480, height: 360 });
    turnedOver.shape('wall', box(0, 0, 480, 360), { color: '#604030' }); turnedOver.shape('block', box(120, 100, 176, 140), { color: '#d8d0c0' });
    const wrong = looker(q, { plan: turnedOver }).compare();
    check(wrong.masses < 0 && wrong.ordered === 0 && wrong.order.length === 1, 'against a plan with light for dark it says that', wrong);
    check(block.sides.right > 9 && Math.abs(block.sides.left) < 7, 'a side painted too far out is found, and only that one', block);
    q.destroy();

    const bad = createPlan({ width: 480, height: 360 });
    bad.shape('left', disc(140, 180, 50), {}); bad.shape('right', disc(243, 180, 50), {}); bad.shape('last', disc(346, 180, 50), {});
    const blank = await createPainting({ width: 480, height: 360 }), kinds = looker(blank, { plan: bad }).faults().map((f) => f.kind);
    check(kinds.includes('tangent') && kinds.includes('spacing') && kinds.includes('values'), 'shapes that only touch, stand in a row and are all one value', kinds);
    check(spacing([[0, 0], [10, 0], [47, 0], [60, 0]]).even < 0.5, 'an uneven row is let be');
    blank.destroy();
}

// ── passages and plans ──
{
    const q = await createPainting({ width: 480, height: 360, surface: 'board' });
    q.use({ medium: 'oil', size: 22 });
    const ball = disc(240, 180, 110);
    model(q, ball, ['#302010', '#905020', '#f0c080'], { light: [-1, 0, 0.4], bounce: 0 });
    let im = q.image();
    check(light(mean(im, 160, 160, 190, 200)) > light(mean(im, 290, 160, 320, 200)) + 30, 'a form is light on the light\'s side', [mean(im, 160, 160, 190, 200), mean(im, 290, 160, 320, 200)]);
    check(apart(mean(im, 10, 10, 60, 60), mean((await blankOf(q)), 10, 10, 60, 60)) < 2, 'and keeps inside its outline');
    const off = tape(q, [[0, 320], [480, 320]], { width: 20 });
    q.brush([[100, 280], [100, 355]], '#202080', { size: 24 }); off();
    im = q.image();
    check(light(mean(im, 94, 316, 106, 324)) > light(mean(im, 94, 294, 106, 304)) + 40, 'tape keeps a strip clean', [mean(im, 94, 316, 106, 324), mean(im, 94, 294, 106, 304)]);
    const step = (at) => { const s = q.image(); return Math.abs(light(mean(s, at - 6, 150, at - 2, 210)) - light(mean(s, at + 2, 150, at + 6, 210))); };
    q.dry(); blockIn(q, box(360, 120, 100, 120), '#101040', { size: 30 });
    const hard = step(360); lose(q, [[360, 130], [360, 230]], { much: 16 });
    check(step(360) < hard, 'an edge is lost', [hard, step(360)]);
    const was = mean(q.image(), 400, 20, 460, 60); glaze(q, box(390, 10, 80, 60), { lemon: 1 }, { much: 0.4 });
    check(mean(q.image(), 400, 20, 460, 60)[2] < was[2] - 20, 'a glaze colours what is under it');
    const bare = q.image(); glaze(q, box(10, 240, 80, 70), { ultramarine: 1 }, { much: 0.4, soft: 2, around: [box(10, 240, 40, 70)] });
    im = q.image();
    check(apart(mean(im, 18, 250, 42, 300), mean(bare, 18, 250, 42, 300)) < 3 && mean(im, 58, 250, 82, 300)[0] < mean(bare, 58, 250, 82, 300)[0] - 15, 'and goes round what it is told to', [mean(im, 18, 250, 42, 300), mean(im, 58, 250, 82, 300)]);
    shade(q, box(10, 10, 100, 80), { graphite: 1 }, { medium: 'pencil', size: 3, tone: (x) => (x < 60 ? 0.1 : 1) });
    im = q.image();
    check(light(mean(im, 70, 20, 105, 80)) < light(mean(im, 15, 20, 50, 80)) - 6, 'pencil shading follows its tone', [mean(im, 70, 20, 105, 80), mean(im, 15, 20, 50, 80)]);
    // A colour that changes over a place, light on an edge, and dabs that lie level.
    q.dry(); q.use({ medium: 'oil', layer: 'graded' });
    grade(q, box(0, 0, 480, 360), (x) => between(['#202020', '#e0e0e0'], x / 480), { size: 40, bleed: 20 });
    im = q.image();
    const steps = [60, 180, 300, 420].map((x) => light(mean(im, x - 20, 60, x + 20, 300)));
    check(steps.every((v, i) => !i || v > steps[i - 1] + 15), 'a graded place goes evenly from dark to light', steps);
    q.dry(); blockIn(q, ball, '#303030', { size: 40 });
    rim(q, ball, '#ffffff', { light: [1, 0], size: 14, least: 0.6, manner: 'draw evenly' });
    im = q.image();
    check(light(mean(im, 338, 168, 346, 192)) > light(mean(im, 134, 168, 142, 192)) + 50, 'light is caught on the side it comes from', [mean(im, 338, 168, 346, 192), mean(im, 134, 168, 142, 192)]);
    const from = q.ops.length; dabs(q, box(60, 60, 360, 240), '#808080', { size: 8, long: 5, lie: 0, stray: 0.05 });
    check(q.ops.length > from + 20 && q.ops.slice(from).every((op) => Math.abs(op.line[2][1] - op.line[0][1]) < Math.abs(op.line[2][0] - op.line[0][0]) * 0.06), 'dabs stray no further than they are let');
    q.destroy();

    // The README's own example, stage by stage.
    const mug = await createPainting({ ...example.sheet, scale: 0.5, keeps: 0 }), drawn = example.plan(), eyes = looker(mug, { plan: drawn });
    for (const [name, make] of example.stages) { eyes.mark(); make(mug, drawn); check(eyes.changed().share > 0.0005, `the example, ${name}: ${eyes.changed().said}`); }
    const made = eyes.compare();
    check(made.masses > 0.8 && made.ordered > 0.8, 'the example comes out as it was planned', made.said);
    if (typeof writeFile === 'function') eyes.write(eyes.views(['painting', 'values', 'plan', 'squint']), 'tests/out/shots/painting-example.png');
    mug.destroy();

    const eye = camera({ horizon: 100, center: 200, focal: 300 }), a = eye.at([0, 0, 2]), b = eye.at([0, 0, 20]);
    check(a[1] > b[1] && b[1] > 100 && Math.abs(b[0] - 200) < 1e-6, 'the ground rises to the horizon', [a, b]);
    const plan = createPlan({ width: 400, height: 300 }), van = plan.vanishing([200, 100]), posts = van.paces([20, 280], 0.3, 6).map((q) => q[0]);
    check(posts.every((x, i) => i < 2 || x - posts[i - 1] < posts[i - 1] - posts[i - 2]), 'paces shorten as they go away', posts);
    const jug = turned(200, [[50, 30], [90, 20], [160, 60], [240, 40]]);
    check(within(jug, 200, 160) && !within(jug, 280, 160) && Math.abs(Math.max(...jug.map((q) => q[0])) + Math.min(...jug.map((q) => q[0])) - 400) < 1, 'what is turned is the same on both sides');
    check(valueOf('#ffffff') > 0.99 && valueOf('#000000') < 0.01, 'values go from black to white');
}
async function blankOf(q) { const c = await createPainting({ width: q.width, height: q.height, ...q.sheet }), im = c.image(); c.destroy(); return im; }

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
