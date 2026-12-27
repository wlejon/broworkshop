// A table of Loose Gold, or somebody at one who plays as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game } from "/app/game.js";
import { think } from "/app/partner.js";

let table = null, room = null, still = false;
onmessage = async (e) => {
    const m = e.data;
    if (m.table) table = serve(game, { port: m.table });
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { if (!room) return; const s = room.seated && room.state.s, p = s && s.players[room.seat]; room.frame(p && p.on && !still ? think(s, p) : 0); }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.still !== undefined) still = m.still;
    if (m.say) room.say(m.say);
    if (m.close) { room.close(); room = null; postMessage({}); return; }
    const r = room ?? table, s = r && r.state && r.state.s;
    postMessage({ seat: room && room.seat, seated: room && room.seated, stats: r && r.stats(), runs: s && s.runs, frame: s && s.frame, sum: s && s.sum, kinds: s && s.players.map((p) => (p.on ? (p.computer ? 'c' : p.away ? 'a' : 'p') : '-')).join(''), did: s && s.players.map((p) => p.did.thrown) });
};
