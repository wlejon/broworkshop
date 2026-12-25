// apps/robot/agent.js: the open page as `robot`, for whoever drives it from outside (bro-ctl eval, a test). A person
// sees each thing done, and each change can be undone. README.md lists the calls.

import { can, down, Room } from '/lib/robot/index.js';
import { solidOf } from './cell.js';

export function agentOf({ desk, space, tell, load, store, programme, readBack, picture, step, pick, change, EXAMPLES, ROBOTS, FLOORS }) {
    const armed = () => { const s = desk.now; if (!s.arm) throw new Error('That is for one arm alone; choose one: robot.choose(\'six-axis arm\')'); return s; };
    const hand = (fn, said) => { armed(); if (desk.take && desk.take.playing) desk.play(false, desk.take.duration); desk.grasp(); const stops = fn(); desk.settle(said); return { q: desk.now.q, stops }; };
    return {
        examples: EXAMPLES, robots: Object.keys(ROBOTS), floors: Object.keys(FLOORS),
        get state() { return desk.now; }, get take() { return desk.take; }, get last() { return desk.last; }, get busy() { return desk.busy; },
        say: (sentence) => tell(sentence),
        ask: (question) => desk.answer(question),
        describe: () => [desk.describe(), desk.last ? desk.last.text : 'Nothing was asked of it yet.'].join('\n'),
        choose: (name) => { pick(name); return desk.describe(); },
        floor: (name) => { if (!FLOORS[name]) throw new Error(`There is no floor "${name}"; there are ${Object.keys(FLOORS).join(', ')}, or open a house`); desk.floor(name, FLOORS[name]()); return desk.describe(); },
        open: load, save: store,
        /** The motion that is shown as lib/robot's Program: urscript(), ros('json'), ros('yaml'), check(), at(t). Of two arms a list of two. */
        program: programme,
        /** Reads a programme that was saved and holds it against the motion that is shown: { ok, program, limits, same, text }; of two arms, by the name they were saved under, { ok, both, text }. */
        readBack,
        /** Joints by hand: a list in radians and metres, as far as nothing is touched. */
        joints: (q) => hand(() => { if (q.length !== desk.now.arm.n) throw new Error(`The arm has ${desk.now.arm.n} joints`); return desk.toward(Array.from(q)); }, 'the joints were set'),
        /** The hand by hand, straight towards a pose, or a place it points down at. */
        hand: (to) => hand(() => desk.hand(to.length === 3 ? down(to) : to), 'the hand was moved'),
        /** Everything loose or in the way, as data: see cell.js. */
        things: (list) => { if (!list) return desk.now.things; if (!desk.now.things) armed(); change(list, 'the things were set'); return desk.describe(); },
        /** lib/robot's can() for what stands there, from where the arm stands; it moves nothing. */
        can: (task) => { const s = armed(); return can(new Room(s.arm, s.things.map(solidOf)), { from: s.q, ...task }); },
        /** The motion at a time: joints, what is held, and what is drawn under it. */
        at: (t) => { const { take } = desk; if (!take) throw new Error('No motion is shown'); const [i] = take.step(t), held = (k) => { const h = take.holds(t, k); return h >= 0 ? take.before[h].name : null; }, both = take.kind === 'pair'; return { t, ...(both ? { q: [0, 1].map((k) => take.jointsOf(k, t)), holds: [0, 1].map(held) } : take.kind === 'arm' ? { q: take.joints(t), holds: held(0) } : { at: take.place(t), thought: take.place(t, take.thought) }), doing: both ? [0, 1].map((k) => take.mark(t, k)) : take.mark(t), values: take.strips.map((s) => ({ of: s.title, ...Object.fromEntries(s.lines.map((l, k) => [l.name, s.values[k][i]])) })) }; },
        play: (t) => desk.play(true, t), stop: () => desk.play(false), seek: (t) => desk.play(false, t),
        /** Writes what is seen as a PNG; { target: [x, y, z], far, turnTo, up } (metres, radians) looks from elsewhere first. */
        view: (path, { target, far = 2.2, turnTo = 0.45, up = 0.42, ...size } = {}) => { if (target) space.frame(target, far, turnTo, up); return picture(path, size); },
        undo: () => step(-1), redo: () => step(1),
    };
}
