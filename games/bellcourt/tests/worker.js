// A table of Bellcourt, or somebody at one who plays as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game, runOf } from "/app/game.js";
import { search } from "/app/partner.js";
import { OPS, PLAY, DOORS, OVER, people } from "/app/rules.js";

let table = null, room = null, turn = '', rang = 0, still = false;
/** What a person does: thinks once a bell, says it all and is done; and points at a door. (`still`: only what they are told to.) */
function play() {
    const s = runOf(room.state, room.seat), p = s.players[room.seat], now = [s.runs, s.court, s.bell, s.phase].join();
    if (!still && room.seated && p.on && now !== turn && s.t > 15) {
        turn = now;
        if (s.phase === PLAY && people(s)[0] === p) for (const w of search(s, p, 2).words) room.say(w);
        if (s.phase === PLAY) { room.say([OPS.DONE]); rang = s.frame; }
        if (s.phase === DOORS) { room.say([OPS.DOOR, 0]); rang = s.frame; }
        if (s.phase === OVER) room.say([OPS.RUN, 2, 60]);
    } else if (!still && room.seated && p.on && now === turn && s.frame > rang + 60) {
        // (Asked again; or what was said came as the page was only just turning.)
        if (s.phase === PLAY && !p.done) { room.say([OPS.DONE]); rang = s.frame; }
        if (s.phase === DOORS && p.door < 0) { room.say([OPS.DOOR, 0]); rang = s.frame; }
    }
    room.frame(0);
}
onmessage = async (e) => {
    const m = e.data;
    if (m.still) still = true;
    if (m.table) table = serve(game, { port: m.table });
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { if (room) play(); }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.join) { room.told = []; const { onpass } = room; room.onpass = (seat, what) => { onpass(seat, what); room.told.push(what); }; }
    if (m.pass) room.pass(null, m.pass);
    if (m.told) { postMessage(room.told); return; }
    if (m.say) room.say(m.say);
    if (m.close) { room.close(); room = null; postMessage({}); return; }
    const r = room ?? table, s = r && r.state && r.state.runsOf[0];
    postMessage({ seat: room && room.seat, seated: room && room.seated, who: r && r.who, stats: r && r.stats(), runs: s && s.runs, court: s && s.court, bell: s && s.bell, frame: s && s.frame, at: s && [s.phase, s.t, s.doors, s.players.map((p) => [p.on, p.computer, p.done, p.door])], kinds: s && s.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('') });
};
