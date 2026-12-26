// Small pictures for interfaces (lib/signs): the pen, the fitting to pixels, the hundred, the scales, the page.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { createHand, lift, parse, settle } from '/lib/signs/hand.js';
import { cover, weigh } from '/lib/signs/weigh.js';
import { SIGNS, drawn, sign, signs } from '/lib/signs/index.js';

const hand = createHand(), at = ({ n, a }, x, y) => a[y * n + x], greys = ({ a }) => a.filter((v) => v > 0.03 && v < 0.97).length;

test('thick going down, thin going across, between them aslant', () => {
    const c = (line) => cover([hand.draw({ line }, { box: 24, size: 24 }).line], { size: 24 }), down = c('M12 4V20'), across = c('M4 12.5H20'), sum = ({ a }) => a.reduce((s, v) => s + v, 0);
    check(at(down, 11, 12) > 0.99 && at(down, 12, 12) > 0.99 && at(down, 10, 12) < 0.01 && at(down, 13, 12) < 0.01, 'two whole pixels'); check(at(across, 12, 12) > 0.99 && at(across, 12, 11) < 0.01 && at(across, 12, 13) < 0.01, 'one whole pixel');
    const slant = sum(c('M6 6L18 18')) / Math.hypot(12, 12); check(slant > 1.2 && slant < 2.1, `aslant ${slant.toFixed(2)}`);
});

test('a way that crosses or bends back on itself has no holes, and a ring has one', () => {
    const x = cover([hand.draw({ line: 'M4 4L20 20M20 4L4 20' }).line], { size: 24 }); check(at(x, 11, 11) > 0.99 && at(x, 12, 12) > 0.99, 'crossed');
    const o = cover([hand.draw({ line: 'O12 12 8' }).line], { size: 24 }); check(at(o, 12, 12) < 0.01 && at(o, 4, 12) > 0.9 && at(o, 19, 12) > 0.9, 'a ring');
    const w = [0, 1].map((e) => { const p = hand.draw({ line: 'O12 12 8' }).shapes.line[0].map((q) => q[e]); return Math.max(...p) - Math.min(...p); }); near(w[0], w[1], 0.01, 'and is as wide as high, outside');
});

test('at every size its edges fall between pixels, alike on both sides', () => {
    for (const [size, density] of [[16, 1], [20, 1], [24, 1], [32, 1], [24, 1.5], [24, 2], [40, 1]]) {
        const box = cover([hand.draw({ line: 'M5 3.5H19V20.5H5Z' }, { box: 24, size, density }).line], { size, density }), n = box.n; check(greys(box) <= 24, `${size} at ${density}: ${greys(box)} grey`);
        for (let y = 0; y < n; y++) for (let x = 0; x < n / 2; x++) if (Math.abs(at(box, x, y) - at(box, n - 1 - x, y)) > 0.02) { check(false, `${size} at ${density}: one side is not the other`); return; }
        const dots = hand.draw({ ink: 'O4.5 12 2O12 12 2O19.5 12 2' }, { box: 24, size, density }).shapes.ink.map((p) => { const r = [0, 1].map((e) => { const v = p.map((q) => q[e]); return [Math.min(...v), Math.max(...v)]; }); return { w: r[0][1] - r[0][0], h: r[1][1] - r[1][0], x: (r[0][0] + r[0][1]) / 2 }; });
        check(dots.every((d) => Math.abs(d.w - d.h) < 0.01), 'round is round'); near(dots[1].x - dots[0].x, dots[2].x - dots[1].x, 0.01, `three dots stand evenly at ${size}`);
    }
    const f = settle([{ at: 3.4, half: 1, first: 0 }, { at: 9.7, half: 0.5, first: 0 }], 12); near(f(3.4), 3, 1e-9); check(Math.abs((f(9.7) + 0.5) % 1) < 1e-9 && f(5) < f(6), 'and what is between keeps its order');
});

test('lines are lifted round what lies over them', () => {
    const left = lift(parse('M2 12H22'), parse('M12 2V22'), 3); eq(left.length, 2); near(Math.max(...left[0].p.map((q) => q[0])), 9, 0.2); near(Math.min(...left[1].p.map((q) => q[0])), 15, 0.2);
    eq(lift(parse('O12 12 8'), [], 0, [[12, 4, 3]]).length, 1); check(!lift(parse('O12 12 8'), [], 0, [[12, 4, 3]])[0].closed, 'a ring opened is one way');
});

test('what cannot be read is said', () => { throws(() => parse('M2 2 W4'), /no 'W'/); throws(() => parse('M2 2 A4 4'), /wants 7/); throws(() => drawn('nosuch'), /no sign is called 'nosuch'/); });

test('a hundred, each drawn twice, inside its square, none like another', () => {
    const names = Object.keys(SIGNS); eq(names.length, 100);
    const out = []; for (const size of [16, 24]) for (const n of names) { const o = drawn(n, { size, density: 1 }), all = [...o.shapes.line, ...o.shapes.ink].flat(2); check(all.length >= 6 && SIGNS[n].say, n); if (!all.every((v) => v >= -0.01 && v <= size + 0.01)) out.push(`${n} at ${size}: ${Math.min(...all).toFixed(2)} to ${Math.max(...all).toFixed(2)}`); } eq(out.join('; '), '');
    const r = weigh(names.map((name) => ({ name, ...drawn(name, { size: 16, density: 1 }) })), { size: 16 }); check(r.alike.every((q) => q.like < 0.97), JSON.stringify(r.alike[0])); check(!r.odd.some((o) => o.by > 2.3), JSON.stringify(r.odd[0]));
});

test('the scales find the odd one', () => {
    const list = ['home', 'file', 'mail', 'lock', 'clock', 'calendar', 'talk'].map((name) => ({ name, ...drawn(name, { size: 24, density: 1 }) })), r = weigh([...list, { name: 'blot', ink: 'M1 1H23V23H1Z' }, { name: 'dot', ink: 'M11 11H13V13H11Z' }, { name: 'twin', line: list[0].line, ink: list[0].ink }], { size: 24 });
    const of = (n) => r.odd.filter((o) => o.name === n).map((o) => o.what); check(of('blot').includes('heavy') && of('dot').includes('light') && of('dot').includes('small'), JSON.stringify(r.odd)); eq([r.alike[0].a, r.alike[0].b].join(), 'home,twin');
});

test('in a page: its colours, its name, marked, turned round, and drawn anew when it changes', () => {
    const s = sign('mail', { size: 16, say: 'Post' }); eq(s.getAttribute('aria-label'), 'Post'); eq(sign('mail').getAttribute('aria-hidden'), 'true'); eq(s.querySelectorAll('path').length, 2);
    check(drawn('star', { on: true }).ink && !drawn('star').ink, 'marked'); check(!drawn('home', { on: true }).ink.includes(drawn('home').line), 'only what can be'); check(drawn('back', { turned: true }).line === drawn('forward').line, 'back is forward, from right to left'); eq(drawn('clock', { turned: true }).line, drawn('clock').line);
    const d = document.createElement('div'); d.innerHTML = '<i data-sign="lock" data-size="16"></i>'; document.body.append(d); signs(d); const i = d.firstChild, first = i.firstChild; signs(d); check(i.firstChild === first, 'left alone'); i.dataset.sign = 'unlock'; signs(d); eq(i.firstChild.getAttribute('data-of'), 'unlock'); d.remove();
});

done('signs');
