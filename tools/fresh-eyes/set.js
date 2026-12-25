// Versions of one thing on the page together: a grid of them, each with its stars.
// The wheel over one, or a click, makes it the large one: it takes the room, and the
// others line up beside it in one strip, in their order, without their stars. From
// there on the wheel goes to the thing itself, which zooms. The other way round it
// all comes back.
import { h, asButton } from "/lib/kit/dom.js";

const GAP = 14;
// The strip: the most of the page's width (or height, under it) it has.
const STRIP = 0.16;
// How fast everything goes to its place, and from where on the large one counts as there.
const FOLLOW = 13, THERE = 0.9;
// A wheel that was bringing the thing itself back out stops there for this long (ms).
const PAUSE = 300;

/**
 * `tiles` are { view, stars, rated } (views.js, the rows of stars under it, and
 * whether they are all given).
 * onChange() is called when another one, or none, is the large one, and before
 * anything moves. Returns
 *   el             to put on the page
 *   large          the view that is large or on its way there, or null
 *   ready(view)    whether it has all its room, so that a click is about a spot of it
 *   enlarge(view), shrink(), fit(), dispose()
 */
export function setOf(tiles, onChange) {
    const el = h('div.tiles'), n = tiles.length, now = [];
    let at = -1, frame = 0, last = 0, wheeled = -PAUSE;
    const boxes = tiles.map((t, i) => h('div.tile', null, asButton(t.view.el, { name: `Make ${i + 1} of ${n} the large one` }), h('div.under', null, t.stars), h('div.badge', null, '\u2605')));
    el.append(...boxes);

    /** The largest a view gets in w by hgt. */
    function inside(view, w, hgt) {
        if (view.w) { const k = Math.min(w / view.w, hgt / view.h); return [view.w * k, view.h * k]; }
        const vh = Math.min(hgt, w * 1.1);
        return [Math.min(w, vh * 2.2), vh];
    }

    /** A view with its stars under it, in the middle of a cell. */
    function withStars({ view, stars }, x, y, w, hgt, most) {
        const star = Math.min(w / 7, most), wide = w * 0.6 > stars.length * star * 7;
        const under = (wide ? 1 : stars.length) * (star * 1.25 + 26), [vw, vh] = inside(view, w, hgt - under);
        return { x: x + (w - vw) / 2, y: y + (hgt - vh - under) / 2, w: vw, h: vh, star, wide, stars: 1 };
    }

    function grid(W, H) {
        const shape = tiles[0].view.w ? tiles[0].view.w / tiles[0].view.h : 1;
        let a = 1, most = 0;
        for (let k = 1; k <= n; ++k) {
            const wide = Math.min(W / k - GAP, (H / Math.ceil(n / k) - GAP - 64 * tiles[0].stars.length) * shape);
            if (wide > most) { most = wide; a = k; }
        }
        const w = W / a, hgt = H / Math.ceil(n / a);
        return tiles.map((t, i) => withStars(t, (i % a) * w + GAP / 2, Math.floor(i / a) * hgt + GAP / 2, w - GAP, hgt - GAP, 30));
    }

    /** `at` large, the others down its right side, or under it where the page is tall. */
    function beside(W, H) {
        const side = W > H, long = side ? H : W, broad = (side ? W : H) * STRIP, others = tiles.map((_, i) => i).filter((i) => i !== at);
        const each = Math.min(long / others.length - GAP, broad), out = [];
        const sizes = others.map((i) => (side ? inside(tiles[i].view, broad, each) : inside(tiles[i].view, each, broad)));
        const thick = Math.max(...sizes.map((s) => s[side ? 0 : 1])), all = sizes.reduce((s, z) => s + z[side ? 1 : 0] + GAP, -GAP);
        let run = (long - all) / 2;
        const big = out[at] = side ? withStars(tiles[at], GAP / 2, GAP / 2, W - thick - 3 * GAP, H - GAP, 44) : withStars(tiles[at], GAP / 2, GAP / 2, W - GAP, H - thick - 3 * GAP, 44);
        // (Large and strip are one group in the middle of the page.)
        const [from, size, full] = side ? ['x', 'w', W] : ['y', 'h', H], under = side ? 0 : (big.wide ? 1 : tiles[at].stars.length) * (big.star * 1.25 + 26);
        big[from] = (full - big[size] - under - 2 * GAP - thick) / 2;
        const edge = big[from] + big[size] + under + 2 * GAP;
        others.forEach((i, k) => {
            const [w, hgt] = sizes[k];
            out[i] = side ? { x: edge + (thick - w) / 2, y: run, w, h: hgt } : { x: run, y: edge + (thick - hgt) / 2, w, h: hgt };
            Object.assign(out[i], { star: 30, wide: false, stars: 0 });
            run += (side ? hgt : w) + GAP;
        });
        return out;
    }

    /** Where everything is to be. */
    function goal() {
        const W = el.clientWidth, H = el.clientHeight;
        if (!W || !H) return null;
        return at < 0 || n < 2 ? grid(W, H) : beside(W, H);
    }

    function place() {
        now.forEach((p, i) => {
            const box = boxes[i].style, v = tiles[i].view.el.style, under = boxes[i].children[1];
            box.left = p.x + 'px'; box.top = p.y + 'px'; box.width = p.w + 'px'; box.fontSize = p.star + 'px'; box.zIndex = i === at ? 1 : 0;
            v.width = p.w + 'px'; v.height = p.h + 'px';
            under.className = p.wide ? 'under wide' : 'under';
            under.style.opacity = Math.max(0, p.stars * 2 - 1); under.style.pointerEvents = p.stars > 0.9 ? '' : 'none';
            boxes[i].children[2].style.opacity = tiles[i].rated() ? Math.max(0, 1 - 2 * p.stars) : 0;
        });
    }

    function fit() {
        const to = goal();
        if (!to) return;
        if (!frame) now.splice(0, n, ...to);
        place();
    }

    function follow() {
        if (frame) return;
        last = performance.now();
        const next = () => {
            const t = performance.now(), k = 1 - Math.exp(-FOLLOW * Math.min(0.05, (t - last) / 1000)), to = goal();
            last = t;
            let moving = false;
            if (to) to.forEach((p, i) => {
                const q = now[i] = now[i] || { ...p };
                q.wide = p.wide;
                for (const key of ['x', 'y', 'w', 'h', 'star', 'stars']) {
                    const left = p[key] - q[key];
                    if (Math.abs(left) < (key === 'stars' ? 0.004 : 0.3)) q[key] = p[key]; else { q[key] += left * k; moving = true; }
                }
            });
            place();
            frame = moving ? requestAnimationFrame(next) : 0;
        };
        frame = requestAnimationFrame(next);
    }

    /** Tile `i` is the large one; at -1 none is. */
    function go(i) {
        if (at >= 0 && at !== i) tiles[at].view.reset();
        at = i;
        onChange();
        follow();
    }

    const there = (i) => i >= 0 && i === at && now[i].w > goal()[i].w * THERE;
    // (Before the views have it.)
    el.addEventListener('wheel', (e) => {
        const i = boxes.findIndex((b) => b.contains(e.target)), closer = e.deltaY < 0, t = performance.now();
        if (there(i) && (closer || tiles[i].view.zoomed())) { wheeled = t; return; }
        e.preventDefault(); e.stopPropagation();
        if (closer) { if (i >= 0 && i !== at) go(i); }
        else if (t - wheeled < PAUSE) wheeled = t;
        else if (at >= 0) go(-1);
    }, { capture: true, passive: false });

    return {
        el, fit,
        get large() { return at < 0 ? null : tiles[at].view; },
        ready: (view) => there(tiles.findIndex((t) => t.view === view)),
        enlarge(view) { go(tiles.findIndex((t) => t.view === view)); },
        shrink() { if (at >= 0) go(-1); },
        dispose() { if (frame) cancelAnimationFrame(frame); },
    };
}
