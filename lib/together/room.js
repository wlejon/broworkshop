// room.js — a game that people join and leave while it goes on.
//
// The game is rules only: plain data and functions that give the same everywhere.
//
//   export const game = {
//       id: 'low-water', version: 1, seats: 4, fps: 60,
//       begin(seed) {},                       // the state, before anybody sits
//       sit(state, seat, name, kept) {},      // somebody takes a seat; `kept` is what they bring from before (join), else what keep() gave when they last left, or null
//       leave(state, seat) {},                // they go: bank what they carry, let a computer partner take over
//       step(state, held, commands) {},       // one frame; held[seat] 0-1023, commands[seat] bytes or null
//       keep(state, seat) {},                 // optional: what is theirs for good, small and plain (it is sent two bytes a frame)
//       result(state) {},                     // optional: { at, ... } when a run has ended, with another `at` for each
//   };
//
// `new Room(game)` plays it on this computer alone. `join(game, { host, port, name })`
// plays it with whoever else is at the table `serve(game, { port })` holds, on a
// computer of its own, so that nobody's leaving ends it. The one who serves is player
// 0 of the match, the house, and says in its inputs who sits and who goes: so that
// happens in the same frame for everybody.
import { inbox, take, Outbox } from './commands.js';

const PART = 1, SIT = 2, LEAVE = 3;
const TALK = 7;                       // the channel on which seats are asked for and given; the match has the others
const utf8 = new TextEncoder(), text = new TextDecoder();
const tell = (conn, m) => bro.net.send(conn, JSON.stringify(m), { reliable: true, channel: TALK });
function told(data) { try { const m = JSON.parse(text.decode(new Uint8Array(data))); return m && typeof m === 'object' ? m : {}; } catch { return {}; } }

/** The state everybody has: the game's, and what has come of each command. */
const fresh = (game, seed) => ({ game: game.begin(seed >>> 0), boxes: Array.from({ length: game.seats + 1 }, inbox), part: [], who: Array(game.seats).fill(''), tickets: Array(game.seats).fill(0) });

function tick(game, s, inputs) {
    const house = take(s.boxes[0], inputs[0]).command;
    if (house) {
        if (house[0] === PART) s.part.push(...house.slice(1));
        if (house[0] === SIT) {
            const { seat, name, ticket, kept } = JSON.parse(text.decode(new Uint8Array(s.part)));
            s.part = [];
            s.who[seat] = name;
            s.tickets[seat] = ticket;
            game.sit(s.game, seat, name, kept);
        }
        if (house[0] === LEAVE && s.who[house[1]]) { s.who[house[1]] = ''; game.leave(s.game, house[1]); }
    }
    const held = [], commands = [];
    for (let i = 0; i < game.seats; i++) {
        const got = take(s.boxes[i + 1], inputs[i + 1]);
        // (Whoever left may still have words on the way.)
        held.push(s.who[i] ? got.held : 0);
        commands.push(s.who[i] ? got.command : null);
    }
    game.step(s.game, held, commands);
}

function announce(box, who) {
    const bytes = [...utf8.encode(JSON.stringify(who))];
    for (let i = 0; i < bytes.length; i += 200) box.send([PART, ...bytes.slice(i, i + 200)]);
    box.send([SIT]);
}

/** Runs `once` as often as `fps` asks for, whenever `due()` is called. */
class Beat {
    constructor(fps) { this.ms = 1000 / fps; this.last = null; }
    due(now, once) {
        if (this.last === null || now - this.last > 500) this.last = now - this.ms;
        while (now - this.last >= this.ms) { this.last += this.ms; once(); }
    }
}

/** A game at this computer alone. Has the same calls as what join() gives. */
export class Room {
    constructor(game, { seed = 1, name = 'You', kept = null, seat = 0 } = {}) {
        this.game = game; this.seat = seat; this.where = 'here';
        this.s = fresh(game, seed);
        this.s.who[seat] = name;
        game.sit(this.s.game, seat, name, kept);
        this.out = new Outbox();
        this.beat = new Beat(game.fps || 60);
    }
    /** What was played at a table that is gone, played on here by one of those who sat there: everybody else has got up. */
    static after(game, s, seat) {
        const room = Object.create(Room.prototype);
        Object.assign(room, { game, seat, s, where: 'here', out: new Outbox(), beat: new Beat(game.fps || 60) });
        s.part = []; room.out.first = s.boxes[seat + 1].count;
        s.who.forEach((name, i) => { if (name && i !== seat) { s.who[i] = ''; game.leave(s.game, i); } });
        return room;
    }
    get state() { return this.s.game; }
    get who() { return this.s.who; }
    /** @param {number[]} bytes a command, as step() is to get it */
    say(bytes) { this.out.send(bytes); }
    /** One frame, whatever the time is. */
    once(held = 0) {
        const inputs = Array(this.game.seats + 1).fill(0);
        inputs[this.seat + 1] = this.out.input(this.s.boxes[this.seat + 1], held);
        tick(this.game, this.s, inputs);
    }
    /** Call it every time the screen is drawn. */
    frame(held = 0, now = performance.now()) { this.beat.due(now, () => this.once(held)); }
    stats() { return null; }
    close() {}
}

/** A match over bro.net, for the one who serves and for those who come. */
function matchOf(game, me, seed, send) {
    let s = fresh(game, seed);
    const line = bro.timeline.create().trackState('room', () => s, (o) => { s = o; });
    const match = line.createMatch((inputs) => tick(game, s, inputs), { players: game.seats + 1, me, host: me === 0, fps: game.fps || 60, transport: { send } });
    return { match, get s() { return s; } };
}

/**
 * Takes a seat at a table that is being held somewhere.
 * @param {Object} game
 * @param {{ host: string, port: number, name: string, kept?: any, onclose?: (why: string, left: Room | null) => void }} o `onclose`: the table is gone; `left` is a Room in which this player can go on from where it was, with everybody else got up. `kept`: what this player has from before, of the kind the game's keep() gives; without it the table looks whether it knows them
 * @returns {Promise<Object>} the same calls as a Room; rejected with an Error that says why
 */
export function join(game, { host, port, name, kept = null, onclose = () => {} }) {
    return new Promise((done, fail) => {
        const net = bro.net;
        let room = null, conn = 0, over = false;
        const stop = (why, on = true) => {
            if (over) return;
            over = true;
            net.removeEventListener('connect', met); net.removeEventListener('message', heard); net.removeEventListener('disconnect', gone);
            if (!room) { fail(new Error(why)); return; }
            const { s } = room.m, left = why && on && room.seated; room.m.match.close();
            onclose(why, left ? Room.after(game, s, room.seat) : null);
        };
        const met = (c) => { if (conn) return; conn = c; tell(conn, { together: game.id, version: game.version, name, kept }); };
        const gone = (c) => { if (!conn || c === conn) stop(room ? 'The table is gone' : 'Nobody holds a table there'); };
        const heard = (c, data, channel) => {
            if (c !== conn) return;
            if (channel !== TALK) { if (room) room.m.match.receive(0, new Uint8Array(data)); return; }
            const m = told(data);
            if (m.no) { stop(m.no); net.disconnect(conn); return; }
            if (m.broke) { stop('Something went wrong in the game at this table. Sit down again, and a new one begins', false); net.disconnect(conn); return; }
            if (room && m.from !== undefined) { room.onpass(m.from, m.pass); return; }
            if (room && m.gone !== undefined) { room.ongone(m.gone); return; }
            if (!m.seated || room) return;
            const out = new Outbox(), beat = new Beat(game.fps || 60);
            const send = (peer, bytes, how) => { if (!over) net.send(conn, bytes, how); };
            const t = matchOf(game, m.seat + 1, m.seed, send);
            t.match.addPeer(0);
            let began = false;
            room = {
                m: t, game, seat: m.seat, where: host,
                get state() { return t.s.game; },
                get who() { return t.s.who; },
                /** Whether this player sits in the game as it is here. (It may still be in a past in which they sat here before.) */
                get seated() { return t.s.tickets[m.seat] === m.ticket; },
                say(bytes) { out.send(bytes); },
                once(held = 0) {
                    const box = t.s.boxes[m.seat + 1];
                    // Until the seat is theirs in the state, the count in it may be of whoever sat here before.
                    if (!began && room.seated) { began = true; out.first = box.count; }
                    t.match.step(began ? out.input(box, held) : 0);
                },
                frame(held = 0, now = performance.now()) { if (over) return; t.match.poll(); beat.due(now, () => room.once(held)); },
                stats: () => t.match.stats(),
                /** Something for another seat, or for all the others with null, that is no part of the game: it comes to their onpass(seat, m). */
                pass(seat, m) { if (!over) tell(conn, { to: seat, pass: m }); },
                onpass() {}, ongone() {},
                close() { if (over) return; onclose = () => {}; tell(conn, { bye: 1 }); stop(''); net.disconnect(conn); },
            };
            done(room);
        };
        net.addEventListener('connect', met); net.addEventListener('message', heard); net.addEventListener('disconnect', gone);
        if (!net.connect(host, port)) stop('No way to ' + host);
    });
}

/**
 * Holds a table. Runs in bro-server, bro-headless or a page. With nobody at it, it rests.
 * @param {Object} game
 * @param {{ port: number, load?: (name: string) => any, save?: (name: string, kept: any) => void, onresult?: (r: Object, who: string[]) => void, log?: (line: string) => void }} o
 */
export function serve(game, { port, load = () => null, save = () => {}, onresult = () => {}, log = () => {} }) {
    const net = bro.net, seats = Array(game.seats).fill(null), of = new Map();
    let t = null, out = null, beat = null, timer = 0, last = null, tickets = 0;
    const live = () => seats.some(Boolean);

    function open() {
        const seed = Date.now() % 4294967296;
        t = matchOf(game, 0, seed, (peer, bytes, how) => { const p = seats[peer - 1]; if (p) net.send(p.conn, bytes, how); });
        t.seed = seed;
        out = new Outbox(); beat = new Beat(game.fps || 60); last = null;
        timer = setInterval(run, 4);
    }
    /** A fault in the rules ends this game, not the table: who sits there is told, and whoever comes next begins a new one. */
    function broke(e) {
        log('broken: ' + (e && e.stack || e));
        clearInterval(timer);
        for (const p of seats) if (p) tell(p.conn, { broke: 1 });
        try { keepAll(); } catch (x) { log('and nothing kept: ' + x); }
        t.match.close(); t = null;
        seats.fill(null); of.clear();
    }
    function run() {
        const now = performance.now();
        try { t.match.poll(); beat.due(now, () => t.match.step(out.input(t.s.boxes[0]))); } catch (e) { broke(e); return; }
        const r = game.result && game.result(t.s.game);
        if (r && r.at !== last) { last = r.at; onresult(r, [...t.s.who]); keepAll(); }
        if (!live() && out.done(t.s.boxes[0])) { clearInterval(timer); t.match.close(); t = null; log('rests'); }
    }
    const keep = (seat) => { if (game.keep && t.s.who[seat] === seats[seat].name) save(seats[seat].name, game.keep(t.s.game, seat)); };
    const keepAll = () => seats.forEach((p, i) => { if (p) keep(i); });

    function go(conn, why) {
        const seat = of.get(conn);
        if (seat === undefined) return;
        of.delete(conn);
        keep(seat);
        log(seats[seat].name + ' goes' + (why ? ' (' + why + ')' : ''));
        seats[seat] = null;
        t.match.removePeer(seat + 1);
        for (const p of seats) if (p) tell(p.conn, { gone: seat });
        out.send([LEAVE, seat]);
    }
    function come(conn, m) {
        const no = (why) => { tell(conn, { no: why }); };
        if (m.together !== game.id) return no('Another game is played here');
        if (m.version !== game.version) return no(m.version < game.version ? 'The table plays a newer version of this game: update yours, then sit down again' : 'The table plays an older version of this game: whoever opened it has to update theirs');
        let name = String(m.name || 'Somebody').slice(0, 24);
        for (let n = 2; seats.some((p) => p && p.name === name); n++) name = String(m.name || 'Somebody').slice(0, 21) + ' ' + n;
        // A seat whose last player's leaving is still on its way is not free yet, unless there is no other.
        let seat = seats.findIndex((p, i) => !p && (!t || !t.s.who[i]));
        if (seat < 0) seat = seats.findIndex((p) => !p);
        if (seat < 0) return no('All ' + game.seats + ' seats are taken');
        if (!t) open();
        seats[seat] = { conn, name };
        of.set(conn, seat);
        tell(conn, { seated: 1, seat, name, ticket: ++tickets, seed: t.seed });
        t.match.addPeer(seat + 1);
        // What somebody brings along is theirs, and newer than what the table may remember of them.
        const own = m.kept && typeof m.kept === 'object' && JSON.stringify(m.kept).length <= 20000 ? m.kept : null;
        announce(out, { seat, name, ticket: tickets, kept: own || load(name) });
        log(name + ' sits at ' + seat);
    }
    const heard = (conn, data, channel) => {
        if (channel !== TALK) { const seat = of.get(conn); if (t && seat !== undefined) try { t.match.receive(seat + 1, new Uint8Array(data)); } catch (e) { broke(e); } return; }
        const m = told(data);
        const from = of.get(conn);
        if (m.bye) go(conn);
        else if (m.pass && from !== undefined) seats.forEach((p, i) => { if (p && i !== from && (m.to === null || m.to === i)) tell(p.conn, { from, pass: m.pass }); });
        else if (m.together && !of.has(conn)) come(conn, m);
    };
    const gone = (conn) => go(conn, 'lost');
    net.addEventListener('message', heard);
    net.addEventListener('disconnect', gone);
    if (net.host(port) === false) throw new Error('port ' + port + ' is taken');
    log(game.id + ' waits on ' + port);
    return {
        get state() { return t && t.s.game; },
        get who() { return seats.map((p) => (p ? p.name : '')); },
        stats: () => t && t.match.stats(),
        close() { clearInterval(timer); if (t) t.match.close(); t = null; net.removeEventListener('message', heard); net.removeEventListener('disconnect', gone); net.unhost(); },
    };
}
