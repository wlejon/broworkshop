// Whole runs played by the computer alone, for balance; it says nothing of whether they are fun.
//   bro-headless --no-gpu --grant declared games/loose-gold games/loose-gold/tests/runs.js -- [runs of each]
import { createState, tick, OVER, MARKS } from "/app/rules.js";

const many = Number(bro.app.argv.at(-1)) || 12, mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
for (const n of [2, 3, 4]) for (const level of [0, 1, 2]) {
    const all = [];
    for (let k = 0; k < many; k++) {
        const s = createState(100 + k * 7, Array.from({ length: n }, (_, i) => ({ name: 'c' + i, computer: true })), level), at = [0, 0, 0];
        while (s.phase !== OVER && s.frame < 60 * 900) { tick(s, []); at[s.room]++; }
        all.push({ sum: s.sum, lost: s.lost, time: s.frame / 60, at: at.map((f) => Math.round(f / 60)), over: s.phase === OVER, room: s.room, caught: s.players.reduce((a, p) => a + p.did.struck, 0), thrown: s.players.reduce((a, p) => a + p.did.thrown, 0), best: s.best, rooms: s.brought });
    }
    const m = (f) => mid(all.map(f));
    console.log(`RUNS ${n} people, level ${level}: gold ${m((o) => o.sum)} (${Math.min(...all.map((o) => o.sum))} to ${Math.max(...all.map((o) => o.sum))}), rooms ${[0, 1, 2].map((r) => m((o) => o.rooms[r]))}, ${Math.round(m((o) => o.time))} s (${[0, 1, 2].map((r) => m((o) => o.at[r]))}), caught ${m((o) => o.caught)}, thrown ${m((o) => o.thrown)}, lost ${m((o) => o.lost)}, best bag ${m((o) => o.best)}, marks ${MARKS[n].map((v) => all.filter((o) => o.sum >= v).length)} of ${many}${all.every((o) => o.over) ? '' : ', NOT ENDED ' + all.filter((o) => !o.over).map((o) => o.room)}`);
}
