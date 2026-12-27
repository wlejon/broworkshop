// A table of the Vault, or somebody at one who plays as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game, nightOf } from "/app/game.js";
import { choose, think } from "/app/partner.js";
import { OPS, QUIET, SWEEP, DOORS } from "/app/rules.js";

let table = null, room = null, next = 0;
/** What a person does: lays something every little while, says done, and runs. */
function play() {
    const s = nightOf(room.state, room.seat), p = s.players[room.seat];
    let held = 0;
    if (room.seated && p.on) {
        if (s.phase === SWEEP) held = think(s, { ...p, mind: null }, 0.9);
        else if (s.phase === DOORS && p.door < 0 && performance.now() > next) { next = performance.now() + 250; room.say([OPS.DOOR, 0]); }
        else if (s.phase === QUIET && !p.done && performance.now() > next) {
            next = performance.now() + 250;
            const best = p.did.laid < 4 * s.round ? choose(s, p, 0.7, Math.random) : null;
            if (best) for (const [id, b] of best) room.say([OPS.STAGE, id, b]); else if (p.plan.length) room.say([OPS.CLEAR]); else room.say([OPS.DONE]);
        }
    }
    room.frame(held);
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
    const r = room ?? table, s = r && r.state && nightOf(r.state, room ? room.seat : 0);
    postMessage({ seat: room && room.seat, seated: room && room.seated, who: r && r.who, stats: r && r.stats(), round: s && s.round, phase: s && s.phase, frame: s && s.frame, players: s && s.players.map((p) => ({ on: p.on, computer: p.computer, bank: p.bank, haul: p.haul, laid: p.did.laid })) });
};
