// apps/house/desk.js: the house as it is, all it was before, and what each change made of it. Every change,
// said, dragged or by an agent, comes through here: it is made on a copy, kept to the rules and can be undone.

import { check, checkGarden, costOf, designAsync, Grounds, mend, mendAll, pullWall, refit } from '/lib/building/index.js';
import { heard } from '/lib/kit/plainly.js';
import { answer, EXAMPLES, understand } from './words.js';

/** The words a spelling is mended by. */
const KNOWN = [...EXAMPLES.none, ...EXAMPLES.change, ...EXAMPLES.garden, ...EXAMPLES.ask, 'bathroom garage pantry laundry utility toilet office dining window windows floors storeys square metres bedrooms couple family insulation brighter smaller larger wider remove timber brick'];

/** A house at one time; what is wrong with it and what it costs is worked out when it is asked for. */
class State {
    constructor(building, said, options) { Object.assign(this, { building, said, options }); }
    get checked() {
        if (this.had) return this.had;
        const { wheelchair } = this.options, found = check(this.building, { wheelchair }), grounds = Grounds.of(this.building), faults = grounds ? [...found.faults, ...checkGarden(grounds, { wheelchair })] : found.faults;
        return this.had = { ...found, faults, ok: !faults.length };
    }
    get cost() { return this.price ??= costOf(this.building); }
}

const f1 = (v) => v.toFixed(1), sameFault = (a, b) => a.rule === b.rule && a.id === b.id && a.room === b.room;
/** What a change made different, in short sentences. */
export function difference(before, after) {
    const out = [], old = new Map(before.building.rooms.map((r) => [r.id, r]));
    const rooms = after.building.rooms.filter((r) => old.has(r.id) && Math.abs(old.get(r.id).area - r.area) > 0.05).map((r) => `${r.name} ${f1(old.get(r.id).area)} → ${f1(r.area)} m²`);
    if (rooms.length) out.push(rooms.join(', '));
    const fresh = after.checked.faults.filter((f) => !before.checked.faults.some((g) => sameFault(f, g))), gone = before.checked.faults.filter((f) => !after.checked.faults.some((g) => sameFault(f, g)));
    for (const f of fresh) out.push(f.says);
    if (gone.length) out.push(gone.length === 1 ? `Mended: ${gone[0].says}` : `${gone.length} findings are mended.`);
    const by = after.cost.total - before.cost.total;
    if (Math.abs(by) >= 500) out.push(`It costs ${Math.round(Math.abs(by) / 100) * 100} EUR ${by > 0 ? 'more' : 'less'}.`);
    return out;
}

export class Desk {
    /** `tell(what, desk)` is called with 'state', 'busy' or 'plans' when that has changed. */
    constructor(tell = () => {}) { Object.assign(this, { tell, states: [], at: -1, options: { people: 4, wheelchair: false }, plans: null, seed: 1, busy: false, stop: null }); }
    get now() { return this.states[this.at] || { building: null, said: '', options: this.options, checked: { ok: true, faults: [], all: [], heat: null }, cost: { total: 0, perArea: 0, rows: [] } }; }
    get building() { return this.now.building; }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }

    /** Makes a building the one there is; what was undone before is gone. Gives what is different. */
    take(building, said, options = this.options) {
        const before = this.states[this.at];
        this.options = options;
        this.states.splice(this.at + 1);
        this.states.push(new State(building, said, options));
        this.at = this.states.length - 1;
        this.tell('state', this);
        return before && before.building.name === building.name ? difference(before, this.now) : [];
    }
    step(by) {
        const to = this.at + by;
        this.giveUp();
        if (to < 0 || to >= this.states.length) return false;
        this.at = to;
        this.options = this.now.options;
        this.tell('state', this);
        return true;
    }

    /** Changes a copy of the house by `act(copy, options)`, sets furniture and doors to rights, and takes it. Gives { said, more }. */
    change(act, said = 'changed') {
        if (!this.building) throw new Error('There is no house yet');
        if (this.busy) throw new Error('Plans are still being looked for: wait for them, or undo');
        const before = this.building, copy = before.clone(), done = act(copy, this.options) || {};
        let building = done.building || copy, words = done.said || said;
        if (done.wall) {
            const pull = pullWall(copy, done.wall).to(done.by);
            if (!pull.by) throw new Error(`The wall stays: ${pull.stopped || 'it is not to be moved'}`);
            building = pull.building;
            if (pull.stopped) words = `${words}, but only ${Math.abs(pull.by).toFixed(2)} m: ${pull.stopped}`;
        }
        // A copy may be of several steps: only what differs is furnished.
        const missing = refit(building, before, this.options), more = this.take(building, words);
        return { said: words, more: [...more, ...missing.map((m) => `There is no place for ${m.what} (${m.room}).`)] };
    }

    /** Looks for plans for a brief: the best becomes the house, all of them are in `plans`. */
    async design(brief, { seed = 1, effort = 1 } = {}) {
        this.giveUp();
        const stop = this.stop = new AbortController();
        this.busy = true;
        this.tell('busy', this);
        try {
            const found = await designAsync(brief, { seed, effort, signal: stop.signal });
            if (this.stop !== stop) return null;
            this.seed = seed;
            this.plans = { ...found, given: brief, chosen: 0 };
            this.tell('plans', this);
            this.pick(0);
            return found;
        } catch (e) { if (stop.signal.aborted) return null; throw e; } finally { if (this.stop === stop) { this.stop = null; this.busy = false; this.tell('busy', this); } }
    }
    giveUp() { if (this.stop) { this.stop.abort(); this.stop = null; this.busy = false; this.tell('busy', this); } }
    /** Takes one of the plans found. */
    pick(i) {
        const p = this.plans && this.plans.options[i];
        if (!p) throw new Error(`There is no plan ${i + 1}`);
        this.plans.chosen = i;
        this.take(p.building.clone(), `plan ${'ABCDEFGH'[i]} of "${this.plans.brief.text || this.plans.given}"`, { people: this.plans.brief.people, wheelchair: !!this.plans.brief.wheelchair });
        this.tell('plans', this);
    }

    /** Mends one finding, or as many as can be. */
    mend(fault = null) {
        const before = this.now;
        if (this.busy) throw new Error('Plans are still being looked for: wait for them, or undo');
        // What is wrong in the garden is told, not mended.
        const known = before.checked.faults.filter((f) => !f.garden);
        if (!before.building || !known.length) return { said: `there is nothing to mend${before.checked.ok ? '' : ' in the house; the garden is yours to change'}`, more: [] };
        const options = { people: this.options.people, wheelchair: this.options.wheelchair }, one = fault && mend(before.building, fault, options);
        const { building, said } = !fault ? mendAll(before.building, options) : { building: one && one.building, said: one ? [one.said] : [] };
        if (!said.length) throw new Error(fault ? `Nothing I tried mends it. ${fault.remedy}` : 'Nothing I tried mends what is left');
        const words = [...new Set(said)].join('; '), more = this.take(building, words);
        return { said: words, more };
    }

    /** Does what a sentence says. A Promise of the reply. */
    async say(sentence) {
        const offer = this.offer;
        this.offer = null;
        if (offer && /^(?:yes|yes please|ok|okay|sure|do it|do that|go ahead)[.! ]*$/i.test(sentence.trim())) return this.heeds(offer);
        try {
            const before = this.building && this.building.rooms.map((r) => r.id), { got, took, text } = heard(sentence, (t) => this.heeds(t), { known: () => [...KNOWN, ...(this.building ? this.building.rooms.map((r) => r.name) : [])] }), reply = await got;
            // The room that was named, or came to be, is "it" from now on.
            const rooms = this.building ? this.building.rooms.filter((r) => r.name) : [], fresh = before && rooms.length === before.length + 1 && rooms.find((r) => !before.includes(r.id)), low = text.toLowerCase(), named = fresh || rooms.slice().sort((a, b) => b.name.length - a.name.length).find((r) => low.includes(r.name.toLowerCase()));
            if (named) this.topic = named.name; else if (/\bhouse\b|\bcost|\broof\b/.test(low)) this.topic = '';
            return took ? `${took} ${reply}` : reply;
        } catch (e) { this.offer = e.offer || null; throw e; }
    }
    /** Does one sentence, politeness and spelling aside. */
    heeds(sentence) {
        const topic = this.building && this.building.rooms.some((r) => r.name === this.topic) ? this.topic : '', u = understand(sentence, this.building, topic), told = ({ said, more }) => [`${said[0].toUpperCase()}${said.slice(1)}.`, ...more].join('\n');
        switch (u.kind) {
            case 'undo': return this.step(-1) ? `Back to: ${this.now.said}.` : 'There is nothing to undo.';
            case 'redo': return this.step(1) ? `Again: ${this.now.said}.` : 'There is nothing to do again.';
            case 'ask': return answer(u.question, this.now);
            case 'mend': return told(this.mend());
            case 'people': { const options = { ...this.options, ...(u.people ? { people: u.people } : {}), ...(u.wheelchair !== undefined ? { wheelchair: u.wheelchair } : {}) }, b = this.building.clone(), more = this.furnished(b, options); return told({ said: `it is for ${options.people} people${options.wheelchair ? ', one in a wheelchair' : ''}`, more: [...this.take(b, `for ${options.people} people`, options), ...more] }); }
            case 'more': case 'design': {
                const again = u.kind === 'more', brief = again ? this.plans && this.plans.given : u.brief;
                if (!brief) throw new Error('Other plans are for a house that was asked for in words; say what it is to be');
                return this.design(brief, { seed: again ? this.seed + 1 : 1 }).then((found) => (found ? [`${found.options.length} plans; this is ${found.options[0].building.name.split(', ').pop()}.`, ...found.notes].join('\n').replace(/\bm2\b/g, 'm²') : 'Given up.'));
            }
            default: return told(this.change(u.act));
        }
    }
    furnished(b, options) { const blank = b.clone(); for (const s of blank.storeys) s.rooms = []; return refit(b, blank.touch(), options).map((m) => `There is no place for ${m.what} (${m.room}).`); }
    ask(question) { return answer(question, this.now); }
}
