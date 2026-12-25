// apps/robot/desk.js: the robot, what stands round it and what was done, as states one can go back through. Tasks are
// worked out in a Worker; what is done by hand is held against what stands there at once.
//
// A state is { robot, arm, things, q, held } (`held`: the name of what is in the hand, or nothing), { robot, arms, things, q } (two arms, their joints in one list) or { robot, cart, floor, at, thought, start, map }, with `said`: what made it.

import { inverseDynamics } from '/lib/robot/index.js';
import { placeOf, say, sayPlace } from '/lib/robot/common.js';
import { Building } from '/lib/building/index.js';
import { bungalow, cabin } from '/lib/building/examples/houses.js';
import { floorOf } from '/lib/robot/examples/mapper.js';
import { facing } from '/lib/robot/examples/pair.js';
import { answer } from './asks.js';
import { dropped, heldBy, inWay, onto, roomOf, touching } from './cell.js';
import { pairThings } from './pair.js';
import { armOf, choose, plainArm, ROBOTS } from './robots.js';
import { readScene } from './scene.js';
import { Take } from './take.js';
import { handTo, plainMap } from './work.js';
import { topicOf, understand } from './words.js';

export const FLOORS = { cabin, bungalow };

export class Desk {
    /** `tell(what)` is called with 'state', 'live' (by hand, in between), 'take', 'busy' or 'frame'. */
    constructor(tell = () => {}) { Object.assign(this, { tell, states: [], at: -1, live: null, take: null, last: null, busy: false, frame: null, worker: null, id: 0, waits: null, room_: null, docs: 0, topic: [], took: '' }); }
    get now() { const s = this.states[this.at]; return this.live ? { ...s, ...this.live } : s || null; }
    /** The arm among its things, to hold a stand against. */
    get room() { const { arm, things } = this.now; if (!this.room_ || this.room_.arm !== arm || this.room_.things !== things) this.room_ = { arm, things, room: roomOf(this.now) }; return this.room_.room; }

    push(state, said) {
        this.live = null;
        // What was taken away is in no hand.
        if (state.held && !state.things.some((t) => t.name === state.held)) state = { ...state, held: null };
        this.states.splice(this.at + 1); this.states.push({ ...state, said }); this.at = this.states.length - 1; this.tell('state');
    }
    /** Another scene, which has a file of its own. */
    begin(state, said) { this.giveUp(); this.take = this.last = null; this.topic = []; this.push({ ...state, doc: ++this.docs }, said); }
    get canUndo() { return this.at > 0; }
    get canRedo() { return this.at < this.states.length - 1; }
    step(by) { const to = this.at + by; if (to < 0 || to >= this.states.length) return false; this.giveUp(); this.live = this.take = null; this.at = to; this.tell('state'); return true; }

    // ---- Which robot ----

    choose(name) {
        const known = ROBOTS[name];
        if (!known) throw new Error(`There is no robot "${name}"; there are ${Object.keys(ROBOTS).join(', ')}`);
        if (known.cart) this.floor('cabin', cabin()); else if (known.pair) { const arms = facing(); this.begin({ robot: name, arms, things: pairThings(), q: arms.flatMap((a) => a.home) }, `the ${name} were chosen`); } else this.begin({ robot: name, ...this.standing(choose(name)) }, `the ${name} was chosen`);
    }
    standing({ arm, things }) { return { arm, things, q: arm.home.slice() }; }
    openArm(text, name) { const a = armOf(text); this.begin({ robot: a.arm.name, ...this.standing(a) }, `${name || a.arm.name} was opened`); return a.arm; }
    /** Sets the cart down in a house. */
    floor(name, building, source = building.toJSON ? building.toJSON() : building) { this.begin(this.floored(name, building, source), `the cart stands in the ${name}`); }
    floored(name, building, source) {
        const world = floorOf(building), rooms = building.plan(0).rooms.map((r) => ({ name: r.name || 'a room', ring: r.ring.map((p) => p.slice(0, 2)) })), cart = { radius: 0.16, track: 0.24 };
        // Where most of the floor is open about it.
        let best = -1;
        world.distances().forEach((d, c) => { if (world.odds[c] < 0 && (best < 0 || d > world.off[best] + 1e-6)) best = c; });
        if (best < 0) throw new Error(`${name} has no floor to stand on`);
        const at = [...world.place(best), 0.6];
        return { robot: 'cart', cart, floor: { name, world, rooms, source }, at, thought: at, start: at, map: null };
    }
    /** A scene that was saved (scene.js). */
    openScene(text, name) { this.begin(readScene(text, name, (n, b, source) => this.floored(n, b, source)), `${name} was opened`); }
    openHouse(json, name) { const b = Building.from(json); if (!b.storeys.length) throw new Error(`${name} holds no house`); this.floor(name, b, json); }

    // ---- Tasks ----

    /** Does what a sentence says and gives the reply; throws what was not understood or cannot be begun. */
    async say(sentence) {
        const before = this.shown, task = understand(sentence, before, Object.keys(ROBOTS), this.topic);
        // What was named or handled last is what "it" means next.
        this.took = task.took || '';
        const about = topicOf(task, before);
        if (about.length) this.topic = about;
        if (task.do === 'undo' || task.do === 'redo') { const by = task.do === 'undo' ? -1 : 1, said = this.now.said; if (!this.step(by)) throw new Error(by < 0 ? 'There is nothing to undo' : 'There is nothing to do again'); return by < 0 ? `Undone: ${said}.` : `Done again: ${this.now.said}.`; }
        if (task.do === 'robot') { this.choose(task.name); return this.describe(); }
        if (task.do === 'ask') return this.answer(task.text || sentence);
        if (task.do === 'play') { if (!this.take) throw new Error('Nothing was done yet that could be played'); this.play(true, 0); return 'It plays it once more.'; }
        if (task.do === 'stop') { if (this.busy) { this.giveUp(); return 'Given up.'; } if (this.take) this.play(false); return 'It stands still.'; }
        if (task.do === 'change') { const { said, ...parts } = task.act(before), new_ = parts.things && parts.things.filter((t) => !before.things.some((o) => o.name === t.name)).map((t) => t.name); if (new_ && new_.length) this.topic = new_; this.giveUp(); this.take = null; this.push({ ...before, ...parts }, said); return `${said[0].toUpperCase()}${said.slice(1)}.`; }
        const take = await this.run(task, sentence);
        return take.text;
    }
    /** Where the next task begins: the state, or the arm where a motion was halted. One that still plays counts as done. */
    get shown() { return this.take && this.take.playing ? this.now : this.seen; }
    /** What is seen: the state, or the arm in the midst of a motion that carries nothing. */
    get seen() { const s = this.now, { take } = this; if (!s || !take || take.asked || take.ended || take.kind !== 'arm' || take.carries.length) return s; return { ...s, q: take.joints() }; }
    /** Starts the Worker, which takes a while the first time: before the first task, and after one was given up. */
    hire() {
        if (this.worker) return;
        this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }) => this.heard(data);
        this.worker.onerror = (e) => { if (this.waits) this.heard({ id: this.waits.id, error: e.message || 'the Worker failed' }); };
    }
    /** Works a task out and plays it; its end is the new state unless it was only asked for, or cannot be. */
    async run(task, said = 'a task') {
        this.giveUp();
        const s = this.shown, id = ++this.id;
        this.hire();
        this.busy = true; this.frame = null; this.tell('busy');
        const data = await new Promise((resolve, reject) => {
            this.waits = { id, resolve, reject };
            this.worker.postMessage({ id, task, ...(s.arms ? { arms: s.arms.map(plainArm), things: s.things } : s.arm ? { arm: plainArm(s.arm), things: s.things, q: s.q, held: s.held || null } : { cart: s.cart, world: plainMap(s.floor.world), rooms: s.floor.rooms, map: s.map, at: s.at, thought: s.thought, start: s.start }) });
        });
        this.last = { text: data.text, ok: data.ok, stops: data.stops, margin: data.margin, most: data.most ?? null, nearest: data.nearest || null, took: data.duration || 0, moves: !!data.count };
        if (!data.count) { if (this.take && (this.take.ended || this.take.asked)) this.take = null; this.tell('take'); return { ...data }; }
        const take = new Take(data, { arm: s.arm || null, arms: s.arms || null, before: s.things || [], asked: !!task.ask });
        take.playing = true;
        // What is only just not allowed is shown as it would be, and changes nothing; a map that is right as far as it goes is kept.
        if (!task.ask && (data.ok || data.keep)) { this.take = null; this.push({ ...s, ...data.end }, said); } else take.asked = true;
        this.take = take; this.tell('take');
        return take;
    }
    heard({ id, take, frame, error }) {
        const w = this.waits;
        if (!w || w.id !== id) return;
        if (frame) { this.frame = frame; this.tell('frame'); return; }
        this.waits = null; this.busy = false; this.frame = null; this.tell('busy');
        if (error) w.reject(new Error(error)); else w.resolve(take);
    }
    /** Gives up what is still being worked out. */
    giveUp() {
        if (!this.waits) return;
        const w = this.waits;
        this.worker.terminate(); this.worker = null; this.waits = null; this.busy = false; this.frame = null;
        this.hire();
        this.tell('busy');
        w.reject(new Error('Given up, as something else was wanted'));
    }
    play(on, t) { const { take } = this; if (!take) return; if (t !== undefined) take.t = Math.max(0, Math.min(take.duration, t)); else if (on && take.ended) take.t = 0; take.playing = on; this.tell('take'); }

    // ---- By hand ----

    /** Begins: the motion that is shown is put away, the arm staying where it is seen. */
    grasp() { this.giveUp(); const s = this.seen; if (this.take) { this.take = null; this.live = s === this.now ? null : { q: s.q }; this.tell('take'); } }
    /** Moves the joints towards `want` as far as nothing is touched; says what stops it, or null. */
    toward(want) {
        const { arm, q } = this.now, room = this.room, to = want.map((v, i) => Math.max(arm.joints[i].low, Math.min(arm.joints[i].high, v))), here = room.clearance(q, { upTo: 0.05 });
        let next = to, stops = null;
        // One that touches already may be moved out of it.
        if (here.left > 0) { const r = room.between(q, to, { margin: Math.min(0.001, here.left / 2) }); if (!r.ok) { next = q.map((v, i) => v + r.reached * (to[i] - v)); stops = `${r.hit[0]} is stopped by ${r.hit[1]}`; } }
        // What is in the hand goes along, and stays upright.
        const h = heldBy(this.now), along = h && h.at(next);
        if (h && !along) return `${h.thing.name[0].toUpperCase()}${h.thing.name.slice(1)} would tilt in the hand; put it down first`;
        this.live = { ...this.live, q: next, ...(h ? { things: this.now.things.map((t, k) => (k === h.i ? along : t)) } : {}) }; this.tell('live');
        return stops;
    }
    joint(i, v) { return this.toward(this.now.q.map((x, k) => (k === i ? v : x))); }
    /** The hand towards a pose; says what holds it, or null. */
    hand(want) { const r = handTo(this.now.arm, this.now.q, want); return this.toward(r.q) || r.stops; }
    /** Whether a thing would stand in the arm or the arms. */
    touches(t) { return touching(this.now, t); }
    /** A thing set down elsewhere; says why it stays, or null. */
    shift(i, xy) {
        const { things } = this.now, t = things[i], above = onto(things, i)[0];
        if (!t.loose) return `The ${t.name} stays where it is`;
        if (t.name === this.now.held) return `${t.name[0].toUpperCase()}${t.name.slice(1)} is in the hand; say where to put it`;
        if (above) return `${above.name} stands on ${t.name}`;
        const d = dropped(things, t, xy);
        if (!d) return 'There is no table there';
        const next = { ...t, at: d.at }, hit = inWay(things, next, { skip: [d.on.name] });
        if (hit) return `The ${hit.name} is in the way`;
        const list = things.map((o, k) => (k === i ? next : o));
        if (this.touches(next)) return 'The arm is in the way';
        this.live = { ...this.live, things: list }; this.tell('live');
        return null;
    }
    /** The cart set down elsewhere, and told so. */
    setCart([x, y], heading = this.now.at[2]) {
        const { floor, cart } = this.now, [d] = floor.world.offAt(x, y);
        if (floor.world.kind([x, y]) !== 'open' || d < cart.radius + 0.01) return 'There is no room for the cart';
        this.live = { ...this.live, at: [x, y, heading], thought: [x, y, heading], start: [x, y, heading] }; this.tell('live');
        return null;
    }
    /** Ends what was done by hand: a state of its own. */
    settle(said) { if (this.live) this.push(this.now, said); }

    // ---- Questions ----

    describe() {
        const s = this.now, stand = s.things && s.things.map((t) => `${t.name} at ${sayPlace(t.at)}${t.loose ? `, ${say(t.mass)} kg` : ''}`).join('; ');
        if (s.arms) return `Two six-axis arms face each other, ${s.arms.map((a) => `${a.name} at ${sayPlace(placeOf(a.base))}`).join(' and ')}. They share out what is to be carried and work at the same time. Between them stand ${stand}.`;
        if (s.arm) return `${s.arm.describe()} About it stand ${stand}.`;
        return `The cart, ${say(200 * s.cart.radius)} cm wide, stands in the ${s.floor.name} at ${sayPlace(s.at.slice(0, 2))}. ${s.map ? 'It has a map of the floor.' : 'It knows nothing of the floor yet.'} There are ${s.floor.rooms.map((r) => r.name).join(', ')}.`;
    }
    /** How much the hand could hold still where it is: { most (kg), joint }, by the joints' torque and what their motors bear for long. */
    carries() {
        const { arm, q } = this.seen, none = inverseDynamics(arm, q), one = inverseDynamics(arm.holding({ mass: 1 }), q);
        let most = Infinity, joint = null;
        arm.joints.forEach((j, i) => { const d = one[i] - none[i], bears = Math.min(j.torque, j.motor && j.motor.rated ? j.motor.rated * j.motor.ratio : Infinity); if (Math.abs(d) < 1e-9 || bears === Infinity) return; const m = ((d > 0 ? bears : -bears) - none[i]) / d; if (m < most) { most = Math.max(0, m); joint = j.name; } });
        return { most, joint };
    }
    nearest(s = this.seen) { const n = this.now, c = (s.arm === n.arm && s.things === n.things ? this.room : roomOf(s)).clearance(s.q, { upTo: 1 }); return c.between ? `${c.between.join(' and ')} are nearest, ${say(1000 * c.left)} mm apart` : 'Nothing is within a metre'; }
    answer(question) { return answer(this, question); }
}
