// progress.js — how far a thing has come that is being made, as a panel the
// pages show (hands.js): what is written of it, how its trial in the chamber
// went, and where it is then.

/** The stations a thing goes through, in their order, as they are called on the panel. */
const STATIONS = { written: 'Written', trial: 'Trial', size: 'Size', triangles: 'Triangles', satchel: 'Satchel', stands: 'Valley' };

/** The progress of one thing after another; `tell(panel)` is called with { title, rows, done } each time there is more, and with null once there is nothing to show. */
export function createProgress(tell) {
    let name = null, at = {};
    const told = (done = false) => tell({ title: name.replace(/^./, (c) => c.toUpperCase()), rows: Object.entries(STATIONS).filter(([k]) => at[k] !== undefined).map(([k, label]) => [label, at[k]]), done });
    return {
        /** `station` is as `says`; of a thing by another name than the last, it is the first that is told. `done`: there is no more to come. */
        step(of, says, done = false) {
            if (of !== name) { name = of; at = {}; }
            Object.assign(at, says);
            told(done);
        },
        /** Nothing is being made any more: what was begun and not ended goes. */
        end() { if (name && !at.over) tell(null); name = null; at = {}; },
        /** What it was last about is done, and stays to be read for a while. */
        done(of, says) { this.step(of, { ...says, over: true }, true); },
    };
}
