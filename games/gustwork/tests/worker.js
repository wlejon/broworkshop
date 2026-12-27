// A table of Gustwork, or somebody at one who builds as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game, OPS, BUILD, OVER } from "/app/rules.js";
import { think } from "/app/partner.js";

let table = null, room = null, turn = '', said = 0;
function play() {
    const s = room.state, p = s.players[room.seat], now = `${s.runs} ${s.gust} ${s.phase}`;
    if (room.seated && p.on && s.phase === BUILD && s.t > 20 && (now !== turn || !p.done && s.frame > said + 90)) {
        const does = now !== turn && think(s); turn = now; said = s.frame;
        if (does) room.say([OPS.PUT, does.to, does.above ? 1 : 0, ...does.ids]);
        room.say([OPS.DONE, 1]);
    }
    room.frame(1);
}
onmessage = async (e) => {
    const m = e.data;
    if (m.table) table = serve(game, { port: m.table });
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { if (room) play(); }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.close) { room.close(); room = null; postMessage({}); return; }
    const r = room ?? table, s = r && r.state;
    postMessage({ seat: room && room.seat, seated: room && room.seated, stats: r && r.stats(), far: s ? s.runs * 100 + s.gust + (s.phase === OVER ? 1 : 0) : 0, sum: s && s.sum, kinds: s && s.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('') });
};
