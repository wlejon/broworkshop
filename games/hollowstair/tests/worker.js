// Holds a table of Hollowstair, or sits at one and plays as a partner would.
import { join, serve } from '/lib/together/room.js';
import { find } from '/lib/together/table.js';
import { planToBytes } from '/lib/together/commands.js';
import { game, LAY, READY, PICK, room as most } from '/app/rules.js';

let table = null, room = null, next = 0;
function play() {
    const s = room.state, me = s.seats[room.seat];
    if (room.seated && me.in && performance.now() > next) {
        next = performance.now() + 300;
        if (s.phase === 'plan' && !me.ready) {
            const got = s.table.length < most(s) ? find(s.table, me.hand, { deep: 1, tries: 200 }) : null;
            if (got && got.plan.length) room.say([LAY, ...planToBytes(got.plan)]); else room.say([READY, 1]);
            if (Math.random() < 0.25) room.say([READY, 1]);
        }
        if (s.phase === 'spoils' && !me.took) room.say([PICK, Math.floor(Math.random() * 3)]);
    }
    room.frame(0);
}
onmessage = async ({ data: m }) => {
    if (m.table) table = serve(game, { port: m.table });
    if (m.join) { try { room = await join(game, { host: '127.0.0.1', port: m.join, name: m.name }); setInterval(() => { if (room) play(); }, 8); } catch (x) { postMessage({ why: x.message }); return; } }
    if (m.say) room.say(m.say);
    if (m.pass) room.pass(null, m.pass);
    if (m.close) { room.close(); room = null; postMessage({}); return; }
    const r = room || table, s = r && r.state;
    postMessage({ seat: room && room.seat, seated: room && room.seated, stats: r && r.stats(), floor: s && s.floor, phase: s && s.phase, frame: s && s.frame, runs: s && s.runs, turn: s && s.keeper && s.keeper.turn, seats: s && s.seats.map((p) => ({ in: p.in, mate: p.mate, laid: p.laid, name: p.name })) });
};
