// nights.js — whole festivals played by the computer, for balance: what is broken,
// unwinnable or lopsided. (Whether it is fun they cannot show.)
//   bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/nights.js -- [festivals] [wit 0 to 100] [players, 0: all] [streets] [how hungry, 0 to 3] [and how that grows a night] [strokes of the gong every night]
import { createState, tick, order, OPS, OVER, NIGHTS, NIGHT, DAY, placed, owned, price, marks, score, mates } from "/app/rules.js";
import { STALLS } from "/app/stalls.js";
import { HUNGER, hunger } from "/app/street.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1).map(Number), MANY = args[0] || 12, WIT = args[1] ?? 60, HOW = args[2] ? [args[2]] : [1, 2, 3, 4], STREETS = args[3] || 1;
const LEVEL = args[4] || 0; if (args[5]) HUNGER.grows[LEVEL] = args[5]; const GONGS = args[6] || 0;
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), f = (n, d = 0) => n.toFixed(d);
for (const many of HOW) {
    const won = [], lit = Array.from({ length: NIGHTS + 1 }, () => []), ended = [], rich = Array.from({ length: NIGHTS + 1 }, () => []), full = Array.from({ length: NIGHTS + 1 }, () => []), stars = [0, 0, 0, 0], secs = [], fed = STALLS.map(() => []), used = STALLS.map(() => 0), charms = {}, /* Of all guests sent home full, how many by each. */ shares = [], firsts = [0, 0, 0]; let slow = 0;
    for (let g = 0; g < MANY; g++) {
        const s = createState(100 + g * 7919 + many, Array.from({ length: 4 }, (_, i) => (i < many * STREETS ? { computer: true, name: 'ABCD'[i], street: STREETS > 1 ? i % 2 : 0 } : null)), { wit: WIT, level: LEVEL });
        let night = 0, phase = s.phase, from = 0; let struck = 0;
        for (let i = 0; i < 2e6 && s.phase !== OVER; i++) {
            const at = performance.now(), was = s.streets.map((st) => ({ ...st })); if (GONGS && s.phase === DAY && struck !== s.night) { struck = s.night; for (let k = 0; k < GONGS; k++) order(s, s.players[k % many], [OPS.GONG]); } tick(s); slow = Math.max(slow, Date.now() * 0 + performance.now() - at);
            if (s.phase === phase) continue;
            if (s.phase === NIGHT) { night = s.night; from = s.frame; rich[night].push(mean(s.players.filter((p) => p.on).map((p) => p.coins + owned(s, p).reduce((a, x) => a + price(x.o), 0)))); }
            if (phase === NIGHT) { secs.push((s.frame - from) / 60); for (const st of s.streets) { lit[night].push(st.sums.at(-1)); full[night].push(st.last.full / (st.last.full + st.last.hungry)); for (const o of st.stalls) if (o.level) { fed[o.kind].push(o.fed / hunger(night, LEVEL) / (STALLS[o.kind].cost * 3 ** (o.level - 1)) ** 0.8); used[o.kind]++; } } }
            phase = s.phase;
        }
        if (s.phase !== OVER) throw new Error(`festival ${g} does not end`);
        won.push(s.won ? 1 : 0); ended.push(s.night); stars[marks(s.streets[0], s.won)]++; firsts[s.first + 1]++;
        { const own = s.players.filter((p) => p.on).map((p) => p.did.filled), all = own.reduce((a, n) => a + n, 0); if (own.length > 1) shares.push(own.map((n) => n / all)); }
        for (const p of s.players) if (p.on) for (const c of p.charms) (charms[c] ||= []).push(s.streets[p.street].sums.at(-1));
    }
    console.log(`RESULT ${many} on ${STREETS} street${STREETS > 1 ? 's' : ''}, wit ${WIT}: to the end ${f(100 * mean(won))} % of ${MANY}, marks ${stars.join(' ')}, last night ${f(mean(ended), 1)}; a night ${f(mean(secs))} s; first street ${firsts.join('/')}${shares.length ? `; each one's share of the guests ${shares[0].map((_, i) => f(100 * mean(shares.map((a) => a[i])))).join('/')} %` : ''}`);
    console.log(`  lanterns ${lit.slice(1).map((a) => (a.length ? f(mean(a), 1) : '-')).join(' ')}\n  full %   ${full.slice(1).map((a) => (a.length ? f(100 * mean(a)) : '-')).join(' ')}\n  worth    ${rich.slice(1).map((a) => (a.length ? f(mean(a)) : '-')).join(' ')}`);
    console.log(`  fed a coin: ${STALLS.map((k, i) => `${k.name} ${f(mean(fed[i]), 1)} (${used[i]})`).join(', ')}`);
}
