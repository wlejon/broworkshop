// comings.js — who has come to a table and who has gone, in words that stay long
// enough to be read, and whom one is waiting for.
//
//   const comings = new Comings({ goesOn: true });   // the computer goes on for whoever goes
//   side.append(comings.box);
//   comings.look(state.players, me, waits);          // as often as one likes
//
// A player is { on, computer, name, done }; `waits`: whether all that is missing is
// that everybody is done.
const STAYS = 40000, MOST = 4;

/** 'Ann', 'Ann and Ben', 'Ann, Ben and Cid' */
export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export class Comings {
    constructor({ goesOn = false, now = () => performance.now() } = {}) {
        Object.assign(this, { goesOn, now, was: null, said: [], shown: '', box: document.createElement('div') });
        this.box.className = 'comings';
        this.box.setAttribute('aria-live', 'polite');
    }
    look(players, me, waits) {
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
        const slow = waits && players[me].done ? here.filter((n, i) => n && i !== me && !players[i].done) : [];
        this.said = this.said.filter((o) => this.now() - o.at < STAYS);
        const lines = [...this.said.map((o) => o.text), slow.length ? `Waiting for ${list(slow)}` : ''], all = lines.join('\n');
        if (all === this.shown) return;
        this.shown = all;
        this.box.replaceChildren(...lines.filter(Boolean).map((text, i, a) => { const p = document.createElement('p'); p.textContent = text; if (slow.length && i === a.length - 1) p.className = 'waits'; return p; }));
    }
    tell(text) { this.said.push({ text, at: this.now() }); if (this.said.length > MOST) this.said.shift(); }
}
