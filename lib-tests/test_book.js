// What lib/book promises: a paragraph is broken as a whole and better than line by line, its lines are as wide as their places,
// facing pages end on the same line, no line of a paragraph stands alone, a note is on the page that calls it, text keeps
// off a figure, and a page that broke a rule is owned up to. And lib/draw/engrave.js: as dark as asked, and inside its form.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_book.js
import { breakLines, createMeasure, reach, setBook } from '/lib/book/index.js';
import { runsOf } from '/lib/book/words.js';
import { engrave, turned } from '/lib/draw/engrave.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const throws = (f, about) => { try { f(); } catch (e) { return about.test(e.message); } return false; };
const some = 'It was a dry year and the grass had gone the colour of rope, so that when the carts came down the hill with the last of the barley there was a brown smoke behind them all the way to the bridge, and the children, who had been told to stay off the road, ran in it. '.split(' ').filter(Boolean);
const words = (n, from = 0) => Array.from({ length: n }, (_, i) => some[(i * 7 + from * 5) % some.length].replace(/[.,]/g, '')).join(' ') + '.';
document.body.style.margin = 0;

{   // Markup.
    const r = runsOf('a *b* ^c^ [^d *e*] \\*f');
    check(r.length === 7 && r[1].cls === 'it' && r[3].cls === 'sc' && r[5].note === 'd *e*' && r[6].text === ' *f', 'markup is read', r);
    check(throws(() => runsOf('a *b'), /not closed/) && throws(() => runsOf('a[^b'), /not closed/), 'and what is not closed is said', 0);
}
{   // Lines: against the best that line by line can do with the same pieces.
    const pieces = Array.from({ length: 90 }, (_, i) => ({ w: 14 + (i * 37 % 41), text: 'w' + i, space: i < 89 })), widthAt = () => ({ x: 0, w: 300 }), ways = breakLines(pieces, { widthAt, space: 5 }), best = ways.get(ways.ideal);
    check(best.lines[0].from === 0 && best.lines.at(-1).to === 90 && best.lines.every((l, i) => !i || l.from === best.lines[i - 1].to), 'every piece is in one line', best.lines.length);
    const worst = Math.max(...best.lines.filter((l) => !l.last).map((l) => l.r)); let at = 0, greedy = 0;
    while (at < 90) { let w = pieces[at].w, to = at + 1; while (to < 90 && w + 5 + pieces[to].w <= 300) w += 5 + pieces[to++].w; if (to < 90) greedy = Math.max(greedy, (300 - w) / ((to - at - 1) * 2.5 + 0.012 * w)); at = to; }
    check(worst < greedy, 'its loosest line is tighter than line by line', [worst, greedy]);
    check(best.lines.every((l) => { const w = pieces.slice(l.from, l.to).reduce((s, p) => s + p.w, 0) * l.scale + (l.to - l.from - 1) * l.gap; return l.last ? w <= 300.01 : Math.abs(w - 300) < 0.01; }), 'lines are as wide as their place', 0);
    check(ways.size > 1 && [...ways].every(([n, way]) => way.lines.length === n && way.cost >= best.cost), 'other numbers of lines can be had, and cost more', [...ways.keys()]);
    check(breakLines([{ w: 500, text: 'long' }], { widthAt, space: 5 }).get(1).lines.length === 1, 'a word too long for any line is still set', 0);
}
{   // An outline, and dividing.
    check(JSON.stringify(reach([[0, 0], [50, 0], [50, 40], [0, 40]], { side: 'right', width: 50, rows: 3, lead: 20, gap: 5 }).slice(0, 2)) === '[55,55]', 'a box comes as far in as it is wide, and its gap', 0);
    const m = createMeasure(document.body, { divide: { barley: 'bar-ley', bridge: 'bridge' } }), p = m.pieces('barley bridge seventy-one').pieces.map((q) => q.text);
    check(p.join('|') === 'bar|ley|bridge|seventy-|one', 'a word is divided where it is said to be', p);
}
const box = (w, h) => { const e = document.createElement('div'); e.style.cssText = `width:${w}px;height:${h}px;background:#ccc`; return e; };
const book = (blocks, more = {}) => setBook({ page: { width: 420, height: 620, top: 50, inside: 50, outside: 60 }, rows: 25, lead: 20, noteLead: 15, first: 3, indent: 16, css: '.text{font-family:Georgia;font-size:15px}.note{font-family:Georgia;font-size:12px}', blocks, ...more });
{   // Pages.
    const blocks = [{ rows: 6, element: box(100, 60) }, ...Array.from({ length: 16 }, (_, i) => ({ p: words(34 + (i * 29) % 60, i) + (i % 4 === 2 ? `[^${words(14, i)}]` : ''), ...(i === 5 ? { beside: { from: 1, rows: 6, width: 90, element: () => { const e = box(90, 120); e.className = 'figure'; return e; } } } : {}) }))];
    const b = book(blocks), pages = [...b.element.querySelectorAll('.bk-page')], r = b.report;
    check(pages.length === r.pages.length && r.pages[0].number === 3 && pages[0].classList.contains('right'), 'pages are numbered, odd ones on the right', r.pages);
    check(r.pages.every((p) => p.number % 2 || !r.pages.find((q) => q.number === p.number + 1) || r.pages.find((q) => q.number === p.number + 1).rows === p.rows), 'facing pages are of one height', r.pages);
    check(r.broken === r.pages.some((p) => p.short > (p.notes.length ? 2 : 0)), 'and a broken rule is owned up to', r.pages);
    const parts = b.pages.flatMap((p) => p.parts.filter((q) => q.count));
    check(parts.every((q) => (q.from === 0 || q.count - q.from >= 2) && (q.to === q.count || q.to - q.from >= 2 || q.from > 0)), 'no line of a paragraph is alone at the head or foot of a page', parts.filter((q) => q.to - q.from < 2));
    check(pages.every((p) => { const calls = [...p.querySelectorAll('.bk-text .call')].map((c) => c.textContent).join(), notes = [...p.querySelectorAll('.bk-notes .num')].map((c) => c.textContent.trim()).join(); return calls === notes; }) && r.pages.flatMap((p) => p.notes).join() === '1,2,3,4', 'each note is on the page that calls it, in order', r.pages.map((p) => p.notes));
    const over = [...b.element.querySelectorAll('.bk-set')].map((e, i) => { const l = r.lines[i], c = e.closest('.bk-text, .bk-notes').getBoundingClientRect(); return [e.getBoundingClientRect().right - c.right, l.last, l.words]; });
    check(over.every(([o]) => o < 6), 'no line runs out of its column', over.filter(([o]) => o >= 6));
    const fig = b.element.querySelector('.figure').getBoundingClientRect(), hit = [...b.element.querySelectorAll('.bk-text .bk-set')].filter((e) => { const q = e.getBoundingClientRect(); return q.right > fig.left && q.left < fig.right && q.bottom > fig.top + 4 && q.top < fig.bottom - 4 && e.closest('.bk-page').contains(b.element.querySelector('.figure')); });
    check(!hit.length, 'text keeps off the figure', hit.map((e) => e.textContent));
    const tops = [...b.element.querySelectorAll('.bk-text .bk-line')].map((e) => (e.getBoundingClientRect().top - e.closest('.bk-text').getBoundingClientRect().top) / 20);
    check(tops.every((t) => Math.abs(t - Math.round(t)) < 0.01), 'and every line is on the grid', tops.filter((t) => Math.abs(t - Math.round(t)) >= 0.01));
    const file = bro.app.tempDir ? `${bro.app.tempDir}/book.pdf` : '/tmp/test_book.pdf'; b.print({ path: file }); check(bro.pdf.open(file).pageCount === pages.length, 'printed, it has as many pages', bro.pdf.open(file).pageCount); b.element.remove();
    check(throws(() => book([{ p: words(20), beside: { from: 0, rows: 40, width: 90, element: box(90, 800) } }]), /fits on no page/), 'a figure higher than a page is refused', 0);
}
{   // Engraved: how much of a square is covered is what was asked, near and far.
    const cover = (tone, squeeze) => { const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'); g.fill(new Path2D(engrave({ at: (u, v) => [u * 200, 100 + (v - 0.5) * 200 * squeeze], tone: () => tone, lines: 20 }))); const d = g.getImageData(20, Math.round(100 - 80 * squeeze), 160, Math.round(160 * squeeze)).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i] / 255; return s / (d.length / 4); };
    const seen = [[0.2, 1], [0.6, 1], [0.6, 0.5]].map(([t, q]) => cover(t, q) - t); check(seen.every((e) => Math.abs(e) < 0.03), 'an engraving is as dark as asked, also where its lines draw together', seen);
    check(engrave({ at: (u, v) => [u, v], tone: () => 0 }) === '', 'and leaves white white', 0);
    const p = turned({ profile: [[0, 0.1], [0.5, 40], [1, 0.1]], long: 100 }); check(p.tone(0.95, 0.5) > p.tone(0.2, 0.3) && Math.max(...p.outline.map((q) => q[0])) > 39, 'a round thing is darker away from the light', [p.tone(0.95, 0.5), p.tone(0.2, 0.3)]);
}
console.log(failed ? `FAILED ${failed}` : 'all passed'); if (failed) throw new Error(`${failed} failed`);
