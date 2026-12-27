// A table of Shatterbank, or somebody at one who plays as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game, houseOf } from "/app/game.js";
import { plan } from "/app/partner.js";
import { OPS, PLAY, GIFTS, BELLS, people } from "/app/rules.js";

let table = null, room = null, turn = '', rang = 0;
/** What a person does: thinks once a bell, says it all and is done; and points at a gift. */
function play() {
    const s = houseOf(room.state, room.seat), p = s.players[room.seat], now = [s.runs, s.bell, s.phase].join();
    if (room.seated && p.on && now !== turn && s.t > 15) {
        turn = now;
        if (s.phase === PLAY && people(s)[0] === p) for (const w of plan(s.floor, p.hands, BELLS - s.bell, 0.3, Math.random)) room.say([OPS.DEED, ...w]);
        if (s.phase === PLAY) { room.say([OPS.DONE]); rang = s.frame; }
        if (s.phase === GIFTS) room.say([OPS.GIFT, 0]);
    } else if (room.seated && p.on && now === turn && s.phase === PLAY && !p.done && s.frame > rang + 60) { room.say([OPS.DONE]); rang = s.frame; } // (Asked again.)
    room.frame(0);
}
onmessage = async (e) => {
    const m = e.data;
    if (m.table) table = serve(game, { port: m.table });
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { if (room) play(); }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.join) { room.told = []; const { onpass } = room; room.onpass = (seat, what) => { onpass(seat, what); room.told.push(what); }; }
    if (m.pass) room.pass(null, m.pass);
    if (m.told) { postMessage(room.told); return; }
    if (m.say) room.say(m.say);
    if (m.close) { room.close(); room = null; postMessage({}); return; }
    const r = room ?? table, g = r && r.state, s = g && g.houses[0], kinds = (h) => h.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('');
    postMessage({ seat: room && room.seat, seated: room && room.seated, who: r && r.who, stats: r && r.stats(), runs: s && s.runs, bell: s && s.bell, frame: s && s.frame, kinds: s && kinds(s), theirs: g && g.houses[1] ? kinds(g.houses[1]) : '' });
};
