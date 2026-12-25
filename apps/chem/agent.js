// apps/chem/agent.js: the open page as `chem`, for whoever drives it from outside (bro-ctl eval, a test). A person sees each thing
// done, and each change can be undone. README.md lists the calls.

import { Sketch } from '/lib/chem/index.js';

export function agentOf({ desk, tell, load, store, step, light, EXAMPLES }) {
    const atom = (n) => { if (!(Number.isInteger(n) && n >= 1 && n <= desk.sketch.size)) throw new Error(`There is no atom ${n}; there are ${desk.sketch.size}`); return n - 1; };
    const edit = (next, said) => { desk.draw(next, said); return desk.brief(); };
    return {
        examples: EXAMPLES,
        get state() { return desk.now; }, get sketch() { return desk.sketch; }, get molecule() { return desk.sketch.molecule; }, get busy() { return desk.busy; },
        /** Does what a sentence says; gives the reply, throws what is refused. */
        say: (sentence) => tell(sentence).text,
        ask: (question) => desk.answer(question),
        describe: () => desk.describe(),
        /** Draws a name, a SMILES, or a sketch as data ({ atoms: [{ x, y, el }], bonds: [{ a, b, order, wedge }] }). */
        draw: (what) => (typeof what === 'string' ? desk.take(what) : edit(Sketch.from(what), 'a drawing was put in')),
        /** The drawing as data, and its atoms by number from 1. */
        data: () => desk.sketch.toJSON(),
        setAtom: (n, change) => edit(desk.sketch.setAtom(atom(n), change), `atom ${n} was changed`),
        grow: (n, el = 'C', order = 1) => edit(desk.sketch.grow(atom(n), el, order), `an atom was put on atom ${n}`),
        bond: (a, b, change = {}) => { const s = desk.sketch, k = s.bondOf(atom(a), atom(b)); return edit(k < 0 ? s.join(a - 1, b - 1, change) : s.setBond(k, { ...change, turn: !!change.wedge && s.bonds[k].a !== a - 1 }), `the bond ${a}-${b} was changed`); },
        ring: (n, where, aromatic = false) => edit(desk.sketch.ring(n, where, aromatic), 'a ring was drawn'),
        remove: (n) => edit(desk.sketch.remove({ atoms: [atom(n)] }), `atom ${n} was taken away`),
        /** What is read off the structure (lib/chem's about()), what is wrong with the drawing, and the name and model once worked out. */
        facts: () => ({ ...desk.facts.about, faults: desk.facts.faults, ...desk.slow }),
        /** A spectrum as data, and shown: '1H', '13C', 'IR' or 'MS'. */
        spectrum: (kind) => { const r = desk.facts.spectrum(kind); if (r.error) throw new Error(r.error); desk.show(kind); return r.spectrum; },
        /** Sets atoms off by their numbers. */
        light: (...n) => light(n.map(atom)),
        /** Balances and counts: lib/chem's prepare(). */
        react: (text, given = {}, { at = 1 } = {}) => desk.react(text, given, at),
        /** By the ending; `what` is 'molecule', 'model', 'spectrum' or 'scheme'. */
        save: store, open: load,
        undo: () => step(-1), redo: () => step(1),
    };
}
