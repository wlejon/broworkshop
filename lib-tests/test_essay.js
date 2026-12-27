// An essay on a page: set again for any width, notes by the line that calls them, figures that are still until somebody moves them, words that do something.
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { createFigure, setEssay } from '/lib/essay/index.js';

const host = document.createElement('div'); host.style.cssText = 'width:1300px;font-family:Georgia,serif'; document.body.append(host);
const settle = async (ms = 64) => { for (let t = 0; t < ms; t += 16) { advanceTime(16); await new Promise((d) => setTimeout(d, 0)); } flush(); };
const long = 'It was a long way to the harbour, and nobody had told the driver that the bridge was up. He stopped where the road stopped, got down, and looked at the water for a while as if it might explain itself. ';
let drawn = 0, lift = 0, told = 0, let_go = 0;
const pump = createFigure({ width: 400, height: 200, label: 'A pump', draw(ctx) { drawn++; ctx.fillRect(0, lift, 400, 10); }, drag(x, y) { lift = y; }, up() { let_go++; }, keys(dx, dy) { lift += dy * 4; }, say: () => `The handle is at ${Math.round(lift)}. {Down|down}.`, acts: { down: () => pump.go(0.5, (t) => { lift = 100 * t; }) } });
const blocks = [{ rows: 2, wide: true, element: () => document.createElement('header') }, { figure: pump.element, with: [{ p: `${long}He said {nothing at all, and then he said it again|tell}.[^He was not a talker.] ${long}` }, { p: long + long }, { p: long + long }] }, { h: 'After' }, { p: `${long}M.~P. Scher came.` }, { small: true, p: 'The end.' }];
const essay = setEssay({ host, blocks, acts: { tell: () => told++ }, css: '.text { font-size: 19px } .note { font-size: 14px }' }), $ = (q) => essay.element.querySelector(q), $$ = (q) => [...essay.element.querySelectorAll(q)];
const box = (e) => e.getBoundingClientRect();
await settle();

test('every full line is as wide as the text, and there is room for figure and notes', () => {
    const r = essay.report; check(r.beside && r.noted, JSON.stringify([r.beside, r.noted])); const lines = $$('p.text .bk-line'), left = box($('.es-text')).left;
    for (const p of $$('p.text')) for (const l of [...p.children].slice(0, -1)) { const b = box(l.firstChild); near(b.right, left + r.width, 14); } check(lines.length > 15);
});
test('a note stands by the line that calls it', () => { const call = $$('.call')[0], note = $('.es-notes .note'); near(box(note).top, box(call.closest('.bk-line')).top, 12); check(box(note).right < box($('.es-text')).left); eq(note.textContent.startsWith('1'), true); });
test('words that go over a line are one stop for a key, and do what they say from any part', () => {
    const go = $$('p.text .go'); check(go.length >= 1); eq(go.filter((g) => g.tabIndex === 0).length, 1); go.at(-1).click(); eq(told, 1); go[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); eq(told, 2);
});
test('a text that asks for what nothing does is refused', () => { let said = ''; try { setEssay({ host: document.createElement('div'), blocks: [{ p: 'Go {there|there}.' }], acts: { here() {} } }); } catch (e) { said = e.message; } check(/"there"/.test(said) && /here/.test(said), said); });

const was = drawn; await settle(400);
test('nothing is drawn while nothing changes', () => { check(was >= 1); eq(drawn, was); });
const done1 = pump.go(1, (t) => { lift = 200 * t; }); while (lift < 20) await settle(16); const half = lift, e = pump.canvas, b = box(e), hand = (type, x, y) => e.dispatchEvent(new PointerEvent(type, { clientX: b.left + x * b.width / 400, clientY: b.top + y * b.height / 200, button: 0, pointerId: 1, bubbles: true }));
hand('pointerdown', 200, 30); await settle(500); const after = lift, whole = await done1; hand('pointermove', 200, 60); const moved = lift; hand('pointerup', 200, 60); hand('pointermove', 200, 90);
test('a hand on it stops it, and it is where the hand is', () => { check(half > 20 && half < 180, half); near(after, 30, 1); eq(whole, false); near(moved, 60, 1); near(lift, 60, 1); eq(let_go, 1); });
await settle();
test('its line follows it, and is what is read aloud', () => { eq(pump.element.querySelector('figcaption').textContent, 'The handle is at 60. Down.'); eq(e.getAttribute('aria-label'), 'A pump. The handle is at 60. Down.'); });
e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); const keyed = lift; pump.element.querySelector('figcaption .go').click(); await settle(700);
test('keys and the words under it move it too', () => { near(keyed, 64, 1); near(lift, 100, 0.01); });

host.style.width = '700px'; await settle(100);
test('narrower, the figure comes after the first paragraph and the note under it, and nothing sticks out', () => {
    const r = essay.report; eq([r.beside, r.noted], [false, false]); const text = $('.es-within').closest('.es-text'), kids = [...text.children].map((k) => k.className); eq(kids.slice(0, 3), ['text', 'note es-own', 'es-within']);
    for (const p of $$('p.text .bk-set')) check(box(p).right <= box(host).right, p.textContent); eq($$('.es-within canvas').length, 1);
});
host.style.width = '1300px'; await settle(100);
test('and wide again it is as it was', () => { check(essay.report.beside && essay.report.noted); check($('.es-stand canvas') === pump.canvas); });
test('a space that may not break is as wide as any other', () => { const l = $$('p.text .bk-set').map((s) => s.textContent).find((s) => /M\.\sP\./.test(s)); check(l && !l.includes('\u00a0'), l); });

const slow = createFigure({ width: 400, height: 100, label: 'Drawn in steps', *draw(ctx, first) { slow.log.push(first); for (let i = 0; i < 5; i++) { ctx.fillRect(i * 80, 0, 80, 100); yield; } slow.log.push('end'); } }); slow.log = [];
const two = document.createElement('div'); two.style.width = '1300px'; host.replaceChildren(two); const grown = setEssay({ host: two, grow: true, blocks: [{ figure: slow.element, with: [{ p: long + long }, { p: long }] }, ...blocks.slice(2)] });
await settle(); await grown.ready; await settle(200);
test('grown a paragraph at a time it is what it is when set at once', () => { const was = grown.element.textContent, r = grown.report; check(r.lines.length > 5, r.lines.length); grown.set(1300); eq(grown.element.textContent, was); eq(grown.report.lines.length, r.lines.length); });
await settle(100); const first = slow.log.length; slow.redraw(); await settle(100);
test('a figure keeps its height for standing in a low window when the text is set again', () => { const high = () => grown.element.querySelector('.es-stand').style.getPropertyValue('--high'); const was = high(); check(parseFloat(was) >= 100, was); grown.set(1200); eq(high(), was); });
test('a figure drawn in steps is finished, and is drawn in steps only once', () => { eq(slow.log.slice(0, 2), [true, 'end']); check(slow.log.length > first); eq(slow.log.filter((q) => q === true).length, 1); });
done();
