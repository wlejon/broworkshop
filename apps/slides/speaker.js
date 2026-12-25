// speaker.js — presenting. With a second display the audience's slides are in a
// window there (screen/), and this one is the speaker's: the slide as it is, what
// comes with the next click, the notes, the clock, and how the talk stands
// against the minutes there are. With one display the slides fill it, and S
// changes to the speaker's view, with the slides in a window to be put where it
// is wanted.

import { $, fmtClock } from '/lib/kit/dom.js';
import { Show, nameOf, stepsOf } from '/lib/deck/index.js';

const ON = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n']), BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p']);

export class Speaker {
    constructor(app) {
        this.app = app;
        this.on = false;
        this.window = null;
        $('#sp-go').addEventListener('click', () => this.move(1));
        $('#sp-back').addEventListener('click', () => this.move(-1));
        $('#sp-now').addEventListener('click', () => this.move(1));
        $('#sp-black').addEventListener('click', () => this.black());
        $('#sp-end').addEventListener('click', () => this.end());
        $('#sp-time').addEventListener('click', () => {
            this.began = performance.now();
            this.tick();
        });
        $('#show').addEventListener('mousedown', (e) => this.move(e.button === 2 ? -1 : 1));
        $('#show').addEventListener('contextmenu', (e) => e.preventDefault());
        // The buttons take no key from the show.
        $('#speaker').addEventListener('mousedown', (e) => e.preventDefault());
        window.addEventListener('resize', () => { if (this.on) for (const s of this.shows) s.fit(); });
    }

    /** Begin at a slide. `two` chooses the speaker's view or the slides alone; left out, the displays decide. */
    start(index = 0, two = null) {
        const { app } = this;
        app.stage.endEdit();
        app.context.close();
        app.context.hide();
        const { deck } = app;
        if (deck.slides.every((s) => s.hidden)) return void app.note('All slides are left out', 'error');
        this.deck = deck;
        this.on = true;
        this.typed = '';
        this.dark = false;
        this.began = performance.now();
        this.at = { slide: index, step: 0 };
        if (deck.slides[index].hidden) this.at.slide = [...deck.slides.keys()].find((i) => i > index && !deck.slides[i].hidden) ?? deck.slides.findIndex((s) => !s.hidden);
        const displays = bro.window.getDisplays(), other = displays.findIndex((d) => !d.isCurrent);
        this.other = displays.length > 1 ? other : -1;
        (two ?? this.other >= 0) ? this.openTwo() : this.openOne();
        this.ticking = setInterval(() => this.tick(), 250);
    }

    /** The slides alone, filling this display. */
    openOne() {
        this.leaveViews();
        $('#show').hidden = false;
        bro.window.fullscreen = true;
        this.shows = [new Show($('#show'), this.deck)];
        this.show(false);
    }

    /** The speaker's view here, the slides in a window of their own. */
    openTwo() {
        this.leaveViews();
        $('#speaker').hidden = false;
        this.shows = [new Show($('#sp-now'), this.deck, { moving: false }), new Show($('#sp-next'), this.deck, { moving: false })];
        const d = this.other >= 0 ? bro.window.getDisplays()[this.other] : null;
        const win = this.window = bro.window.open('screen', { title: `${this.app.name} - Screen`, ...(d ? { display: this.other, x: d.x, y: d.y, width: d.width, height: d.height, borderless: true } : { width: 960, height: 540 }) });
        win.addEventListener('message', (e) => this.hear(e.data));
        win.addEventListener('close', () => { if (this.window === win) { this.window = null; this.end(); } });
        this.show(false);
    }

    leaveViews() {
        for (const s of this.shows || []) s.destroy();
        this.shows = [];
        this.dark = false;
        $('#sp-black').classList.remove('on');
        const { window: win } = this;
        this.window = null;
        win?.close();
        if (!$('#show').hidden) bro.window.fullscreen = false;
        $('#show').hidden = $('#speaker').hidden = true;
    }

    end() {
        if (!this.on) return;
        this.on = false;
        clearInterval(this.ticking);
        this.leaveViews();
        const slide = this.deck.slides[this.at.slide];
        if (slide) this.app.goTo(slide.id);
        this.app.stage.fit();
        this.app.context.update();
        this.app.stage.focus();
    }

    /** What the window with the slides says. */
    hear(m) {
        if (m?.type === 'ready') this.tell({ type: 'deck', deck: this.deck, at: this.at, dark: this.dark });
        else if (m?.type === 'key') this.press(m.key);
        else if (m?.type === 'move') this.move(m.by);
    }

    tell(message) { this.window?.postMessage(message); }

    // ── Going on ──

    move(by) {
        const [main] = this.shows, was = main.at;
        // Out of the black the slide comes back first.
        if (this.dark) return this.black();
        if (!(by > 0 ? main.next() : main.back())) return;
        this.at = main.at;
        this.show(by > 0 && (this.at.slide !== was.slide || this.at.step === was.step + 1), true);
    }

    jump(slide) {
        const { slides } = this.deck;
        if (!slides[slide]) return;
        this.at = { slide, step: 0 };
        this.show(false);
    }

    black() {
        this.dark = !this.dark;
        $('#sp-black').classList.toggle('on', this.dark);
        if (!$('#show').hidden) $('#show').firstElementChild.style.visibility = this.dark ? 'hidden' : '';
        this.tell({ type: 'dark', dark: this.dark });
    }

    /** Bring all views to where the talk is; `there` when the first of them is already. */
    show(moving, there = false) {
        const [main, next] = this.shows, { slide, step } = this.at;
        if (!there) main.go(slide, step, moving);
        this.tell({ type: 'at', at: this.at, moving });
        if (!next) return;
        const { ahead } = main;
        next.frame.style.visibility = ahead ? '' : 'hidden';
        if (ahead) next.go(ahead.slide, ahead.step, false);
        $('#sp-ahead').textContent = !ahead ? 'The end' : ahead.slide === slide ? 'With the next click' : `Next: ${nameOf(this.deck.slides[ahead.slide]) || `slide ${ahead.slide + 1}`}`;
        const notes = $('#sp-notes');
        notes.textContent = this.deck.slides[slide].notes || '';
        notes.scrollTop = 0;
        this.tick();
    }

    // ── The clock ──

    /** How far the talk is, 0 to 1, by slides and the steps on them. */
    get share() {
        const { slides } = this.deck, shown = [...slides.keys()].filter((i) => !slides[i].hidden), n = shown.indexOf(this.at.slide), steps = stepsOf(slides[this.at.slide]).length;
        return shown.length ? Math.max(0, n + this.at.step / (steps + 1)) / shown.length : 0;
    }

    tick() {
        if ($('#speaker').hidden) return;
        const { minutes, slides } = this.deck, gone = (performance.now() - this.began) / 1000, now = new Date();
        $('#sp-clock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        $('#sp-time').textContent = fmtClock(Math.floor(gone), 0);
        $('#sp-place').textContent = `${this.at.slide + 1} / ${slides.length}`;
        $('#sp-pace').hidden = !minutes;
        if (!minutes) return void ($('#sp-says').textContent = '');
        const part = gone / (minutes * 60), late = Math.round(gone / 60 - this.share * minutes);
        $('#sp-gone').style.width = `${Math.min(100, part * 100)}%`;
        $('#sp-here').style.left = `${this.share * 100}%`;
        // One minute either way is no news.
        const pace = late > 1 ? `, ${late} behind` : late < -1 ? `, ${-late} ahead` : '';
        $('#sp-says').textContent = part >= 1 ? 'The time is over' : `${Math.ceil(minutes - gone / 60)} min left${pace}`;
    }

    // ── Keys ──

    key(e) {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        this.press(e.key);
    }

    /** A key, of this window or the other. A number and Enter go to that slide. */
    press(key) {
        if (/^\d$/.test(key)) return void (this.typed += key);
        const { typed } = this;
        this.typed = '';
        if (key === 'Enter' && typed) this.jump(Number(typed) - 1);
        else if (key === 'Escape') this.end();
        else if (ON.has(key)) this.move(1);
        else if (BACK.has(key)) this.move(-1);
        else if (key === 'Home') this.jump(this.deck.slides.findIndex((s) => !s.hidden));
        else if (key === 'End') this.jump(this.deck.slides.findLastIndex((s) => !s.hidden));
        else if (key === 'b' || key === 'B' || key === '.') this.black();
        else if (key === 's' || key === 'S') (this.window ? this.openOne() : this.openTwo());
    }
}
