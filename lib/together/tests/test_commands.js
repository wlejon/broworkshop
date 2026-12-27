// Commands sent over a connection that loses, repeats and delays packets each
// arrive once, whole and in order, for both players, in both computers.
import { inbox, take, Outbox, planToBytes, planFromBytes } from '/lib/together/commands.js';

let seed = 5;
const rnd = () => { seed = seed * 48271 % 2147483647; return seed / 2147483647; };
const wire = [];
let now = 0;
const sides = [0, 1].map((me) => {
    let state = { boxes: [inbox(), inbox()], log: [[], []], held: [0, 0] };
    const t = bro.timeline.create().trackState('game', () => state, (o) => { state = o; });
    const m = t.createMatch((inputs) => {
        for (const p of [0, 1]) {
            const got = take(state.boxes[p], inputs[p]);
            if (got.command) state.log[p].push(got.command.join(','));
            state.held[p] = got.held;
        }
    }, { players: 2, me, host: me === 0, transport: { send(peer, bytes, how) {
        const b = bytes.slice();
        if (how.reliable) { wire.push({ at: now + 60, to: peer, from: me, b }); return; }
        if (rnd() < 0.3) return;
        for (let n = rnd() < 0.1 ? 2 : 1; n; n--) wire.push({ at: now + 20 + rnd() * 90, to: peer, from: me, b });
    } } });
    return { m, get state() { return state; } };
});
sides[0].m.addPeer(1);
sides[1].m.addPeer(0);
const out = [new Outbox(), new Outbox()], sent = [[], []];
for (let f = 0; f < 1500; f++) {
    now += 1000 / 60;
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= now) { const w = wire.splice(i, 1)[0]; sides[w.to].m.receive(w.from, w.b, now); }
    for (const p of [0, 1]) {
        if (f < 1000 && f % 40 === p * 7) {
            const plan = Array.from({ length: 1 + rnd() * 3 | 0 }, () => Array.from({ length: 3 + rnd() * 4 | 0 }, () => rnd() * 72 | 0)), bytes = planToBytes(plan);
            assert(JSON.stringify(planFromBytes(bytes)) === JSON.stringify(plan), 'a plan survives being bytes');
            out[p].send(bytes);
            sent[p].push(bytes.join(','));
        }
        sides[p].m.step(out[p].input(sides[p].state.boxes[p], f >> 5 & 1023), now);
    }
}
assert(sent[0].length > 20 && sides[0].m.stats().rollbacks + sides[1].m.stats().rollbacks > 20, 'the connection was as bad as meant');
for (const side of [0, 1]) for (const p of [0, 1])
    assert(JSON.stringify(sides[side].state.log[p]) === JSON.stringify(sent[p]), `side ${side} has player ${p}'s commands: ${sides[side].state.log[p].length} of ${sent[p].length}`);
assert(planFromBytes([4, 1, 2]) === null && planFromBytes([0]) === null, 'nonsense is no plan');
console.log('PASS commands: ' + sent[0].length + ' + ' + sent[1].length + ', rollbacks ' + sides.map((s) => s.m.stats().rollbacks));
