// ahead_worker.js — looks ahead for the page on a line of its own, so that the
// picture does not stand still meanwhile: what partners will do and what the bell
// then brings, or what the computer would do in somebody's place.
import { act, copy, sum } from "./floor.js";
import { ahead, plan, value } from "./partner.js";
import { BELLS, follow } from "./rules.js";
import { played } from "/lib/together/still.js";

onmessage = ({ data: { key, s, floor, hint } }) => {
    if (hint === undefined) { postMessage({ key, ...ahead(s, floor) }); return; }
    let x = 7; const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    // Something is worth doing only if it is better than what partners then do without it.
    const left = BELLS - s.bell, worth = (f, held) => value(ahead({ ...s, held }, f).before, left), rows = [plan(floor, hint, left, 1, draw)];
    if (s.players.some((p) => p.on && played(p) && !p.done)) rows.push(plan(ahead(s, floor).before, hint, left, 1, draw));
    let most = worth(floor, s.held) + 0.4, best = [];
    for (const row of rows) for (let k = row.length; k > 0; k--) {
        let f = copy(floor), held = s.held;
        const words = row.slice(0, k);
        if (!words.every((w) => { held = follow(held, w); return act(f, ...w); })) continue;
        const is = worth(f, held);
        if (is > most) { most = is; best = words; }
    }
    // (And why: the gold after the bell with it, and as things stand.)
    const f = copy(floor); let { held } = s; for (const w of best) { held = follow(held, w); act(f, ...w); }
    postMessage({ key, hint: best, then: sum(ahead({ ...s, held }, f).after), now: sum(ahead(s, floor).after) });
};
