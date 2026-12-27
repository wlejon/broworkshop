// talk.js — how people at a table reach one another: a microphone to switch on, a few
// words for those who have none, and a finger to point with. No game needs any of it.
//
//   const talk = new Talk(room, { onpoint: (seat, what) => {}, note: (words) => {}, change: () => {}, how: 'Right click points' });
//   side.append(talk.bar);                // the buttons; empty where nobody else can be
//   talk.point({ id: 12 });               // the others get it in their onpoint
//   talk.hold({ id: 12, x: 3.1 })         // every frame: what one has in hand or is about to do, or null; the others see it as one thinks
//   talk.held(seat)                       // what they have in hand now, or null
//   (onword: (seat, word) => {} hears each word the others say, once)
//   (onsaid: (seat, word, at) => {} hears each word anybody says, oneself too; `at` is what they have
//   just pointed at, for that is what the word is about, or null)
//   talk.word(seat)                      // 'wait', 'go', 'good', 'cannot' or '' : what somebody last said, for a while
//   talk.voice.speaks(seat), .place(...)  // voice.js
import { Voice } from './voice.js';

const STAYS = 6000;
/** What one holds is told at most so often, again after so long though nothing has changed, and forgotten when nothing more is heard of it. */
const OFTEN = 100, AGAIN = 1000, FORGOTTEN = 2500;
/** For so long a word is about what whoever says it has pointed at. */
const ABOUT = 12000;
export const WORDS = { wait: 'Wait', go: 'Go on', good: 'Well done', cannot: 'I can\u2019t', back: 'Take that back', yes: 'Yes', no: 'No' };
/** Those there is a button for only in a game that asks questions (`answers`). */
const ANSWERS = ['yes', 'no'];

export class Talk {
    constructor(room, { onpoint = () => {}, onword = () => {}, onsaid = () => {}, note = () => {}, change = () => {}, how = '', answers = false } = {}) {
        Object.assign(this, { room, change, said: new Map(), hands: new Map(), points: new Map(), mine: { key: 'null', at: 0 }, bar: document.createElement('div') });
        this.voice = new Voice(room, { change: () => { this.show(); change(); }, trouble: note });
        this.bar.className = 'talk';
        if (!this.voice.with) return;
        const voiced = room.onpass;
        room.onpass = (seat, m) => {
            voiced(seat, m);
            if (m && WORDS[m.word]) { this.say(seat, m.word); onword(seat, m.word); onsaid(seat, m.word, this.about(seat)); }
            if (m && m.point) { this.points.set(seat, { what: m.point, at: performance.now() }); onpoint(seat, m.point); }
            if (m && m.hold !== undefined) this.hands.set(seat, { what: m.hold, at: performance.now() });
        };
        const button = (text, press) => { const b = document.createElement('button'); b.textContent = text; b.onclick = press; this.bar.append(b); return b; };
        this.switch = button('', () => { if (!this.busy) { this.busy = true; this.voice.setMic(!this.voice.on).finally(() => { this.busy = false; this.show(); }); this.show(); } });
        // (What one has said stays lit for as long as the others read it.)
        this.words = new Map(Object.entries(WORDS).filter(([word]) => answers || !ANSWERS.includes(word)).map(([word, text]) => [word, button(text, () => { room.pass(null, { word }); this.say(room.seat, word); onsaid(room.seat, word, this.about(room.seat)); })]));
        // (How one points, in the words of the game.)
        if (how) { const p = document.createElement('p'); p.className = 'how'; p.textContent = how; this.bar.append(p); }
        this.show();
    }
    /** The buttons are there while somebody else is: the computer hears none of it. */
    among(others) { this.bar.style.display = others ? '' : 'none'; }
    say(seat, word) {
        const o = { word };
        this.said.set(seat, o); this.show();
        setTimeout(() => { if (this.said.get(seat) === o) { this.said.delete(seat); this.show(); this.change(); } }, STAYS);
        this.change();
    }
    word(seat) { return (this.said.get(seat) || { word: '' }).word; }
    point(what) { if (this.voice.with) { this.points.set(this.room.seat, { what, at: performance.now() }); this.room.pass(null, { point: what }); } }
    /** What somebody has pointed at within the last seconds, or null. */
    about(seat) { const o = this.points.get(seat); return o && performance.now() - o.at < ABOUT ? o.what : null; }
    hold(what) {
        if (!this.voice.with) return;
        const key = JSON.stringify(what ?? null), now = performance.now(), since = now - this.mine.at;
        if (key === this.mine.key ? !what || since < AGAIN : what && since < OFTEN) return;
        this.mine = { key, at: now };
        this.room.pass(null, { hold: what ?? null });
    }
    held(seat) { const o = this.hands.get(seat); return o && performance.now() - o.at < FORGOTTEN ? o.what : null; }
    show() {
        if (!this.switch) return;
        for (const [word, b] of this.words || []) b.classList.toggle('on', this.word(this.room.seat) === word);
        this.switch.textContent = this.voice.on ? 'Mic is on' : 'Mic is off';
        this.switch.classList.toggle('on', this.voice.on);
        this.switch.setAttribute('aria-pressed', String(this.voice.on));
    }
    close() { this.voice.close(); this.bar.remove(); }
}
