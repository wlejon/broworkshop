// What different ways of playing bring, beside computer partners who play as always; for balance.
//   bro-headless --no-gpu --grant declared games/loose-gold games/loose-gold/tests/ways.js
import { createState, tick, OVER } from "/app/rules.js";
import { think } from "/app/partner.js";
import { ROOMS, way, far } from "/app/rooms.js";

const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], few = 4;
const WAYS = {
    'as a partner': (s, p) => think(s, p),
    'never throws': (s, p) => { const h = think(s, p); return h & 128 ? way(s.room, p, ROOMS[s.room].hatch, 330) | 64 : h; },
    'throws at once, whatever is in it': (s, p) => think(s, p) & 127 | (p.bag && p.since > 20 && s.frame % 2 ? 128 : 0),
    'brings a few coins at a time': (s, p) => { const h = think(s, p); return p.bag >= few ? way(s.room, p, ROOMS[s.room].hatch, 330) | 64 : h & 127; },
    'stands beside the hatch': (s, p) => { const { hatch } = ROOMS[s.room]; return far(p, hatch) > 900 ? way(s.room, p, hatch, 330) | 64 : 0; },
    'stands at the edge of its ring': (s, p) => { const { hatch } = ROOMS[s.room]; return p.bag || far(p, hatch) > 5.6 * 1024 ? way(s.room, p, hatch, 330) | 64 : 0; },
};
for (const n of [2, 3]) for (const [name, f] of Object.entries(WAYS)) for (const every of [false, true]) {
    if (every && name.startsWith('stands')) continue;
    const all = Array.from({ length: 9 }, (_, k) => { const s = createState(300 + k * 11, Array.from({ length: n }, (_, i) => ({ name: 'c', computer: i > 0 && !every })), 1); while (s.phase !== OVER && s.frame < 60 * 600) tick(s, s.players.map((p) => (p.on && !p.computer && !p.dazed ? f(s, p) : 0))); return s; });
    console.log(`WAY ${n} people, ${every ? 'all of them' : 'one of them'} ${name}: gold ${mid(all.map((s) => s.sum))}, ${Math.round(mid(all.map((s) => s.frame / 60)))} s, caught ${mid(all.map((s) => s.players.reduce((a, p) => a + p.did.struck, 0)))}${all.every((s) => s.phase === OVER) ? '' : ', not ended ' + all.filter((s) => s.phase !== OVER).length}`);
}
