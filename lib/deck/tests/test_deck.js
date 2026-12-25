// Decks as data, drawn, shown and checked.
import { check, eq, near, test, done, waitFor } from '/lib/kit/test.js';
import {
    LAYOUTS, MASTERS, SHAPES, Show, addItem, checkDeck, copySlide, drawSlide, dropItems, faultsOf, linesOf, nameOf, newDeck, newSlide, parseDeck, partElements, placed,
    relayout, remaster, rowsOf, setItems, setSlide, stepsOf, textOf, words, writeDeck,
} from '/lib/deck/index.js';
import { fromMarkdown } from '/lib/prose/index.js';

const host = document.createElement('div');
host.style.cssText = 'position: absolute; left: 0; top: 0; width: 640px; height: 360px;';
document.body.append(host);

const md = (s) => fromMarkdown(s).toJSON();
const deckOf = (...slides) => { const d = newDeck(); return { ...d, slides: slides.map((s) => (typeof s === 'function' ? s(d) : s)) }; };
const drawn = (deck, n = 0) => { host.replaceChildren(drawSlide(deck, deck.slides[n], { number: n + 1 })); return host.firstElementChild; };
const faults = (deck) => faultsOf(deck, deck.slides[0], drawn(deck));
const kinds = (deck) => faults(deck).map((f) => f.fault);

test('a deck as data', () => {
    let d = newDeck('Night');
    eq(checkDeck(d), null);
    d = { ...d, slides: [...d.slides, newSlide(d, 'Two columns', { title: 'T', text: 'left', second: 'right' })] };
    eq([nameOf(d.slides[1]), d.slides[1].items.map((i) => i.id)], ['T', ['title', 'text', 'second']]);
    eq(parseDeck(writeDeck(d)), d);
    const broken = setSlide(d, d.slides[1].id, (s) => ({ items: [...s.items, { id: 'text', kind: 'line', x: 0, y: 0, x2: 1, y2: 1 }] }));
    eq(checkDeck(broken), 'slide 2: two items are called text');
    let said = '';
    try { parseDeck('{"a": 1}'); } catch (e) { said = e.message; }
    eq(said, 'it is not a deck');
    eq(remaster({ ...d, master: { ...d.master, footer: 'F' } }, 'Sand').master.footer, 'F');
});

test('layouts give places, and another layout moves what is in it', () => {
    const d = deckOf((x) => newSlide(x, 'Two columns', { title: 'T', text: 'left', second: 'right' })), [s] = d.slides;
    eq(placed(d, s, s.items[1]).x, 80);
    const one = relayout(d, s, 'Title and text');
    eq(one.items.map((i) => [i.id, i.role ?? null, textOf(i)]), [['title', 'title', 'T'], ['text', 'text', 'left'], ['second', null, 'right']]);
    eq(one.items[2].x, 660, 'what has no place there stays where it was');
    const own = setItems(s, ['text'], { x: 10, y: 20, w: 30, h: 40 });
    eq(placed(d, own, own.items[1]).x, 10);
    eq(checkDeck({ ...d, slides: [one] }), null);
});

test('drawing', () => {
    const d = deckOf((x) => ({
        ...newSlide(x, 'Title and text', { title: 'Hello', text: md('- one\n- **two**') }), items: [
            ...newSlide(x, 'Title and text', { title: 'Hello', text: md('- one\n- **two**') }).items,
            { id: 'a', kind: 'shape', shape: 'ellipse', x: 100, y: 300, w: 200, h: 100, fill: 'accent', doc: words('In it') },
            { id: 'b', kind: 'line', x: 400, y: 400, x2: 300, y2: 500, end: true },
            { id: 'c', kind: 'code', x: 500, y: 300, w: 300, h: 120, language: 'javascript', text: 'let a = 1;\nlet b;' },
            { id: 'd', kind: 'figure', x: 820, y: 300, w: 380, h: 300, data: 'x,y\n1,2\n2,4', spec: { x: 'x', y: 'y', mark: 'line' } },
            { id: 'e', kind: 'diagram', x: 80, y: 520, w: 400, h: 150, text: 'a -> b: c' },
        ],
    })), el = drawn(d), at = (id) => el.querySelector(`[data-id="${id}"]`);
    eq(checkDeck(d), null);
    eq([at('title').textContent, [...at('text').querySelectorAll('li')].map((l) => l.textContent)], ['Hello', ['one', 'two']]);
    const box = at('title').getBoundingClientRect(), all = el.getBoundingClientRect();
    near(box.left - all.left, 80, 0.5);
    check(at('a').querySelector('path') && at('a').textContent.trim() === 'In it');
    eq([at('b').style.left, at('b').style.width], ['300px', '100px']);
    eq(at('c').querySelectorAll('.code > div').length, 2);
    check(at('c').textContent.includes('let a = 1;'));
    for (const id of ['d', 'e']) check(at(id).querySelector('svg') && at(id).querySelector('.drawn')?.getAttribute('aria-label'),`${id} is drawn and said`);
    check(!el.querySelector('.wrong'), 'all can be drawn');
    eq(el.querySelector('.foot').textContent, '1');
    for (const name in SHAPES) check(/^M.*Z$/.test(SHAPES[name][1](100, 50)), name);
    const wrong = drawn(deckOf((x) => ({ ...newSlide(x, 'Blank'), items: [{ id: 'd', kind: 'figure', x: 0, y: 0, w: 300, h: 200, data: 'x\n1', spec: { layers: [['nothing', {}]] } }] })));
    check(/no mark/.test(wrong.querySelector('.wrong').textContent), 'one that cannot be drawn says why');
});

test('rows and lines', () => {
    eq(rowsOf('a,b\n1,"x, ""y"""\n,2.5'), [{ a: 1, b: 'x, "y"' }, { a: null, b: 2.5 }]);
    eq(rowsOf('a\tb\n1\t2'), [{ a: 1, b: 2 }]);
    eq([...linesOf('2-4,7')], [2, 3, 4, 7]);
});

test('builds and steps', () => {
    const d = deckOf((x) => ({ ...newSlide(x, 'Title and text', { title: 'T', text: md('- one\n- two\n\nthree') }), builds: [{ id: 'title', how: 'fade' }, { id: 'text', how: 'rise', by: 'part', with: true }] }),
        (x) => ({ ...newSlide(x, 'Title only', { title: 'Hidden' }), hidden: true }), (x) => ({ ...newSlide(x, 'Title only', { title: 'Last' }), transition: 'push' }));
    eq(stepsOf(d.slides[0]).map((s) => s.map((b) => [b.id, b.part])), [[['title', null], ['text', 0]], [['text', 1]], [['text', 2]]]);
    eq(dropItems(d.slides[0], ['text']).builds.length, 1);
    host.replaceChildren();
    const show = new Show(host, d);
    near(show.scale, 0.5, 0.001);
    show.go(0);
    const item = (id) => show.el.querySelector(`[data-id="${id}"]`), seen = () => [item('title'), ...partElements(item('text'))].map((e) => getComputedStyle(e).visibility === 'visible');
    eq(seen(), [false, false, false, false]);
    show.next();
    eq(seen(), [true, true, false, false]);
    show.next();
    show.next();
    eq([seen(), show.at], [[true, true, true, true], { slide: 0, step: 3 }]);
    check(show.next());
    eq(show.at, { slide: 2, step: 0 }, 'past the hidden one');
    waitFor(() => host.querySelectorAll('.slide').length === 1, 'the old slide is gone');
    check(!show.next(), 'the end');
    show.back();
    eq([show.at, seen()], [{ slide: 0, step: 3 }, [true, true, true, true]]);
    show.back();
    eq(seen(), [true, true, true, false]);
    show.destroy();
});

test('what is on both slides moves', () => {
    const d = deckOf((x) => addItem(newSlide(x, 'Title only', { title: 'T' }), { id: 'a', kind: 'shape', shape: 'rect', x: 100, y: 200, w: 100, h: 100, fill: 'accent' }));
    const second = { ...setItems(copySlide(d.slides[0]), ['a'], { x: 900, w: 200 }), transition: 'move' }, two = { ...d, slides: [d.slides[0], second] };
    eq(checkDeck(two), null);
    host.replaceChildren();
    const show = new Show(host, two);
    show.go(0);
    show.next();
    const left = () => show.el.querySelector('[data-id="a"]').getBoundingClientRect().left - host.getBoundingClientRect().left;
    near(left(), 50, 8, 'it begins where it was');
    waitFor(() => Math.abs(left() - 450) < 1, 'and goes to its place');
    waitFor(() => host.querySelectorAll('.slide').length === 1, 'the old slide is gone');
    show.destroy();
});

test('code goes from lines to lines', () => {
    const d = deckOf((x) => ({ ...newSlide(x, 'Blank'), items: [{ id: 'c', kind: 'code', x: 0, y: 0, w: 400, h: 200, text: 'a\nb\nc', focus: ['1', '2-3'] }], builds: [{ id: 'c', how: 'appear', by: 'part' }] }));
    host.replaceChildren();
    const show = new Show(host, d), away = () => [...show.el.querySelectorAll('.code > div')].map((l) => l.classList.contains('away'));
    show.go(0);
    eq(away(), [false, false, false]);
    show.next();
    eq(away(), [false, true, true]);
    show.next();
    eq(away(), [true, false, false]);
    show.back();
    eq(away(), [false, true, true]);
    show.destroy();
});

test('faults, by the item they are about', () => {
    const slide = (say, items = [], layout = 'Title and text') => deckOf((x) => { const s = newSlide(x, layout, say); return { ...s, items: [...s.items, ...items] }; });
    eq(faults(slide({ title: 'All well', text: md('- one\n- two') })), []);
    const small = slide({ title: 'T', text: 'x' }), tiny = { ...small, slides: [setItems(small.slides[0], ['text'], { look: { size: 11 } })] };
    eq(faults(tiny).map((f) => [f.id, f.fault, f.severity]), [['text', 'small', 'error']]);
    eq(kinds({ ...tiny, slides: [setItems(tiny.slides[0], ['text'], { fine: ['small'] })] }), []);
    eq(kinds(slide({ title: 'T', text: 'word '.repeat(90) })), ['much']);
    check(kinds(slide({ title: 'T', text: Array(20).fill('line').join('\n') })).includes('full'));
    eq(kinds(slide({ title: 'T' }, [{ id: 'a', kind: 'text', x: 1200, y: 300, w: 200, h: 60, doc: words('over'), look: { size: 20 } }])), ['off']);
    eq(kinds(slide({ title: 'T' }, [{ id: 'a', kind: 'text', x: 100, y: 300, w: 300, h: 60, doc: words('pale'), look: { size: 20, color: '#dddddd' } }])), ['contrast']);
    eq(kinds(slide({ title: 'T', text: 'some words here' }, [{ id: 'a', kind: 'text', x: 80, y: 160, w: 300, h: 60, doc: words('on top of it'), look: { size: 20 } }])), ['over']);
    eq(kinds(slide({ text: 'x' })), ['title']);
    eq(kinds(slide({})), [], 'nothing is wrong yet');
    eq(kinds(slide({ title: 'T' }, [{ id: 'a', kind: 'diagram', x: 100, y: 200, w: 60, h: 40, text: 'one -> two -> three' }])), ['small']);
});

test('every master can be read in every layout', () => {
    for (const { name } of MASTERS) {
        const d = newDeck(name);
        for (const layout in LAYOUTS) {
            const s = newSlide(d, layout, { title: 'A title', text: 'Some text', second: 'And more' }), deck = { ...d, slides: [s] };
            eq(faults(deck).filter((f) => f.severity !== 'note'), [], `${name}, ${layout}`);
        }
    }
});

host.remove();
done('deck');
