// A table, or somebody at one who plays as a mate would, on a line of their own.
import { join, serve } from '/lib/together/room.js';
import { game } from '/app/game.js';
import { mateKeys, newMind } from '/app/mates.js';
let table = null, room = null, mind = newMind();
const look = () => { const r = room ?? table, s = r?.state; return { seat: room?.seat, who: r?.who, on: s?.on, f: s?.night.f, here: s?.night.players.map((p) => p.here), home: s?.night.home, text: s && room ? null : undefined }; };
onmessage = async (e) => { const m = e.data; if (m.table) table = serve(game, { port: m.table }); if (m.join) { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { const s = room?.state; room?.frame(s?.on && s.night.players[room.seat].here ? mateKeys(s.night, room.seat, mind, 0.6, false) : 0); }, 8); } if (m.say) room.say(m.say); if (m.close) { room.close(); room = null; } postMessage(m.close ? {} : look()); };
