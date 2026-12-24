// Versions of one thing on the page together. The wheel over one makes it larger,
// and the rest smaller, each staying in its place among them, until it has most
// of the room; from there on the wheel goes to the thing itself, which zooms. The
// other way round it all comes back.
import { h } from "/lib/kit/dom.js";

// How much of the width and of the height the large one has.
const WIDE = 0.82, HIGH = 0.86, GAP = 14;
// What a wheel's step adds (0 is as large as the others, 1 all the way), how fast it is
// followed, and from where on it counts as there.
const STEP = 0.004, FOLLOW = 13, THERE = 0.9;

/**
 * `tiles` are { view, stars } (views.js, and the rows of stars under it).
 * onChange() is called when another one, or none, is the large one, and before
 * anything moves. Returns
 *   el             to put on the page
 *   large          the view that is large or on its way there, or null
 *   ready(view)    whether it has all its room, so that a click is about a spot of it
 *   enlarge(view), shrink(), fit(), dispose()
 */
export function setOf(tiles, onChange) {
    const el = h('div.tiles'), n = tiles.length, size = new Array(n).fill(0), want = new Array(n).fill(0);
    let at = -1, frame = 0, last = 0;
    const boxes = tiles.map((t) => h('div.tile', null, t.view.el, h('div.under', null, t.stars)));
    el.append(...boxes);

    /** How many across leaves them largest. */
    function across(W, H) {
        const shape = tiles[0].view.w ? tiles[0].view.w / tiles[0].view.h : 1;
        let best = 1, most = 0;
        for (let a = 1; a <= n; ++a) {
            const wide = Math.min(W / a - GAP, (H / Math.ceil(n / a) - GAP - 56 * tiles[0].stars.length) * shape);
            if (wide > most) { most = wide; best = a; }
        }
        return best;
    }

    /** Where each column (or row) begins, the one with the large tile having `share` of all. */
    function edges(count, all, share, sizeOf) {
        const full = count > 1 ? Math.max(1, share * (count - 1) / (1 - share)) : 1;
        const parts = Array.from({ length: count }, (_, i) => 1 + (full - 1) * sizeOf(i)), sum = parts.reduce((a, b) => a + b);
        const out = [0];
        for (const p of parts) out.push(out[out.length - 1] + all * p / sum);
        return out;
    }

    function fit() {
        const W = el.clientWidth, H = el.clientHeight;
        if (!W || !H) return;
        const a = across(W, H), most = (of) => Math.max(0, ...size.filter((_, i) => of(i)));
        const xs = edges(a, W, WIDE, (c) => most((i) => i % a === c)), ys = edges(Math.ceil(n / a), H, HIGH, (r) => most((i) => Math.floor(i / a) === r));
        tiles.forEach(({ view, stars }, i) => {
            const c = i % a, r = Math.floor(i / a), w = xs[c + 1] - xs[c] - GAP, hgt = ys[r + 1] - ys[r] - GAP;
            // (The questions beside each other where there is room, and none said over stars too small to mean.)
            const star = Math.min(w / 7, 30 + 14 * size[i]), row = w * 0.6 > stars.length * star * 7, say = 26 * Math.min(1, Math.max(0, (w - 160) / 90));
            const under = (row ? 1 : stars.length) * (star * 1.25 + say);
            let vw = w, vh = hgt - under;
            if (view.w) { vw = Math.min(vw, vh * view.w / view.h); vh = vw * view.h / view.w; }
            else { vh = Math.min(vh, vw * 1.1); vw = Math.min(vw, vh * 2.2); }
            const box = boxes[i].style, v = view.el.style;
            box.left = xs[c] + GAP / 2 + (w - vw) / 2 + 'px'; box.top = ys[r] + GAP / 2 + (hgt - vh - under) / 2 + 'px';
            box.width = vw + 'px'; box.fontSize = star + 'px';
            v.width = vw + 'px'; v.height = vh + 'px';
            box.setProperty('--say', say + 'px');
            boxes[i].lastChild.className = row ? 'under wide' : 'under';
        });
    }

    function follow() {
        if (frame) return;
        last = performance.now();
        const next = () => {
            const now = performance.now(), k = 1 - Math.exp(-FOLLOW * Math.min(0.05, (now - last) / 1000));
            last = now;
            let moving = false;
            for (let i = 0; i < n; ++i) {
                size[i] += (want[i] - size[i]) * k;
                if (Math.abs(want[i] - size[i]) < 0.003) size[i] = want[i]; else moving = true;
            }
            fit();
            frame = moving ? requestAnimationFrame(next) : 0;
        };
        frame = requestAnimationFrame(next);
    }

    /** Tile `i` (or none, -1) is the large one, by `much`. */
    function go(i, much) {
        if (at >= 0 && (at !== i || much < 1)) tiles[at].view.reset();
        if (at >= 0 && at !== i) want[at] = 0;
        at = much > 0.05 ? i : -1;
        if (i >= 0) want[i] = at < 0 ? 0 : Math.min(1, much);
        onChange();
        follow();
    }

    const there = (i) => i >= 0 && i === at && want[i] >= 1 && size[i] > THERE;
    // (Before the views have it.)
    el.addEventListener('wheel', (e) => {
        const i = boxes.findIndex((b) => b.contains(e.target)), closer = e.deltaY < 0, by = Math.abs(e.deltaY) * STEP;
        if (there(i) && (closer || tiles[i].view.zoomed())) return;
        e.preventDefault(); e.stopPropagation();
        if (closer) { if (i >= 0 && !(i === at && want[i] >= 1)) go(i, (i === at ? want[i] : size[i]) + by); }
        else if (at >= 0) go(at, want[at] - by);
    }, { capture: true, passive: false });

    return {
        el, fit,
        get large() { return at < 0 ? null : tiles[at].view; },
        ready: (view) => there(tiles.findIndex((t) => t.view === view)),
        enlarge(view) { go(tiles.findIndex((t) => t.view === view), 1); },
        shrink() { if (at >= 0) go(at, 0); },
        dispose() { if (frame) cancelAnimationFrame(frame); },
    };
}
