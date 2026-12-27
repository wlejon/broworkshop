// again.js — people at a table ask for a new game, each with `p.next`: when one begins.
// While a game is on it is never thrown away behind somebody's back: everybody at the
// table has to want another, whoever is away as well. Whoever is asked says yes, no, or
// "after this one"; and as long as nothing is said, the wish waits for the end of this one.
// It is over when somebody comes or goes meanwhile, also after the end of a game, or when
// it is said once more. After the end only those are asked who are there.
//
// In a game's step (`state` has `led`, the seat that asked first, and `frame`):
//
//   fade(state, people, over);                             // before the commands
//   ask(state, people, p, over, [partners, ...]);          // where p asks for one
//   answer(state, people, p, how);                         // where p answers: YES, AFTER or NO
//   if (agreed(people, over)) begin(..., firstOf(state, people).next);   // after them
//
// On the page: `new Asking((how) => ...)`, its `box` where it can be seen, and `look` as often as one likes.
import { list } from "./comings.js";

export const YES = 0, AFTER = 1, NO = 2;

const forget = (people) => { for (const p of people) { p.next = null; p.after = false; } };
/** Whoever asked first, of those who still want one. */
export const firstOf = (state, people) => { const want = people.filter((p) => p.next); return want.find((p) => p.i === state.led) || want[0] || null; };
/** Ends the wishes when others are at the table than those who were asked. */
export function fade(state, people, over) {
    const now = JSON.stringify(people.map((p) => p.i));
    if (state.wishedAt !== undefined && state.wishedAt !== now) forget(people);
    state.wishedAt = now;
}
/** p asks for a new game as `what`; while one is on, somebody who has asked already takes it back. */
export function ask(state, people, p, over, what) {
    if (!people.some((o) => o !== p && o.next)) state.led = p.i;
    p.next = p.next && !over ? null : what;
    p.after = false; state.refused = null;
}
export function answer(state, people, p, how) {
    const first = firstOf(state, people);
    if (!first || first === p) return;
    if (how === YES) { p.next = first.next; p.after = false; }
    else if (how === AFTER) { p.next = null; p.after = true; }
    else if (how === NO) { state.refused = { by: p.i, at: state.frame }; forget(people); }
}
export function agreed(people, over) {
    const asked = over ? people.filter((p) => !p.away) : people;
    return asked.length > 0 && asked.every((p) => p.next);
}

/**
 * For the page after the end: who wants what, and how it goes on. `me`: this person; `waits`: the names of those
 * who have not asked, as words; `what`: "a new run".
 */
export const wishes = (first, me, waits, what) => (!first ? '' : `${first.i === me.i ? 'You want' : first.name + ' wants'} ${what}. ${me.next ? `Waiting for ${waits}` : 'It begins when all of you have pressed for one'}`);

/** How long a no is shown, in frames. */
const SHOWN = 1800;
/** While a game is on: the wish of somebody, on everybody's screen until it is answered. */
export class Asking {
    constructor(tell) { this.tell = tell; this.shown = ''; this.box = document.createElement('div'); this.box.className = 'asking'; this.box.setAttribute('aria-live', 'polite'); }
    /** `over`: whether this person's game is over (the page after it says who wants another); `what(wish)`: "a new night, all together"; `done(p)`: whether p's own game is over. */
    look(state, people, me, over, what, done = () => false) {
        const first = over ? null : firstOf(state, people), no = state.refused;
        let text = '', says = [];
        if (first) {
            const it = what(first.next), later = people.filter((p) => p.after && p !== me).map((p) => p.name), open = people.filter((p) => !p.next && !p.after).map((p) => p.name);
            if (me.next) text = `You want ${it}.${later.length ? ` ${list(later)}: after this one.` : ''}${open.length ? ` Waiting for an answer of ${list(open)}` : ''}`;
            else if (done(first)) text = `${first.name} has finished, and wants ${it} once you have too`;
            else if (me.after) { text = `After this one: ${it}, as ${first.name} wants`; says = [[YES, 'Begin it now']]; }
            else { text = `${first.name} wants ${it}. If you say nothing, it waits until this one is over`; says = [[YES, 'Yes, now'], [AFTER, 'After this one'], [NO, 'No']]; }
        } else if (no && !over && state.frame - no.at < SHOWN && no.by !== me.i) text = `${people.find((p) => p.i === no.by)?.name || 'Somebody'} would rather go on with this one`;
        const now = JSON.stringify([text, says]);
        if (now === this.shown) return;
        this.shown = now;
        const p = document.createElement('p'); p.textContent = text;
        this.box.replaceChildren(...(text ? [p] : []), ...says.map(([how, label]) => { const b = document.createElement('button'); b.className = 'without'; b.textContent = label; b.addEventListener('click', () => this.tell(how)); return b; }));
    }
}
