// A table of Ghost Supper, or somebody at one who plays as a partner would, on a line of their own.
import { join, serve } from "/lib/together/room.js";
import { game } from "/app/game.js";
import { OPS, DAY, CHARM, owned, whyNot, ON_STREET, placed } from "/app/rules.js";
import { PLOTS } from "/app/stalls.js";

let table = null, room = null, wait = 0, said = '';
/** What a person does: buys what they can, puts it where there is room, and opens. */
function play() {
    const s = room.state.s, p = s.players[room.seat];
    if (room.seated && p.on && !p.late && --wait < 0) {
        wait = 14;
        if (s.phase === DAY && !p.done) {
            const k = p.offers.findIndex((o) => o >= 0 && !whyNot(s, p, o)), b = p.bench.findIndex(Boolean), free = [...Array(PLOTS).keys()].find((n) => !owned(s, p).some((x) => x.at === ON_STREET + n));
            if (b >= 0 && placed(s, p).length < p.places && free !== undefined) room.say([OPS.MOVE, b, ON_STREET + free]); else if (k >= 0) room.say([OPS.BUY, k]); else if (said !== `${s.runs} ${s.night}`) { said = `${s.runs} ${s.night}`; room.say([OPS.DONE]); wait = 60; }
        }
        if (s.phase === CHARM && p.pick < 0 && p.choice.length) room.say([OPS.CHARM, 0]);
    }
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
    const r = room ?? table, s = r && r.state && r.state.s;
    postMessage({ seat: room && room.seat, seated: room && room.seated, who: r && r.who, runs: s && s.runs, night: s && s.night, phase: s && s.phase, kinds: s && s.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('') });
};
