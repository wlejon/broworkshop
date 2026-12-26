// Shared by the nav-lab tests: get to a control the way a user would, by
// turning to its topic first.
import { q, clickOn } from "/lib/kit/test.js";

export function reveal(sel) {
    const row = q(sel).closest('[data-topic]');
    if (row && row.hidden) turnTo(row.dataset.topic);
}

export function turnTo(topic) { clickOn(`#topics [data-value="${topic}"]`); }

export function reach(sel) {
    reveal(sel);
    clickOn(sel);
}
