// talk.js — how people at a table reach one another: a microphone to switch on, two
// words for those who have none, and a finger to point with. No game needs any of it.
//
//   const talk = new Talk(room, { onpoint: (seat, what) => {}, note: (words) => {}, change: () => {} });
//   side.append(talk.bar);                // the buttons; empty where nobody else can be
//   talk.point({ id: 12 });               // the others get it in their onpoint
//   talk.word(seat)                       // 'wait', 'go' or '' : what somebody last said, for a while
//   talk.voice.speaks(seat), .place(...)  // voice.js
import { Voice } from './voice.js';

const STAYS = 6000;
export const WORDS = { wait: 'Wait', go: 'Go on' };

export class Talk {
    constructor(room, { onpoint = () => {}, note = () => {}, change = () => {} } = {}) {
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
        this.switch.textContent = this.voice.on ? 'Voice on' : 'Voice off';
        this.switch.classList.toggle('on', this.voice.on);
        this.switch.setAttribute('aria-pressed', String(this.voice.on));
    }
    close() { this.voice.close(); this.bar.remove(); }
}
