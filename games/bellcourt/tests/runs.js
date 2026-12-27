// runs.js — whole runs played by the computer, and what they show: what is
// broken, unwinnable or lopsided. (Whether it is fun they cannot show.)
//   bro-headless --no-gpu --grant declared games/bellcourt games/bellcourt/tests/runs.js -- [runs] [wit 0-100] [players] [role of the first, 0-3]
import { createState, tick, faults, OVER, BELL, COURTS } from "/app/rules.js";
import { MASKS } from "/app/court.js";

const args = bro.app.argv.filter((a) => /^\d+$/.test(a)).map(Number), RUNS = args[0] || 12, WIT = args[1] ?? 90, WHO = args[2] ? [args[2]] : [1, 2, 4];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), f = (v, d = 1) => v.toFixed(d);
for (const many of WHO) {
    const points = [], courts = [], won = [], bells = [], chains = {}, deaths = {}, out = Array(COURTS + 1).fill(0), kinds = {}, t0 = Date.now();
    let longest = 0;
    for (let g = 0; g < RUNS; g++) {
        const s = createState(500 + g * 91 + many, Array.from({ length: 4 }, (_, i) => (i < many ? { computer: true, role: args[3] !== undefined && !i ? args[3] : (i + g) % 4 } : null)), { wit: WIT });
        let seen = 0, n = 0;
        for (let i = 0; i < 400000 && s.phase !== OVER; i++) {
            const from = Date.now(), was = s.phase;
            tick(s);
            longest = Math.max(longest, Date.now() - from);
            if (was !== s.phase) { const wrong = faults(s); if (wrong) throw new Error(`run ${g}, court ${s.court}: ${wrong}`); if (s.phase === BELL) n++; }
            for (const e of s.events) if (e.id > seen) { seen = e.id; if (e.what === 'sum') chains[e.n] = (chains[e.n] || 0) + 1; if (e.what === 'out') out[s.court]++; if (e.what === 'fell') kinds[MASKS[e.kind].name] = (kinds[MASKS[e.kind].name] || 0) + 1; if (e.what === 'clear') (bells[s.court - 1] ||= []).push(s.bell); }
        }
        if (s.phase !== OVER) throw new Error(`run ${g} does not end: phase ${s.phase}, court ${s.court}, bell ${s.bell}, ${s.reserve.length} to come, ${JSON.stringify(s.masks)} ${JSON.stringify(s.players.filter((p) => p.on).map((p) => [p.x, p.y, p.role]))}`);
        points.push(s.points); courts.push(s.won ? COURTS : s.court - 1); won.push(s.won ? 1 : 0);
        if (!s.won) deaths[s.court] = (deaths[s.court] || 0) + 1;
    }
    console.log(`RESULT ${many} playing: won ${f(100 * mean(won), 0)}%, cleared ${f(mean(courts))} courts, ${f(mean(points), 0)} points (${Math.min(...points)}-${Math.max(...points)}); lost at court ${JSON.stringify(deaths)}; bells a court ${bells.map((b) => f(mean(b))).join(' ')}; felled at one bell ${JSON.stringify(chains)}; lanterns put out in court ${out.slice(1).map((n) => f(n / RUNS)).join(' ')}; felled ${JSON.stringify(kinds)}; longest frame ${longest} ms; ${f((Date.now() - t0) / 1000)} s`);
}
