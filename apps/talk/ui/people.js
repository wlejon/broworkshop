// The people: a card for each, and one for everyone when there are several.
// What a person does stands under their name, their voice moves round their
// face, and their volume shows while they are to be heard.

import { h } from '/lib/kit/dom.js';
import { barLength } from '/lib/voice/gate.js';

export const ALL = 'all';

export const firstLetter = (name) => Array.from(name)[0].toUpperCase();

/** What there is to say about a person, and whether it is that they talk to us. */
export function sayWhat(p, talkingTo) {
    if (p.away) return ['Connection lost. Looking for them', false];
    if (!p.connected) return ['Connecting', false];
    const voice = p.talk === 'you' ? 'Talking to you' : p.talk === ALL ? 'Talking to everyone' : '';
    if (voice) return [p.open ? voice : voice + ', muted', p.open];
    if (talkingTo && p.deaf) return ['Has the sound off and cannot hear you', false];
    if (p.talk === 'other') return ['Talking to someone else', false];
    return ['Here', false];
}

export class People {
    /**
     * @param {Element} root
     * @param {Object} o talk(id), choose(id), volume(id, 0..2), drop(id, File[]), volumeOf(id)
     */
    constructor(root, o) {
        this.root = root;
        this.o = o;
        this.cards = new Map();
        this.chosen = '';
        this.target = '';
        this.busy = false;
        this.moving = false;
        this.nobody = h('div#nobody', null, 'Nobody else is here yet. They show up by themselves when they open Talk and join.');
        root.appendChild(this.nobody);
    }

    card(id) {
        let c = this.cards.get(id);
        if (c) return c;
        const { o } = this;
        c = { id, shown: 0, person: null, video: null, track: null };
        c.halo = h('i');
        c.letter = h('b');
        c.name = h('div.name');
        c.what = h('div.what');
        c.talk = h('button.talk', { onclick: (e) => { e.stopPropagation(); o.talk(id); } });
        c.slider = h('input', { type: 'range', min: '0', max: '2', step: '0.05', 'aria-label': 'Volume' });
        c.slider.value = String(id === ALL ? 1 : o.volumeOf(id));
        c.slider.addEventListener('input', () => o.volume(id, Number(c.slider.value)));
        c.volume = h('label.volume', { hidden: true, onclick: (e) => e.stopPropagation() }, h('span', null, 'Volume'), c.slider);
        c.el = h('div.person', { dataset: { id }, onclick: () => o.choose(id) },
            h('div.row', null, h('div.face', null, c.halo, c.letter), h('div.who', null, c.name, c.what), c.talk),
            c.volume);
        // Anywhere on the card is a place to let go of a file.
        c.el.addEventListener('dragover', (e) => { e.preventDefault(); c.el.classList.add('over'); });
        c.el.addEventListener('dragleave', () => c.el.classList.remove('over'));
        c.el.addEventListener('drop', (e) => {
            e.preventDefault();
            c.el.classList.remove('over');
            const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
            if (files.length) o.drop(id, files);
        });
        this.cards.set(id, c);
        return c;
    }

    /** @param {Object[]} people @param {string} target whom we talk to @param {boolean} busy the microphone is being opened */
    show(people, target, busy) {
        this.target = target;
        this.busy = busy;
        const ids = people.map((p) => p.id);
        if (people.length > 1 || target === ALL) ids.unshift(ALL);
        for (const [id, c] of this.cards) {
            if (ids.includes(id)) continue;
            this.picture(id, null);
            c.el.remove();
            this.cards.delete(id);
        }
        this.nobody.hidden = people.length > 0;
        const byId = new Map(people.map((p) => [p.id, p]));
        ids.forEach((id, i) => {
            const c = this.card(id);
            const at = this.root.children[i + 1] || null;   // after the note about nobody
            if (at !== c.el) this.root.insertBefore(c.el, at);
            c.person = byId.get(id) || null;
            this.fill(c, people);
        });
        this.move();
    }

    fill(c, people) {
        const { id, person: p } = c;
        const mine = this.target === id;
        const name = p ? p.name : 'Everyone';
        c.name.textContent = name;
        c.letter.textContent = p ? firstLetter(name) : String(people.length);
        const [what, voice] = p ? sayWhat(p, mine || this.target === ALL) : [people.map((x) => x.name).join(', '), false];
        c.what.textContent = what;
        c.what.classList.toggle('voice', voice);
        const calls = !!p && p.talk === 'you' && !mine;
        c.talk.textContent = mine ? 'Stop' : calls ? 'Answer' : 'Talk';
        c.talk.classList.toggle('on', mine);
        c.talk.classList.toggle('main', !mine);
        c.talk.disabled = !mine && (this.busy || (!!p && (!p.connected || p.away)));
        c.el.classList.toggle('chosen', this.chosen === id);
        c.el.classList.toggle('away', !!p && p.away);
        c.volume.hidden = !p || (this.chosen !== id && p.talk !== 'you' && p.talk !== ALL);
        if (c.video) c.video.hidden = !(p && p.camera && p.connected);
    }

    choose(id) {
        this.chosen = id;
        for (const c of this.cards.values()) c.el.classList.toggle('chosen', c.id === id);
    }

    /** The track of a person's picture, or null. */
    picture(id, track) {
        if (!track && !this.cards.has(id)) return;
        const c = this.card(id);
        if (c.track === track) return;
        c.track = track;
        if (c.video) {
            c.video.srcObject = null;
            c.video.remove();
            c.video = null;
        }
        if (!track) return;
        c.video = h('video', { hidden: true });
        c.video.muted = true;
        c.video.srcObject = new MediaStream([track]);
        c.el.appendChild(c.video);
        c.video.play().catch(() => {});   // it was taken away again
    }

    // ---- voices --------------------------------------------------------------

    /** Lets the marks follow the voices, and stops drawing once all are still. */
    move() {
        if (this.moving) return;
        this.moving = true;
        let last = performance.now();
        const step = (now) => {
            const passed = Math.min(100, Math.max(0, now - last));
            last = now;
            let any = false;
            for (const c of this.cards.values()) {
                const goal = c.person ? barLength(c.person.loud) : 0;
                // Up quickly, down gently: the mark breathes with the words.
                c.shown += (goal - c.shown) * (1 - Math.exp(-passed / (goal > c.shown ? 45 : 180)));
                if (c.shown < 0.004 && !goal) c.shown = 0;
                if (c.shown || goal) any = true;
                c.halo.style.opacity = String(Math.min(0.75, c.shown * 1.4));
                c.halo.style.transform = `scale(${(1 + c.shown * 0.38).toFixed(4)})`;
            }
            if (any) requestAnimationFrame(step);
            else this.moving = false;
        };
        requestAnimationFrame(step);
    }
}
