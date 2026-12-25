// show.js — a deck being shown: one slide filling its place, its builds one after
// the other, and the way from one slide to the next.
//
//     const show = new Show(host, deck);
//     show.go(0);  show.next();  show.back();     // false at the ends
//     show.at;                                    // { slide, step }
//
// Where a show stands is only its slide and step, so two of them, in two
// windows, are kept together by telling one where the other is.

import { h } from '/lib/kit/dom.js';
import { H, W, boxOf, placed, stepsOf } from './deck.js';
import { drawSlide, linesOf, partElements } from './draw.js';

const EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)';

/** How something comes, from the first to the last of its looks; `turn` is what the item has as its transform. */
const COMES = {
    appear: null,
    fade: () => [{ opacity: 0 }, { opacity: 1 }],
    rise: (turn) => [{ opacity: 0, transform: `translateY(36px) ${turn}` }, { opacity: 1, transform: turn || 'none' }],
    wipe: () => [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }],
    grow: (turn) => [{ opacity: 0, transform: `${turn} scale(0.8)` }, { opacity: 1, transform: turn || 'none' }],
};

const itemIn = (el, id) => [...el.children].find((c) => c.dataset.id === id);

/** What of a drawn slide is seen at `step`: all that comes later is hidden, and code is bright where it is spoken of. */
export function setStep(el, slide, step) {
    const steps = stepsOf(slide);
    steps.forEach((list, i) => {
        for (const { id, part } of list) {
            const item = itemIn(el, id), given = slide.items.find((x) => x.id === id);
            if (!item) continue;
            if (part === null) item.style.visibility = i < step ? '' : 'hidden';
            else if (given.kind === 'code') {
                if (part === 0 && i >= step) for (const line of partElements(item)) line.classList.remove('away');
                if (i < step) {
                    const lit = linesOf(given.focus[part]);
                    partElements(item).forEach((line, n) => line.classList.toggle('away', !lit.has(n + 1)));
                }
            } else {
                const line = partElements(item)[part];
                if (line) line.style.visibility = i < step ? '' : 'hidden';
            }
        }
    });
}

export class Show {
    /** `host` has a size and a position of its own. `moving: false` is for no motion at all. */
    constructor(host, deck, { moving = true } = {}) {
        this.host = host;
        this.deck = deck;
        this.moving = moving;
        this.at = { slide: -1, step: 0 };
        this.frame = h('div', { style: `position: absolute; width: ${W}px; height: ${H}px; transform-origin: 0 0; overflow: hidden` });
        this.el = null;
        this.running = [];
        host.append(this.frame);
        this.fit();
    }

    /** As large as its place lets it be, in the middle. */
    fit() {
        const w = this.host.clientWidth, high = this.host.clientHeight, k = Math.min(w / W, high / H) || 1;
        this.scale = k;
        this.frame.style.transform = `translate(${(w - W * k) / 2}px, ${(high - H * k) / 2}px) scale(${k})`;
    }

    get slide() { return this.deck.slides[this.at.slide] || null; }
    get steps() { return this.slide ? stepsOf(this.slide).length : 0; }

    /** The next slide that is shown, going `dir`, or -1. */
    beside(dir, from = this.at.slide) {
        const { slides } = this.deck;
        for (let i = from + dir; i >= 0 && i < slides.length; i += dir) if (!slides[i].hidden) return i;
        return -1;
    }

    /** Where the next click leads: `{ slide, step }`, or null at the end. */
    get ahead() {
        if (this.at.step < this.steps) return { slide: this.at.slide, step: this.at.step + 1 };
        const slide = this.beside(1);
        return slide < 0 ? null : { slide, step: 0 };
    }

    next() {
        const to = this.ahead;
        if (to) this.go(to.slide, to.step);
        return !!to;
    }

    /** Back over a build, or to the slide before with all its builds done. */
    back() {
        if (this.at.step > 0) this.go(this.at.slide, this.at.step - 1, false);
        else {
            const slide = this.beside(-1);
            if (slide < 0) return false;
            this.go(slide, stepsOf(this.deck.slides[slide]).length, false);
        }
        return true;
    }

    /** Show a slide at a step. `moving` false goes there at once. */
    go(slide, step = 0, moving = true) {
        const { deck, at: was } = this, given = deck.slides[slide];
        if (!given) return;
        this.finish();
        moving = moving && this.moving;
        this.at = { slide, step: Math.max(0, Math.min(step, stepsOf(given).length)) };
        if (slide === was.slide && this.el) {
            setStep(this.el, given, this.at.step);
            if (moving && this.at.step === was.step + 1) this.build(given, was.step);
            return;
        }
        const old = this.el, el = this.el = drawSlide(deck, given, { number: slide + 1 });
        el.style.position = 'absolute';
        setStep(el, given, this.at.step);
        this.frame.append(el);
        const way = moving && old && slide > was.slide ? given.transition : null;
        if (!way || way === 'none') old?.remove();
        else this.change(way, old, el, deck.slides[was.slide], given);
    }

    /** Take another deck and stay where it is, as far as that is still there. */
    setDeck(deck) {
        const id = this.slide?.id, step = this.at.step, n = deck.slides.findIndex((s) => s.id === id);
        this.finish();
        this.deck = deck;
        this.el?.remove();
        this.el = null;
        this.at = { slide: -1, step: 0 };
        this.go(n >= 0 ? n : 0, n >= 0 ? step : 0, false);
    }

    run(el, looks, ms, options = {}) {
        const a = el.animate(looks, { duration: ms, easing: EASE, fill: 'both', ...options });
        this.running.push(a);
        return a;
    }

    /** What still moves is at its end. */
    finish() {
        const { running, after } = this;
        this.running = [];
        this.after = null;
        for (const a of running) a.cancel();
        after?.();
    }

    /** When all that runs has ended, `fn` is called and nothing is left of it. */
    then(fn) {
        const mine = this.running;
        this.after = fn;
        Promise.all(mine.map((a) => a.finished)).then(() => { if (this.running === mine) this.finish(); }, () => { /* Something else was shown meanwhile. */ });
    }

    build(slide, index) {
        for (const { id, how, part } of stepsOf(slide)[index] || []) {
            const item = itemIn(this.el, id), given = slide.items.find((i) => i.id === id), el = part === null ? item : given.kind === 'code' ? null : item && partElements(item)[part];
            const looks = el && COMES[how]?.(part === null && given.rotate ? `rotate(${given.rotate}deg)` : '');
            if (looks) this.run(el, looks, how === 'fade' ? 350 : 450);
        }
        this.then(null);
    }

    change(way, old, el, before, after) {
        if (way === 'fade') this.run(el, [{ opacity: 0 }, { opacity: 1 }], 450);
        else if (way === 'push') {
            this.run(old, [{ transform: 'none' }, { transform: `translateX(${-W}px)` }], 600);
            this.run(el, [{ transform: `translateX(${W}px)` }, { transform: 'none' }], 600);
        } else if (way === 'cover') this.run(el, [{ transform: `translateX(${W}px)` }, { transform: 'none' }], 550);
        else this.move(old, el, before, after);
        this.then(() => old.remove());
    }

    /** What has the same id and kind on both slides goes from one place to the other; the rest fades. */
    move(old, el, before, after) {
        const { deck } = this;
        this.run(el, [{ backgroundColor: getComputedStyle(old).backgroundColor }, { backgroundColor: getComputedStyle(el).backgroundColor }], 700);
        for (const given of after.items) {
            const to = itemIn(el, given.id), same = before.items.find((i) => i.id === given.id && i.kind === given.kind), from = same && itemIn(old, given.id);
            if (!to) continue;
            const turn = given.rotate ? `rotate(${given.rotate}deg)` : '';
            if (!from) {
                this.run(to, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], 700);
                continue;
            }
            const a = boxOf(placed(deck, before, same)), b = boxOf(placed(deck, after, given)), alike = JSON.stringify({ ...same, x: 0, y: 0, w: 0, h: 0, rotate: 0, look: 0, role: 0 }) === JSON.stringify({ ...given, x: 0, y: 0, w: 0, h: 0, rotate: 0, look: 0, role: 0 });
            const dx = a.x + a.w / 2 - b.x - b.w / 2, dy = a.y + a.h / 2 - b.y - b.h / 2, kx = b.w ? a.w / b.w : 1, ky = b.h ? a.h / b.h : 1;
            // Text keeps its size on the way: letters that are stretched look wrong.
            const grow = given.kind === 'text' ? '' : ` scale(${kx}, ${ky})`;
            this.run(to, [{ opacity: alike ? 1 : 0, transform: `translate(${dx}px, ${dy}px) rotate(${same.rotate || 0}deg)${grow}` }, { opacity: 1, transform: `translate(0px, 0px) ${turn}` }], 700);
            if (alike) from.style.visibility = 'hidden';
        }
        // The old slide is over the new one's ground and goes.
        this.run(old, [{ opacity: 1 }, { opacity: 0 }], 420);
        old.style.background = 'none';
        old.style.zIndex = '1';
    }

    destroy() {
        this.finish();
        this.frame.remove();
    }
}
