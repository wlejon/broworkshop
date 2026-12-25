// The page as a person uses it: a garment in words and from the list, measures, seams and points dragged, cloth and print, the lay,
// the steps, strain, files, undo; and `tailor`, for agents. The shots are to be looked at.
//
// Run: bash scripts/validate.sh apps/tailor
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { box } from '/lib/tailor/curve.js';
import { tailor as draft } from '/lib/tailor/index.js';
import { clothOf, PRINTS, tileOf } from '/app/prints.js';
import { bodyFor, understand } from '/app/words.js';

const { desk, pattern, space } = globalThis.__tailor, { tailor } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-tailor-'));
const reply = () => (document.querySelector('#found .reply') || document.querySelector('#status')).textContent, options = () => desk.garment.plan.options;
const hung = (what = 'it hangs') => { waitFor(() => !desk.busy, what, 180000); check(!desk.trouble, desk.trouble); eq(desk.hung.garment === desk.garment, true, 'what hangs is what lies there'); frames(4); };
/** Says a sentence as a person does. */
function tell(s) { typeInto('#words', s); press('Enter'); frames(2); return reply(); }
function refused(s, how) { const before = desk.garment; tell(s); check(how.test(text('#status')), text('#status')); check(desk.garment === before, 'it stays as it was'); }
/** Another garment, from the menu. */
function choose(name) { clickOn('#new'); const row = [...document.querySelectorAll('#menu .row')].find((r) => r.firstChild.textContent.toLowerCase() === name.toLowerCase()); check(row, `${name} is in the list`); row.click(); frames(2); }
function drag(grip, by, { drop = true } = {}) {
    const [x, y] = pattern.place(grip), k = pattern.lie.k, to = [x + by[0] * k, y - by[1] * k];
    mouseMove(x, y); frames(1); mouseDown(x, y); frames(1); mouseMove((x + to[0]) / 2, (y + to[1]) / 2); frames(1); mouseMove(...to); frames(1);
    if (drop) { mouseUp(...to); frames(3); }
    return to;
}
function covered(id) { const c = document.getElementById(id).querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 740) n++; return n / (d.length / 4); }

waitFor(() => desk.garment, 'the first garment', 30000);

await test('it opens with a half-circle skirt, worn', () => {
    hung('the first garment hangs');
    eq([desk.garment.plan.block, options().shape, options().pockets, desk.garment.pattern.fabric.name], ['skirt', 'half circle', true, 'linen']); eq(desk.garment.body.given, { waist: 68, hip: 96 });
    check(/\d m of linen/.test(text('#amount')), text('#amount')); eq(document.querySelector('#wide').value, '140'); check(covered('pattern') > 0.1, `${covered('pattern')}`); check(/Waist \+2 cm/.test(text('#found')), text('#found')); eq(document.querySelectorAll('#found .k-found').length, 0, 'nothing is wrong with it'); shot('first');
});
await test('what can be said can be chosen as well', () => {
    const first = desk.garment, pick = (label, words) => { const s = document.querySelector(`#panel select[aria-label="${label}"]`); setValue(`#panel select[aria-label="${label}"]`, [...s.options].find((o) => o.textContent === words).value); };
    pick('shape', 'Gathered'); eq(options().shape, 'gathered'); check(document.querySelector('#panel input[aria-label="fullness"]') && !document.querySelector('#panel input[aria-label="flare"]'), 'only what means something');
    clickOn('#panel input[aria-label="pockets"]'); eq(options().pockets, false); pick('How it sits', 'Loose'); eq(desk.garment.plan.fit, 'loose'); pick('A size', 'Size 42'); eq(desk.garment.body.name, 'size 42');
    for (let i = 0; i < 4; i++) clickOn('#undo'); check(desk.garment === first); hung();
});
await test('sentences are taken apart, or refused', () => {
    const of = (s, has) => { const { do: d, block, who, look, rest } = understand(s, has); return [d, block, who, look, rest]; };
    eq(of('a knee-length half-circle skirt with pockets, in linen, for 68 / 96'), ['make', 'skirt', { given: { waist: 68, hip: 96 } }, { cloth: 'linen' }, 'a knee-length half-circle with pockets']);
    eq(of('a blue striped shirt for a man, chest 102, neck 40', 'skirt').slice(0, 3), ['make', 'shirt', { kind: 'man', given: { chest: 102, neck: 40 } }]);
    eq(of('a loose T-shirt for a girl of 6')[2], { kind: 'child', height: 117 }); eq(of('a dress, size 42')[2], { size: 42 }); eq(of('trousers for 84 / 100')[2], { given: { waist: 84, hip: 100 } }); eq(of('a shirt for 100 / 86 / 100')[2], { given: { chest: 100, waist: 86, hip: 100 } });
    eq(of('5 cm longer', 'skirt'), ['change', 'skirt', null, null, '5 cm longer']); eq(of('waist 72', 'skirt')[2], { given: { waist: 72 } }); eq(of('in dark green corduroy', 'skirt')[3].cloth, 'corduroy'); eq(of('gingham', 'skirt')[3], { print: 'gingham' });
    eq(['undo', 'how much cloth?', 'as drafted'].map((s) => understand(s, 'skirt').do), ['undo', 'ask', 'drafted']);
    eq(understand('take in the side of the back by 1.5 cm', 'skirt'), { do: 'pull', edge: 'side', piece: 'back', by: -1.5 }); eq(understand('let the side out 1 cm', 'skirt').by, 1);
    throws(() => understand('something nice'), /Which garment/); eq(bodyFor({ given: { waist: 72 } }, draft('skirt', { waist: 68, hip: 96 }).body), { kind: 'woman', name: '', waist: 72, hip: 96 });
    for (const s of [...tailor.examples.make]) check(understand(s).do === 'make', s);
});
await test('prints are even about their corner, so that they meet', () => {
    for (const n of Object.keys(PRINTS)) {
        const t = tileOf(clothOf('linen', { color: '#336699', print: n }));
        if (!t) { eq(n, 'plain'); continue; }
        const { width: w, height: H } = t.canvas, d = t.canvas.getContext('2d').getImageData(0, 0, w, H).data;
        if (n === 'sprigs') continue;
        let off = 0; for (let y = 0; y < H; y += 3) for (let x = 0; x < w; x += 3) off = Math.max(off, Math.abs(d[4 * (y * w + x)] - d[4 * (y * w + w - 1 - x)]));
        check(off < 40, `${n}: ${off}`);
    }
});
await test('a hem is dragged: the length follows, and the garment on the figure', () => {
    const was = options().length, low = desk.hung.report.hem.low;
    drag({ piece: 'front', edge: 'hem' }, [0, -8]);
    // On a half circle the middle of the hem looks down and out.
    check(options().length > was + 3 && options().length < was + 9, `${was} to ${options().length}`); check(/length is/.test(reply()), reply());
    hung(); check(!desk.hung.anew, 'it was cut otherwise where it hung'); check(desk.hung.report.hem.low < low - 2, `${low} to ${desk.hung.report.hem.low}`); shot('longer');
});
await test('while a seam is held the garment follows; Escape lets it go', () => {
    tell('a straight skirt for 74 / 98, in blue striped cotton'); hung();
    const before = desk.garment, first = desk.hung;
    const to = drag({ piece: 'front', edge: 'side' }, [2, 0], { drop: false });
    check(pattern.pulling && /let out/.test(pattern.pulling.tag.text), 'the label by the hand'); waitFor(() => desk.hung !== first, 'the figure follows', 60000); check(desk.hung.garment !== before); shot('held');
    press('Escape'); mouseUp(...to); frames(2); check(desk.garment === before && !pattern.pulling, 'it is as it was'); hung();
});
await test('a side is dragged: back and waistband follow; keys, and undo', () => {
    const g = desk.garment, hip = () => desk.garment.pattern.girths.find((k) => k.where === 'hip').garment, was = hip(), at = desk.at;
    drag({ piece: 'front', edge: 'side' }, [1.5, 0]);
    check(hip() > was + 3, `${was} to ${hip()}`); eq(desk.garment.checks.seams, []); eq(desk.garment.plan.moves.length, 1); shot('side');
    press('ArrowRight'); frames(2); eq(desk.at, at + 2); eq(desk.garment.plan.moves.length, 1);
    clickOn('#undo'); clickOn('#undo'); frames(2); check(desk.garment === g); clickOn('#redo'); frames(2); check(hip() > was + 3); hung();
});
await test('the point of a dart, and a pocket', () => {
    tell('a straight skirt for 74 / 98, in blue striped cotton');
    const dart = desk.garment.grips.find((g) => g.dart !== undefined), depth = () => desk.garment.pattern.get(dart.piece).takes[dart.dart].depth, was = depth();
    drag(dart, [0, -2.5]); near(depth(), was + 2.5, 0.4); check(/dart/.test(reply()), reply());
    tell('with pockets'); const low = () => box(desk.garment.pattern.pockets.ring).lo[1], y = low();
    // Taken hold of within its outline.
    const b = box(desk.garment.pattern.pockets.ring), r = document.querySelector('#pattern .top').getBoundingClientRect(), [x, z] = pattern.pixels('front', [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2]), X = r.left + x, Y = r.top + z, k = pattern.lie.k;
    mouseMove(X, Y); mouseDown(X, Y); frames(1); mouseMove(X, Y + 3 * k); frames(1); mouseUp(X, Y + 3 * k); frames(2);
    near(low(), y - 3, 0.5); hung();
});
await test('measures by hand; one that is cleared is worked out again', () => {
    setValue('#measures input[aria-label="waist"]', 80); eq(desk.garment.body.waist, 80); eq(desk.garment.body.hip, 98); hung();
    setValue('#measures input[aria-label="height"]', 180); eq(desk.garment.body.height, 180); setValue('#measures input[aria-label="height"]', ''); check(desk.garment.body.from.height !== 'given'); eq(desk.person, desk.garment.body);
    setValue('#garment input[aria-label="length"]', 50); eq(options().length, 50); hung(); shot('measures');
});
await test('cloth, print and colour: worn, laid, and the stripes matched', () => {
    tell('a striped shirt for a man, chest 102, neck 40, arm 66'); clickOn('#prints button[data-print="check"]'); frames(2); eq(desk.garment.pattern.fabric.repeat, [10, 10]);
    tell('in dark red'); check(/^In dark red /.test(reply()), reply());
    clickOn('#colours button[aria-label="green"]'); setValue('#cloths', 'flannel'); eq([desk.garment.pattern.fabric.name, desk.garment.pattern.fabric.print, desk.garment.plan.fabric.color], ['flannel', 'check', tailor.colours.green]);
    clickOn('#tabs button[data-tab="cloth"]'); frames(3); check(covered('cloth') > 0.15); shot('cloth');
    for (const q of desk.garment.lay.placed) if (q.piece.match) { const at = q.to(q.piece.match); for (const i of [0, 1]) near(at[i] / 10 - Math.round(at[i] / 10), 0, 1e-6, `${q.name} on the checks`); }
    clickOn('#tabs button[data-tab="pattern"]'); check(/m of flannel/.test(text('#amount'))); hung(); shot('shirt'); space.turning = false; space.face(0.9); frames(4); shot('shirt-side', '#space');
});
await test('a narrower cloth takes more of it, and an impossible one is refused', () => {
    const buy = desk.garment.lay.buy, usual = document.querySelector('#wide').value;
    check(document.querySelector('[aria-label="arm"]'), 'the arm is asked for a long sleeve');
    setValue('#wide', '110'); frames(2); eq(desk.garment.lay.fabric.width, 110); check(desk.garment.lay.buy > buy, `${desk.garment.lay.buy} against ${buy}`);
    clickOn('#prints button[data-print="stripes"]'); frames(2); eq(desk.garment.lay.fabric.width, 110, 'another print is as wide');
    const now = desk.garment; setValue('#wide', '12'); frames(2); check(desk.garment === now, 'a ribbon makes no shirt'); eq(document.querySelector('#wide').value, '110');
    setValue('#wide', '40'); frames(2); eq(text('#amount'), 'Cloth too narrow'); check(/wider cloth/i.test(text('#found')), 'and a row says what for'); check(!/wider cloth/i.test(text('#status')), 'which the foot does not say again'); check(/wider than 40 cm/.test(desk.garment.shopping[0]), desk.garment.shopping[0]);
    clickOn('#tabs button[data-tab="cloth"]'); setValue('#wide', ''); frames(2); check(/^\d\.\d m$/.test(text('#amount')), text('#amount'));
    const main = text('#amount'); [...document.querySelectorAll('#lays button')].find((b) => b.textContent === 'interfacing').click(); frames(2); check(text('#amount') !== main, 'as much as there is of the interfacing');
    clickOn('#tabs button[data-tab="pattern"]'); eq(document.querySelector('#wide').value, usual);
    hung();
});
await test('the steps in order, each with its drawing', () => {
    clickOn('#tabs button[data-tab="sewing"]'); frames(3);
    eq(document.querySelectorAll('.step').length, desk.garment.pattern.steps.length); eq(document.querySelectorAll('.step svg').length, desk.garment.pattern.steps.length); check(/To buy/.test(text('#sewing'))); shot('sewing'); clickOn('#tabs button[data-tab="pattern"]');
});
await test('strain where it is tight, and what is refused', () => {
    tell('a close skirt for 74 / 98 in denim'); drag({ piece: 'front', edge: 'side' }, [-2.6, 0]); hung();
    check(desk.garment.problems.some((s) => /hip/.test(s)), desk.garment.problems.join(' ')); check(document.querySelector('#found .k-found'), 'and a row says so'); setValue('#strain', true); frames(4); check(space.strain && !document.querySelector('#scale').hidden); shot('strain'); setValue('#strain', false);
    refused('with a hood', /no pattern for a hood/); refused('dance', /Not understood/); refused('with long sleeves', /not something that a skirt has/); refused('zip of 900', /./);
});
await test('said without knowing the trade: longer, pockets, size 12, jeans', () => {
    const b = () => desk.garment.body;
    tell('a skirt for a woman, size 40'); const was = options().length; tell('make it longer'); near(options().length, was + 5, 0.01); tell('could you make it a bit shorter?'); near(options().length, was + 2.5, 0.01); tell('it is too long'); near(options().length, was - 2.5, 0.01);
    eq(options().pockets, false); tell('add pockets'); eq(options().pockets, true); refused('add pockets', /already/); tell('make it knee length and add pockets'); eq(options().pockets, true); tell('remove the pockets'); eq(options().pockets, false);
    eq(['size 12', 'US 12', 'UK 14', 'size M', 'size 44'].map((s) => { tell(s); return b().name; }), ['size 40', 'size 44', 'size 42', 'size 40', 'size 44']);
    tell('bigger'); eq(b().name, 'size 46'); const waist = b().waist; tell('make the waist looser'); near(b().waist, waist + 2, 0.01); tell('2 inches longer'); near(options().length > was, true, 0);
    const color = desk.garment.plan.fabric.color; tell('darker'); check(desk.garment.plan.fabric.color !== color); tell('make it blue with white dots'); eq(desk.garment.plan.fabric.print, 'dots');
    tell('a pair of jeans for a man, waist 34'); eq([desk.garment.plan.block, desk.garment.pattern.fabric.name, b().kind], ['trousers', 'denim', 'man']); near(b().waist, 86.4, 0.2); tell('make them wider'); eq(options().leg, 'wide');
    tell('a t-shirt for a 6 year old girl'); eq([b().kind, b().height], ['child', 117]); tell('longer sleeves'); check(typeof options().sleeves === 'number');
    tell('a big cushion'); eq(options().width, 60); tell('make it bigger'); eq(options().width, 69);
    for (const [s, how] of [['in silk', /viscose/], ['a bra', /no pattern/], ['add buttons', /cannot be drawn/], ['a different colour', /Say which/], ['what is the meaning of life?', /Not understood/]]) refused(s, how);
    check(/69 cm wide/.test(tell('how big is it?'))); tell('a close skirt for 74 / 98 in denim'); hung();
});
await test('questions', () => {
    check(/m of denim/.test(tell('how much cloth does it take?'))); check(/Room:/.test(tell('where is it tight?'))); check(/sewing/.test(tell('how long does it take?'))); check(/To buy/.test(tell('what is there to buy?'))); check(/hip 98/.test(tell('what measures is it for?')));
});
await test('each of the list', () => {
    for (const name of tailor.garments) { choose(name); eq(desk.garment.plan.block, name); hung(name); shot(name.toLowerCase().replace(/\W+/g, '-')); }
    choose('Summer dress'); hung(); eq(desk.garment.name, 'Summer dress'); shot('summer-dress');
});
await test('files: the pattern in its true size, and the garment again', () => {
    tailor.say('a knee-length skirt for 74 / 98'); tailor.drag({ piece: 'front', edge: 'side' }, [1, 0]);
    const at = (s) => path.join(dir, s), ring = JSON.stringify(desk.garment.pattern.get('front').ring());
    for (const s of ['a.pdf', 'a.svg', 'a.dxf', 'a.json', 'a.html']) { tailor.save(at(s)); check(fs.statSync(at(s)).size > 500, s); }
    check(fs.readFileSync(at('a.pdf')).subarray(0, 5).toString() === '%PDF-'); const [, w] = /<svg[^>]* width="([\d.]+)mm"/.exec(fs.readFileSync(at('a.svg'), 'utf8')), [, v] = /viewBox="\S+ \S+ (\S+)/.exec(fs.readFileSync(at('a.svg'), 'utf8')); eq(Number(w), Number(v), 'a millimetre is a millimetre');
    check(/POLYLINE/.test(fs.readFileSync(at('a.dxf'), 'utf8'))); tailor.choose('apron'); tailor.open(at('a.json')); eq(JSON.stringify(desk.garment.pattern.get('front').ring()), ring);
    throws(() => tailor.save(at('a.doc')), /not \.doc/); fs.writeFileSync(at('b.json'), '{}'); throws(() => tailor.open(at('b.json')), /no pattern/);
});
await test('for agents', async () => {
    check(tailor.grips.some((g) => g.piece === 'front' && g.edge === 'side')); throws(() => tailor.drag({ piece: 'hood', edge: 'side' }, [1, 0]), /nothing to drag/); throws(() => tailor.say('with a hood'), /no pattern for a hood/);
    check(/8/.test(tailor.set({ flare: 8 }))); eq(options().flare, 8); check(/Steps/.test(tailor.describe())); tailor.undo(); check(options().flare !== 8);
    hung();
    for (const v of ['front', 'side', 'back', 'cloth', 'pattern']) { const p = path.join(dir, `${v}.png`); check((await tailor.view(v, { path: p })).includes(p)); check(fs.statSync(p).size > 3000, v); }
    check(/turn|From|pulls|sag/.test(await tailor.view('back', { strain: true }))); check(space.strain); await tailor.view('front', { strain: false });
});

fs.rmSync(dir, { recursive: true, force: true });
done('apps/tailor');
