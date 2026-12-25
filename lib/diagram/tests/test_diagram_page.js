// A diagram in the page: drawn, chosen with the mouse and keys, dragged, zoomed,
// changed with its place kept; and as an SVG file that decodes to a picture.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, frames, near, press, shot, test, waitFor } from '/lib/kit/test.js';
import { diagram } from '/lib/diagram/index.js';

const host = document.createElement('div');
host.style.cssText = 'position:fixed;left:0;top:0;width:720px;height:520px;background:#fff;z-index:9999;';
document.body.append(host);

const d = diagram({ nodes: [{ id: 'db', label: 'Orders', shape: 'cylinder', tone: 'blue' }], groups: [{ id: 'back', label: 'Back', nodes: ['api', 'db'] }], edges: ['shop -> api: buy', 'api -> db', 'shop -> mail'] }, { animate: 100 });
d.mount(host);
waitFor(() => d.view.w > 0, 'the view has its size');

/** Where a node's middle is on the page. */
const at = (id) => { const b = d.box(id), r = d.view.svg.getBoundingClientRect(); return [r.left + d.view.tx + (b.x + b.w / 2) * d.view.k, r.top + d.view.ty + (b.y + b.h / 2) * d.view.k]; };
const part = (id) => host.querySelector(`[data-node="${id}"]`);

test('drawn, and all in sight', () => {
    frames(3);
    eq(host.querySelectorAll('[data-node]').length, 4); eq(host.querySelectorAll('[data-edge]').length, 3); eq(host.querySelectorAll('[data-group]').length, 1);
    const [x, y] = at('db'), r = part('db').getBoundingClientRect();
    near(r.left + r.width / 2, x, 2, 'where the scene says'); near(r.top + r.height / 2, y, 2);
    for (const n of d.scene.nodes) { const [a, b] = at(n.id); check(a > 0 && a < 720 && b > 0 && b < 520, `${n.id} in sight`); }
    shot('diagram-page');
});
test('a click chooses and tells', () => {
    let got = null, chosen = null;
    const off = d.on('click', (h) => { got = h; }), off2 = d.on('select', (ids) => { chosen = ids; });
    click(...at('api')); frames(1);
    eq([got && got.kind, got && got.id, chosen], ['node', 'api', ['api']]);
    press('ArrowDown'); eq([...d.chosen], ['db'], 'the arrow goes on');
    press('Escape'); eq(d.chosen.size, 0);
    off(); off2();
});
test('a node is dragged, its edges follow, the rest stay on the page', () => {
    const [x, y] = at('mail'), still = at('shop');
    let moved = null;
    d.on('move', (m) => { moved = m.ids; });
    mouseMove(x, y); mouseDown(x, y);
    for (let i = 1; i <= 6; i++) { mouseMove(x + 10 * i, y + 5 * i); frames(1); }
    mouseUp(x + 60, y + 30); frames(2);
    const now = at('mail'), s2 = at('shop');
    near(now[0], x + 60, 2, 'under the pointer'); near(now[1], y + 30, 2); near(s2[0], still[0], 1.5, 'shop stays'); near(s2[1], still[1], 1.5);
    eq(moved, ['mail']);
    const e = d.scene.edges.find((v) => v.to === 'mail'), end = e.pts[e.pts.length - 1], b = d.box('mail');
    check(end[0] > b.x - 1 && end[0] < b.x + b.w + 1 && end[1] > b.y - 1 && end[1] < b.y + b.h + 1, 'the edge ends at it');
});
test('the wheel zooms about the pointer; the ground pans', () => {
    const [x, y] = at('api'), k = d.view.k;
    mouseMove(x, y); wheel(x, y, -1); frames(1);
    check(d.view.k > k, 'nearer'); near(at('api')[0], x, 1.5); near(at('api')[1], y, 1.5);
    mouseDown(4, 515); mouseMove(24, 505); mouseMove(44, 495); mouseUp(44, 495); frames(1);
    near(at('api')[0], x + 40, 1.5, 'panned');
    d.view.element.focus(); press('0'); check(!d.view.free, '0 shows everything');
});
test('one node more: the old elements stay and move there', () => {
    const was = part('api');
    d.add({ nodes: [{ id: 'log', label: 'Log' }], edges: ['api -> log'] });
    check(part('api') === was, 'the same element'); check(!!part('log'), 'the new one');
    waitFor(() => !d.view.ending, 'the movement ends', 5000);
    const r = part('log').getBoundingClientRect(), [x, y] = at('log');
    near(r.left + r.width / 2, x, 2); near(r.top + r.height / 2, y, 2);
    d.focus('mail'); eq(part('db').getAttribute('opacity'), '0.18'); eq(part('mail').getAttribute('opacity'), null);
    d.focus(null); eq(part('db').getAttribute('opacity'), null);
    d.remove('log'); d.view.settle(); eq(part('log'), null);
});
test('text fits what was measured for it', () => {
    for (const t of host.querySelectorAll('[data-node] text')) {
        const b = t.getBBox(), id = t.closest('[data-node]').getAttribute('data-node'), n = d.box(id);
        check(b.width <= n.w && b.x >= -0.5 && b.x + b.width <= n.w + 0.5, `${id}: ${b.width.toFixed(1)} in ${n.w}`);
    }
});
test('the file decodes, in both themes', () => {
    for (const theme of ['light', 'dark']) {
        d.set({ theme });
        const s = d.svg(), p = d.pixels({ scale: 1 });
        check(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s), 'an svg'); check(!/NaN|undefined|Infinity/.test(s), 'only numbers');
        eq([p.width, p.height], [d.width, d.height]);
        check(theme === 'light' ? p.pixels[0] > 240 : p.pixels[0] < 40, 'its ground');
        let other = 0;
        for (let i = 0; i < p.pixels.length; i += 4) if (Math.abs(p.pixels[i] - p.pixels[0]) > 30) other++;
        check(other > 400, `something is drawn: ${other}`);
    }
});
test('put on the page in slices it is the same as at once', () => {
    const spec = { edges: Array.from({ length: 24 }, (_, i) => `n${i} -> n${i + 1}: e${i}`) }, whole = diagram(spec, { animate: 100 }), part2 = diagram(spec, { animate: 100, slice: 8 }), html = (v) => v.view.root.innerHTML;
    whole.mount(host); part2.mount(host);
    let told = false; part2.drawn.then(() => { told = true; });
    frames(1); const first = part2.view.root.childNodes.length; check(first > 0 && first <= 8, `a slice: ${first}`); check(!told && part2.view.job, 'not all yet');
    waitFor(() => told, 'all of it', 5000); check(!part2.view.job, 'done'); eq(html(part2), html(whole)); eq(part2.view.k, whole.view.k);
    // Others among them, one gone: the order is that of drawing again, and nothing is left faded.
    const next = { edges: [...spec.edges.slice(1), 'n5 -> m', 'n9 -> n2: back'] };
    whole.set(next); part2.set(next); frames(1); check(part2.view.job, 'in slices too'); waitFor(() => !part2.view.job && !part2.view.ending && !whole.view.ending, 'moved', 5000);
    eq(html(part2), html(whole)); eq(host.querySelectorAll('[data-node="n0"]').length, 0);
    part2.set({ edges: ['a -> b'] }); frames(1); part2.set(spec); part2.view.settle(); whole.set({ edges: ['a -> b'] }); whole.set(spec); whole.view.settle(); eq(html(part2), html(whole), 'one that comes in between');
    part2.set(next); frames(1); part2.destroy(); frames(3); whole.destroy();
});
test('at its own size without fill', () => {
    const e = diagram('a -> b: hello');
    host.append(e.element); frames(2);
    const r = e.element.getBoundingClientRect();
    near(r.width, e.width, 1); near(r.height, e.height, 1);
    e.destroy();
});

d.destroy(); host.remove();
done('lib/diagram page');
