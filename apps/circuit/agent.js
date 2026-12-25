// apps/circuit/agent.js: the open page as `circuit`, for whoever drives it from outside (bro-ctl eval, a test). A person
// sees each thing done, and each change can be undone. README.md lists the calls.

import { partsList } from '/lib/circuit/index.js';
import { netOf } from './words.js';

export function agentOf({ desk, sheet, side, tell, load, store, open, step, rate, EXAMPLES }) {
    const net = (n) => netOf(desk.now.d, n), end = (e) => { const m = /^(\w+)\.(.+)$/.exec(e); return m && desk.now.d.parts.has(m[1]) ? { ref: m[1], pin: m[2] } : { net: desk.now.d.nets().has(e) || desk.now.d.supplies.has(e) ? e : net(e) }; };
    const seen = () => { const { live } = desk; live.mean(); if (live.fault) throw new Error(live.fault); side.show(); return Object.fromEntries([['t', live.t], ...desk.now.probes.map((n) => [n, live.v(n)])]); };
    return {
        examples: EXAMPLES,
        get state() { return desk.now; }, get design() { return desk.now.d; }, get text() { return desk.now.text; }, /** The Run of run.js: .live and .rig are those of lib/circuit/firmware. */ get running() { return desk.run; },
        say: (sentence) => tell(sentence),
        describe: () => desk.describe(),
        /** Another circuit from lib/circuit's text: { program, main, uses, probes, places, board } besides. */
        set: (text, more = {}) => { desk.make({ ...more, text }, 'the circuit was set'); return desk.describe(); },
        /** What is wrong, and whether it can be mended: [{ level, says, remedy, mend }]. mend(k) does one, mend() all that need no decision. */
        faults: () => desk.faults.map(({ level, says, remedy, refs, mend }) => ({ level, says, remedy, refs, mend: mend ? mend.says : null })),
        mend: (k) => (k === undefined ? desk.mendAll() : desk.mend(k)),
        add: (what, options) => desk.add(what, options), remove: (ref) => desk.remove(ref), value: (ref, to) => desk.value(ref, to), supply: (n, volts) => desk.supply(n, volts),
        /** Ends are a net or a pin as 'R1.2'. */
        join: (a, b) => desk.join(end(a), end(b)), cut: (pin) => { const e = end(pin); if (!e.ref) throw new Error('Give a pin, as in circuit.cut(\'R1.2\')'); desk.unjoin(e.ref, e.pin); }, call: (n, to) => desk.name(net(n), to),
        move: (name, to) => desk.move(name, to), tidy: () => desk.tidy(), probe: (n, on) => desk.probe(net(n), on),
        /** The clock stands still but for run(seconds), which gives { t, and the voltage of each probe }; play() lets it go on by itself. */
        run: (seconds = 0.1) => { const { live } = desk; desk.stop(); live.step(seconds); return seen(); },
        play: () => { desk.start(); if (!desk.run) throw new Error(desk.trouble); }, stop: () => desk.stop(), speed: (share) => rate(share),
        press: (ref, down = true) => desk.press(ref, down), release: (ref) => desk.press(ref, false),
        turn: (ref, share) => { desk.turn(ref, share); side.show(); }, light: (ref, lux) => { desk.light(ref, lux); side.show(); }, celsius: (ref, c) => { desk.warm(ref, c); side.show(); }, feed: (n, volts) => { desk.feed(net(n), volts); side.show(); },
        v: (n) => desk.live.v(net(n)), part: (ref) => desk.live.part(ref), glow: (ref) => { desk.live.mean(); return desk.live.glow(ref); },
        /** What a net did: [t, least, most] in `columns` pieces from `from` to `to`, seconds. */
        history: (n, { from = 0, to = desk.live.t, columns = 200 } = {}) => desk.live.course(net(n), from, to, columns),
        /** A display, thermometer or servo as lib/circuit/firmware has it: .screen.text, .celsius, .angle. */
        peer: (ref) => { const p = desk.live.peers.get(ref); if (!p) throw new Error(`${ref} is nothing that is seen here; there are ${[...desk.live.peers.keys()].join(', ') || 'none'}`); return p; },
        check: () => desk.live.check(),
        /** The assembly that runs, or another; code() has the C as it is wired, build(folder) compiles it where there is an avr-gcc. */
        program: (text) => { if (text === undefined) return desk.now.program; desk.program(text); return desk.describe(); }, code: () => (desk.code ? desk.code.files : null), build: (folder, main) => desk.build(folder, main),
        parts: () => partsList(desk.now.d),
        /** The board: { ok, problems, says, size, files }; `options` are { size: [w, h], holes: true }. */
        board: async (options) => { if (options) desk.push({ board: options }, 'the board was set', { same: true }); return desk.lay(); },
        /** The schematic as a picture: .png or .svg. */
        view: (path) => desk.draw().picture.save(path),
        show: (name) => open(name), fit: () => sheet.fit(), open: load, save: store,
        undo: () => step(-1), redo: () => step(1),
    };
}
