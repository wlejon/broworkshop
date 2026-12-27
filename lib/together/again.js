// again.js — people at a table ask for a new game, each with `p.next`: when one begins.
// While a game is on it is never thrown away behind somebody's back: everybody at the
// table has to want another at the same time, whoever is away as well, and a wish is
// over when the bell rings, when somebody comes or goes, or when it is said once more.
// After the end of a game only those are asked who are there.
//
// In a game's step:
//
//   fade(state, people, state.over ? '' : state.bell);   // before the commands
//   ... p.next = wish(p, state.over, [partners, ...]);     // where p asks for one
//   if (agreed(people, state.over)) begin(...);            // after them

/** Ends the wishes of an earlier moment. `moment`: anything that is another with every bell. */
export function fade(state, people, moment) {
    const now = JSON.stringify([moment, people.map((p) => p.i)]);
    if (state.wishedAt !== undefined && state.wishedAt !== now) for (const p of people) p.next = null;
    state.wishedAt = now;
}
/** What p wants after having said `what`: said while a game is on by somebody who has said so already, nothing any more. */
export const wish = (p, over, what) => (p.next && !over ? null : what);
/**
 * For a page: who wants what, and how it goes on. `first`: whoever asked first; `me`: this person; `waits`: the names of those
 * who have not asked, as words; `what`: "a new run"; `menu`: what the button on the first page says.
 */
export const wishes = (first, me, waits, over, what, menu) => (!first ? '' : `${first.i === me.i ? 'You want' : first.name + ' wants'} ${what}. ` + (me.next ? `Waiting for ${waits}` : over ? 'It begins when all of you have pressed for one' : `If you want it too: Menu, then \u201c${menu}\u201d. At the bell it is forgotten`));
export function agreed(people, over) {
    const asked = over ? people.filter((p) => !p.away) : people;
    return asked.length > 0 && asked.every((p) => p.next);
}
