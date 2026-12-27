// A table, or somebody at one who plays as a mate would, on a line of their own.
import { join, serve } from '/lib/together/room.js';
import { game } from '/app/game.js';
import { mateKeys, newMind } from '/app/mates.js';
import { KEYS } from '/app/rules.js';
let table = null, room = null, mind = newMind(), busy = 0, from = 0; const passed = [];
const look = () => { const r = room ?? table, s = r?.state; return { passed, seat: room?.seat, seated: room?.seated, who: r?.who, stats: r?.stats(), nights: s?.nights, tide: s?.night.tide, f: s?.night.f, over: s?.night.over, here: s?.night.players.map((p) => p.here), bank: s?.night.players.map((p) => p.bank), phase: s?.night.phase, laid: s?.night.players.map((p) => p.laid), at: s?.night.wall.at, foot: s?.night.wall.foot, spots: s?.night.wall.spots, busy: from ? busy / (performance.now() - from) : 0 }; };
onmessage = async (e) => {
    const m = e.data; if (m.table) { table = serve(game, { port: m.table }); }
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); room.onpass = (seat, p) => { if (p?.word || p?.point || p?.mind) passed.push({ seat, word: p.word, point: p.point, mind: p.mind }); }; from = performance.now(); setInterval(() => { const t = performance.now(), n = room.state.night; room.frame(room.state.on && n.players[room.seat].here ? mateKeys(n, room.seat, mind, { skill: 0.6, role: room.seat }) : KEYS.here); busy += performance.now() - t; }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.say) room.say(m.say); if (m.pass) room.pass(null, m.pass); if (m.close) { room.close(); room = null; }
    postMessage(m.close ? {} : look());
};
