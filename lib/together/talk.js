// talk.js — how people at a table reach one another: a microphone to switch on, a few
// words for those who have none, and a finger to point with. No game needs any of it.
//
//   const talk = new Talk(room, { onpoint: (seat, what) => {}, note: (words) => {}, change: () => {}, how: 'Right click points' });
//   side.append(talk.bar);                // the buttons; empty where nobody else can be
//   talk.point({ id: 12 });               // the others get it in their onpoint
//   talk.word(seat)                       // 'wait', 'go', 'good', 'cannot' or '' : what somebody last said, for a while
//   talk.voice.speaks(seat), .place(...)  // voice.js
import { Voice } from './voice.js';

const STAYS = 6000;
export const WORDS = { wait: 'Wait', go: 'Go on', good: 'Well done', cannot: 'I can\u2019t', back: 'Take that back' };

export class Talk {
    constructor(room, { onpoint = () => {}, note = () => {}, change = () => {}, how = '' } = {}) {
        Object.assign(this, { room, change, said: new Map(), bar: document.createElement('div') });
        this.voice = new Voice(room, { change: () => { this.show(); change(); }, trouble: note });
        this.bar.className = 'talk';
        if (!this.voice.with) return;
        const voiced = room.onpass;
        room.onpass = (seat, m) => {
            voiced(seat, m);
            if (m && WORDS[m.word]) this.say(seat, m.word);
            if (m && m.point) onpoint(seat, m.point);
        };
        const button = (text, press) => { const b = document.createElement('button'); b.textContent = text; b.onclick = press; this.bar.append(b); return b; };
        this.switch = button('', () => { if (!this.busy) { this.busy = true; this.voice.setMic(!this.voice.on).finally(() => { this.busy = false; this.show(); }); this.show(); } });
        for (const [word, text] of Object.entries(WORDS)) button(text, () => { room.pass(null, { word }); this.say(room.seat, word); });
        // (How one points, in the words of the game.)
        if (how) { const p = document.createElement('p'); p.className = 'how'; p.textContent = how; this.bar.append(p); }
        this.show();
    }
    say(seat, word) {
        const o = { word };
        this.said.set(seat, o);
        setTimeout(() => { if (this.said.get(seat) === o) { this.said.delete(seat); this.change(); } }, STAYS);
        this.change();
    }
    word(seat) { return (this.said.get(seat) || { word: '' }).word; }
    point(what) { if (this.voice.with) this.room.pass(null, { point: what }); }
    show() {
        if (!this.switch) return;
        this.switch.textContent = this.voice.on ? 'Mic is on' : 'Mic is off';
        this.switch.classList.toggle('on', this.voice.on);
        this.switch.setAttribute('aria-pressed', String(this.voice.on));
    }
    close() { this.voice.close(); this.bar.remove(); }
}
