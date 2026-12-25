// apps/site/stage.js: the page as a picture, as large as there is room: its sections light up under the mouse and
// are chosen with a click, and what was found has its pin at the element it is about.

import { clear, h } from '/lib/kit/dom.js';
import { Frame, fileAt } from '/lib/site/index.js';

const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h, boxOf = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
const WORDS = 'h1, h2, h3, h4, p, li, dt, dd, a.button, summary, blockquote, figcaption, img, label, button';

export class Stage {
    /** `on`: part(i, words) a section was clicked, go(path), choose(finding), where(text), name(i) of a section. */
    constructor(box, on) {
        Object.assign(this, { box, on, frame: null, shown: null, report: null, chosen: null, lit: null, page: null, scale: 1 });
        this.page = h('div.page'); this.band = h('div.band', { hidden: true }, h('span')); clear(box).append(this.page);
        const at = (e) => { const r = this.page.getBoundingClientRect(); return [(e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale]; };
        const under = (e) => { const [x, y] = at(e), s = this.shown; if (!s) return {}; return { link: s.links.find((l) => inside(l, x, y)), part: s.parts.find((p) => inside(p, x, y)), words: s.words.filter((w) => inside(w, x, y)).sort((a, b) => a.w * a.h - b.w * b.h)[0]?.words || '' }; };
        this.page.onmousemove = (e) => {
            if (e.target.closest('.pin, .card')) return;
            const { link, part } = under(e);
            this.light(part ? part.i : null); this.page.classList.toggle('link', !!(link || part));
            on.where(link ? (part ? `Double-click to go to ${link.to}` : `Go to ${link.to}`) : '');
        };
        this.page.onmouseleave = () => { this.light(null); on.where(''); };
        this.page.onclick = (e) => {
            if (e.target.closest('.pin, .card')) return;
            const { link, part, words } = under(e);
            if (part) on.part(part.i, words); else if (link) on.go(link.to); else on.choose(null);
        };
        this.page.ondblclick = (e) => { const { link } = under(e); if (link) on.go(link.to); };
    }
    /** Draws a page at a width. */
    async draw(built, page, width, dark) {
        this.frame?.close();
        const frame = this.frame = new Frame(built);
        await frame.open(page, dark);
        const height = await frame.whole(width), canvas = h('canvas', { role: 'img', 'aria-label': `The page ${page.title}` });
        const { doc } = frame, main = doc.querySelector('#content'), sections = Array.from(main?.children || []).filter((e) => e.localName === 'section');
        const links = Array.from(doc.querySelectorAll('a[href]')).flatMap((a) => { const to = fileAt(built, a.getAttribute('href'), page.file), there = to?.file && built.pages.find((x) => x.file === to.file); return there ? Array.from(a.getClientRects()).map((r) => ({ ...boxOf(r), to: there.path })) : []; });
        const words = Array.from(main?.querySelectorAll(WORDS) || []).map((e) => ({ ...boxOf(e.getBoundingClientRect()), words: e.getAttribute('alt') || e.textContent.trim() }));
        // A page that does not begin with an opening has its title over the sections.
        const count = this.on.count(), parts = !page.from ? [] : sections.length
            ? sections.map((e, k) => ({ ...boxOf(e.getBoundingClientRect()), i: sections.length > count ? (k ? k - 1 : 'head') : k }))
            : [['.article-head', 'head'], ['.flow', 0]].flatMap(([s, i]) => { const e = main?.querySelector(s); return e ? [{ ...boxOf(e.getBoundingClientRect()), i }] : []; });
        const same = this.shown?.path === page.path && this.shown.width === width, top = this.box.scrollTop;
        this.shown = { frame, path: page.path, width, height, canvas, links, words, parts, spots: new Map() }; this.report = null; this.chosen = null;
        clear(this.page).append(canvas, this.band); this.band.hidden = true; this.lay();
        this.box.scrollTop = same ? top : 0;
    }
    /** Puts the picture down as large as it fits, and no larger than it is. */
    lay() {
        const s = this.shown; if (!s) return;
        const room = Math.max(280, this.box.clientWidth - 32), wide = Math.min(s.width, room);
        this.scale = wide / s.width;
        this.page.style.width = s.canvas.style.width = `${wide}px`; this.page.style.height = s.canvas.style.height = `${Math.round(s.height * this.scale)}px`;
        this.paint(); this.light(this.lit); this.marks();
    }
    /** Draws the page at the size it is shown at, so that its letters are sharp; it is laid out at its own. */
    paint() {
        const s = this.shown, { canvas } = s, k = this.scale * (devicePixelRatio || 1), w = Math.round(s.width * k), high = Math.round(s.height * k);
        // While another page is on its way the frame of this one is gone: its picture is scaled until then.
        if (s.frame !== this.frame || (s.painted && canvas.width === w && canvas.height === high)) return;
        canvas.width = w; canvas.height = high; s.painted = true;
        const c = canvas.getContext('2d'), { doc, win } = s.frame, ground = [doc.body, doc.documentElement].map((e) => win.getComputedStyle(e).backgroundColor).find((x) => x !== 'rgba(0, 0, 0, 0)');
        c.fillStyle = ground || '#fff'; c.fillRect(0, 0, w, high);
        c.scale(w / s.width, high / s.height); c.drawElementImage(doc.documentElement, 0, 0);
    }
    place(e, r, by = 0) { Object.assign(e.style, { left: `${r.x * this.scale - by}px`, top: `${r.y * this.scale - by}px`, width: `${r.w * this.scale + 2 * by}px`, height: `${r.h * this.scale + 2 * by}px` }); return e; }
    /** Lights a section up; with `see` it is also brought into view. */
    light(i, see = false) {
        const part = this.shown?.parts.find((p) => p.i === i); this.lit = part ? i : null;
        this.band.hidden = !part; if (!part) return;
        this.place(this.band, part); this.band.firstChild.textContent = this.on.name(i);
        if (!see) return;
        const top = part.y * this.scale, high = this.box.clientHeight;
        if (top < this.box.scrollTop || top + Math.min(high, part.h * this.scale) > this.box.scrollTop + high) this.box.scrollTop = Math.max(0, top - 12);
    }
    /** Finds the place of each finding on the page that is shown. */
    show(report) {
        const { frame, shown } = this; this.report = report; this.chosen = null; if (!shown) return;
        shown.spots = new Map();
        for (const f of report?.faults || []) {
            if (!f.selector || f.page !== shown.path) continue;
            let e = null; try { e = frame.doc.querySelector(f.selector); } catch { /* it has no place then */ }
            const r = e?.getBoundingClientRect();
            if (r && (r.width > 0 || r.height > 0)) shown.spots.set(f, { ...boxOf(r), words: e.getAttribute('alt') || e.textContent.trim(), here: !f.widths.length || f.widths.includes(shown.width) });
        }
        this.marks();
    }
    choose(f, see = false) { this.chosen = f; this.marks(); if (see) this.page.querySelector('.pin.on')?.scrollIntoView({ block: 'center', inline: 'nearest' }); }
    marks() {
        for (const e of Array.from(this.page.querySelectorAll('.pin, .ring, .card'))) e.remove();
        const s = this.shown, taken = [], wide = s ? s.width * this.scale : 0; if (!s) return;
        for (const [f, spot] of s.spots) {
            if (!spot.here || (f.severity === 'note' && f !== this.chosen)) continue;
            const x = Math.max(0, Math.min(wide - 24, spot.x * this.scale - 12)); let y = Math.max(0, spot.y * this.scale - 12);
            while (taken.some((t) => Math.abs(t.x - x) < 24 && Math.abs(t.y - y) < 24)) y += 25;
            taken.push({ x, y });
            const pin = h(`button.pin.${f.severity}`, { type: 'button', title: f.what, 'aria-label': f.what, style: { left: `${x}px`, top: `${y}px` }, onclick: () => this.on.choose(f) }, '!');
            pin.dataset.fault = f.fault; this.page.append(pin);
            if (f !== this.chosen) continue;
            pin.classList.add('on');
            const beside = x + 300 < wide, card = h('div.card', { style: { left: `${beside ? x + 30 : Math.max(0, wide - 272)}px`, top: `${beside ? y : y + 30}px` } }, `${f.what}.`);
            this.page.append(this.place(h('div.ring'), spot, 3), card);
        }
    }
    close() { this.frame?.close(); this.frame = null; this.shown = null; clear(this.page); }
}
