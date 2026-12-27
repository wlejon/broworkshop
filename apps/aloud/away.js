// What was said while nobody was there to hear it, and the mark that says so:
// a number on the tray icon and on a taskbar button that is there only for it.
// It goes when the window is looked at, and is never in front of anything.

const AFTER = 60000;         // ms after a message in which a key or the mouse says somebody was there

export class Away {
    /**
     * @param {Object} o
     * @param {Object} o.settings `seen`: the time up to which everything was heard or looked at; `mark`: whether the taskbar has one
     * @param {function()} o.change what is unheard has changed
     */
    constructor(o) {
        this.o = o;
        this.unheard = new Set();        // messages
        this.last = o.settings.seen;
        this.timers = new Map();
        this.after = AFTER;
        this.idle = new IdleDetector();
        this.ready = this.idle.start({ threshold: AFTER });
        this.tucked = document.hidden;   // the window is in the tray
    }

    gone() { return this.idle.userState === 'idle' || this.idle.screenState === 'locked'; }

    /** One was said aloud: heard, unless nobody touches the computer in the minute after it. */
    said(m) {
        if (this.gone()) return this.miss(m);
        clearTimeout(this.timers.get(m.id));
        this.timers.set(m.id, setTimeout(() => {
            this.timers.delete(m.id);
            if (this.gone()) this.miss(m); else this.keep(m);
        }, this.after + 1500));
    }

    /** One was not said, or to nobody. */
    miss(m) {
        if (m.at <= this.o.settings.seen || this.unheard.has(m)) return;
        this.unheard.add(m);
        this.keep(m);
        this.show();
    }

    /** The window was looked at, or what was missed is being said. */
    clear() {
        for (const t of this.timers.values()) clearTimeout(t);
        this.timers.clear();
        if (!this.unheard.size) return this.keep();
        this.unheard.clear();
        this.keep();
        this.show();
    }

    keep(m) {
        if (m) this.last = Math.max(this.last, m.at);
        const first = Math.min(...[...this.unheard].map((u) => u.at));
        this.o.settings.seen = Math.min(this.last, first - 1);
    }

    show() {
        const n = this.unheard.size;
        navigator.setAppBadge(n).catch(() => {});
        if (this.tucked && n && this.o.settings.mark) bro.window.show({ minimized: true });
        if (this.tucked && !n) bro.window.hide();
        this.o.change();
    }
}
