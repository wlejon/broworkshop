// ahead_worker.js — looks ahead for the page on a line of its own, so that the
// picture does not stand still meanwhile: what partners will do and what the bell
// then brings, or what the computer would do in somebody's place.
import { ahead, plan } from "./partner.js";
import { BELLS } from "./rules.js";

onmessage = ({ data: { key, s, floor, hint } }) => {
    if (hint === undefined) { postMessage({ key, ...ahead(s, floor) }); return; }
    let x = 7; const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    postMessage({ key, hint: plan(floor, hint, BELLS - s.bell, 1, draw) });
};
