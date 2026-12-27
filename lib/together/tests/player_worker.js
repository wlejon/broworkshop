// A player of the tiny game in a worker of their own, told what to do by test_room.js.
import { join } from '/lib/together/room.js';
import { game } from '/lib/together/tests/tiny.js';
let room = null, held = 0, why = '';
const passed = [];
setInterval(() => { if (room) room.frame(held); }, 4);
onmessage = async (e) => {
    const m = e.data;
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name, kept: m.kept, onclose: (w, left) => { why = w; room = left; } }); if (m.bad) bro.net.setPeerSimulatedLoss(bro.net.peers()[0], 0.1, 10, 40); } catch (err) { why = err.message; } }
    if (m.join && room) { room.onpass = (seat, p) => passed.push(seat + ':' + p.word); room.ongone = (seat) => passed.push(seat + ' gone'); }
    if (m.say) room.say(m.say);
    if ('held' in m) held = m.held;
    if (m.pass) room.pass(m.to, m.pass);
    if (m.close) { room.close(); room = null; }
    postMessage({ id: m.id, passed, why, seat: room && room.seat, seated: room && room.seated, state: room && room.state, stats: room && room.stats(), where: room && room.where });
};
