// apps/strength/agent.js: the open page as `strength`, for whoever drives it from outside (bro-ctl eval, a test). A person sees
// each thing done, and each change can be undone. README.md lists the calls.

import { sourceOf } from './shapes.js';
import * as say from './tell.js';

/** The solids of what other libraries give: a CadSolid or part, a list, { name: solid }, an Enclosure or a Machine. */
function solidsIn(thing, name = 'part') {
    if (thing && thing.solid && typeof thing.solid.faces === 'function') return [{ name: thing.name || name, solid: thing.solid }];
    if (thing && typeof thing.faces === 'function') return [{ name, solid: thing }];
    if (thing && Array.isArray(thing.pieces)) return thing.pieces.map((p) => ({ name: p.name, solid: p.solid }));
    if (thing && typeof thing.placed === 'function') return thing.placed().map((p) => ({ name: p.name, solid: p.solid }));
    if (Array.isArray(thing)) return thing.flatMap((t, i) => solidsIn(t, `${name} ${i + 1}`));
    if (thing && typeof thing === 'object') { const all = Object.entries(thing).filter(([, t]) => t && (typeof t.faces === 'function' || t.solid)).flatMap(([n, t]) => solidsIn(t, n)); if (all.length) return all; }
    throw new Error('A solid of bro.cad is wanted, or a list of them, { name: solid }, an enclosure or a machine');
}

export function agentOf({ desk, view, look, tell, turn, show, facts, put, load, sample, store, picture, step, first, EXAMPLES, SAMPLES }) {
    const standing = () => { if (!desk.now) throw new Error('There is no part yet: strength.say("a shelf bracket for 20 kg, 3 mm steel") or strength.open(path)'); return desk.now; };
    /** Faces by their numbers, labels, bro.cad names, or a function of a face. */
    const facesBy = (pick) => {
        const { faces } = standing().view, list = [].concat(pick).flatMap((p) => faces.filter((f) => (typeof p === 'function' ? p(f) : typeof p === 'number' ? f.id === p : f.label === p || f.tags.includes(p))));
        if (!list.length) throw new Error(`No face is picked by ${JSON.stringify(pick)}; there are ${faces.map((f) => `${f.id}: ${f.label}`).slice(0, 30).join('; ')}`);
        return [...new Set(list)];
    };
    const result = (f) => { if (!f) throw new Error(document.querySelector('#log .bad')?.textContent || desk.missing()); return f; };
    return {
        examples: EXAMPLES, samples: Object.keys(SAMPLES),
        get state() { return desk.now; }, get study() { return desk.now && desk.now.study; }, get busy() { return desk.busy; }, get faces() { return standing().view.faces; },
        /** Any sentence that a person may write; gives the reply. */
        say: (sentence) => tell(sentence),
        open: load, sample: (id) => { if (!SAMPLES[id]) throw new Error(`There is no example "${id}"; there are ${Object.keys(SAMPLES).join(', ')}`); return sample(id); },
        /** Takes solids made in this page: of bro.cad, lib/mechanism, lib/enclosure. Gives their names; choose(i) takes another. */
        take: async (thing, { name = 'part', material, target } = {}) => {
            const parts = solidsIn(thing, name).map((p) => ({ name: p.name, source: sourceOf(p.solid) }));
            desk.choices = parts.length > 1 ? { of: name, parts } : null;
            await desk.open(parts[0].source, { name: parts[0].name, material });
            if (target) desk.change({ target }, `it is to hold ${target} times over`);
            await first(desk.now.name);
            return parts.map((p) => p.name);
        },
        choose: async (i) => { await desk.choose(i); await first(desk.now.name); return desk.now.name; },
        /** hold(['screw']); rest(3); load('bracket:side:shelf', { force: [0, 0, -400] } | { pressure } | { torque, axis }); free(3). In N, N/mm2, N mm. Gives the study, or null while something is missing. */
        hold: (pick) => put(facesBy(pick), 'hold'), rest: (pick) => put(facesBy(pick), 'rest'), free: (pick) => put(facesBy(pick), 'free'), load: (pick, what) => put(facesBy(pick), what),
        /** Sets any of { material, target, holds, loads } at once. */
        set: async (what, said = 'changed by an agent') => { standing(); desk.change(what, said); return desk.ready ? result(await desk.study()) : null; },
        settle: () => { standing(); return desk.settle(); }, frequencies: async () => { const r = await desk.ring(); return r.modes.filter((m) => !m.rigid).map((m) => m.frequency); },
        makeHold: (amount) => tell(amount ? `make it hold ${amount}` : 'make it hold'), makeLighter: () => tell('make it lighter'),
        describe: async () => (desk.now ? (await desk.answer(desk.ready ? 'all' : 'how')).text : 'There is no part yet.'),
        /**
         * Writes what is seen as a PNG and says what it is. `show`: 'part', 'stress', 'movement', 'ring' or 'buckle';
         * `from`: 'iso', 'front', 'right', 'top' or { yaw, pitch }; `by`: how many times as far it is bent; `which`: a mode.
         */
        view: async (path, { show: mode, from, by, which, width, settle } = {}) => {
            const s = standing();
            if (mode && mode !== 'part' && mode !== 'ring') await desk.study();
            if (mode === 'ring') await desk.ring();
            if (mode === 'buckle' && !s.study.buckle) throw new Error(say.buckling(s.study));
            if (which !== undefined) { if (!s.ring || !s.ring.modes[which]) throw new Error('There is no such mode; strength.view(path, { show: \'ring\', which: 0 })'); look.which = which; }
            if (mode) turn(mode);
            if (by) { look.stretch = by; show(); }
            if (from) view.look(from);
            facts();
            if (view.playing) { view.playing = null; view.bend(1); }
            if (path) picture(path, { width, settle });
            return `${say.cap(s.name)}, ${{ part: 'as it stands', stress: 'coloured by stress', movement: 'coloured by movement', ring: 'as it swings', buckle: 'as it buckles' }[look.mode]}. ${document.getElementById('under').hidden ? '' : `${document.getElementById('bent').textContent}.`}${path ? ` In ${path}` : ''}`;
        },
        report: (path) => store(path), save: store, undo: () => step(-1), redo: () => step(1), stop: () => desk.giveUp(),
    };
}
