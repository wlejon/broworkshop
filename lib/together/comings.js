// comings.js — who has come to a table and who has gone, in words that stay long
// enough to be read, and whom one is waiting for.
//
//   const comings = new Comings({ goesOn: true });   // the computer goes on for whoever goes
//   side.append(comings.box);
//   comings.look(state.players, me, waits);          // as often as one likes
//
// A player is { on, computer, name, done }; `waits`: whether all that is missing is
// that everybody is done. With `without: (seat) => ...` whoever is ready is offered a
// button to go on without somebody who has not stirred for long (still.js).
import { isStill } from "./still.js";
const STAYS = 40000, MOST = 4;

/** 'Ann', 'Ann and Ben', 'Ann, Ben and Cid' */
export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export class Comings {
    /** `plays`: the computer also plays for whoever is away. */
    constructor({ goesOn = false, without = null, plays = false, now = () => performance.now() } = {}) {
        Object.assign(this, { goesOn, without, plays, now, offers: document.createElement('div'), offered: '', was: null, said: [], shown: '', box: document.createElement('div') });
        this.box.className = 'comings';
        this.box.setAttribute('aria-live', 'polite');
    }
    /** `done(p)`: whether p is ready, where that is another thing than `p.done`. */
    look(players, me, waits, done = (p) => p.done) {
        const here = players.map((p) => (p.on && !p.computer ? p.name || 'Somebody' : '')), before = this.was;
        this.was = here;
        // (Whoever has just come reads who is there; from then on, what changes.)
        const others = here.filter((n, i) => n && i !== me);
        if (!before) { if (others.length) this.tell(`${list(others)} ${others.length === 1 ? 'is' : 'are'} here`); }
        else here.forEach((name, i) => {
            if (name === before[i] || i === me) return;
            if (before[i]) this.tell(`${before[i]} has got up${this.goesOn && !name && players[i].on ? `: the computer goes on for them, as ${players[i].name}` : ''}`);
            if (name) this.tell(`${name} has sat down`);
        });
        const slow = waits && done(players[me]) ? here.filter((n, i) => n && i !== me && !players[i].away && !done(players[i])) : [], away = here.filter((n, i) => n && i !== me && players[i].away);
        this.offer(slow.length && this.without ? here.flatMap((n, i) => (n && i !== me && isStill(players[i]) && !done(players[i]) ? [[n, i]] : [])) : []);
        this.said = this.said.filter((o) => this.now() - o.at < STAYS);
        const lines = [...this.said.map((o) => o.text), away.length ? `${list(away)} ${away.length === 1 ? 'is' : 'are'} away: ${this.plays ? 'the computer plays for them' : 'we go on'} until they stir` : '', slow.length ? `Waiting for ${list(slow)}` : ''], all = lines.join('\n');
        if (all === this.shown) return;
        this.shown = all;
        this.box.replaceChildren(...lines.filter(Boolean).map((text, i, a) => { const p = document.createElement('p'); p.textContent = text; if (slow.length && i === a.length - 1) p.className = 'waits'; return p; }), ...(this.offers.firstChild ? [this.offers] : []));
    }
    /** A button for each who has not stirred. (The same ones as long as nothing changes, or a click would be lost.) */
    offer(still) {
        const key = JSON.stringify(still);
        if (key === this.offered) return;
        this.offered = key;
        this.offers.replaceChildren(...still.map(([name, seat]) => { const b = document.createElement('button'); b.className = 'without'; b.textContent = `Go on without ${name} until they are back`; b.addEventListener('click', () => this.without(seat)); return b; }));
        if (!this.offers.parentNode) this.box.append(this.offers);
    }
    tell(text) { this.said.push({ text, at: this.now() }); if (this.said.length > MOST) this.said.shift(); }
}
