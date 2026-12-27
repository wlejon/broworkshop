// draft.js — the plan one is making: sets of one's own made of pieces from the
// table and the hand. The table goes on changing under it. Pieces never leave the
// table, so a plan is never lost: what others moved shows as sets left incomplete.
import { kindOf, remains, withPlan } from '/lib/together/table.js';

export class Draft {
    constructor() { this.sets = []; this.past = []; }

    get empty() { return !this.sets.length; }
    keep() { this.past.push(this.sets.map((s) => [...s])); if (this.past.length > 60) this.past.shift(); }
    undo() { if (this.past.length) this.sets = this.past.pop(); }
    clear() { this.sets = []; this.past = []; }

    /**
     * Puts pieces with the set that `beside` is in, or into a set of their own.
     * @param {number[]} ids
     * @param {number|null} beside a piece of that set
     * @param {number[][]} table
     */
    put(ids, beside, table) {
        this.keep();
        const moving = new Set(ids);
        let to = null;
        if (beside !== null) {
            to = this.sets.find((s) => s.includes(beside));
            if (!to) {
                const shown = withPlan(table, this.sets).find((s) => s.ids.includes(beside));
                to = shown ? [...shown.ids] : [beside];
                this.sets.push(to);
            }
        }
        this.sets = this.sets.flatMap((s) => (s === to ? [s] : remains(s, moving)));
        if (to) { for (const id of ids) if (!to.includes(id)) to.push(id); } else this.sets.push([...ids]);
        this.tidy(table);
    }

    /** Pieces go back to where they were: the hand, or their set on the table. */
    back(ids, table) {
        this.keep();
        const gone = new Set(ids);
        this.sets = this.sets.flatMap((s) => remains(s, gone));
        this.tidy(table);
    }

    /** A set that is just as it lies on the table is no part of a plan. */
    tidy(table) {
        const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
        this.sets = this.sets.filter((s) => s.length && !table.some((t) => same(s, t)));
    }

    /** After somebody else landed, or a round began: only pieces that are still there. */
    follow(table, hand) {
        const there = new Set([...table.flat(), ...hand]);
        this.sets = this.sets.map((s) => s.filter((id) => there.has(id)));
        this.tidy(table);
    }

    /** { ready, laid, bad }: whether it would land, how many pieces of the hand it lays, the sets that are none. */
    state(table, hand) {
        const own = new Set(hand), laid = this.sets.flat().filter((id) => own.has(id)).length;
        const bad = withPlan(table, this.sets).filter((s) => !kindOf(s.ids)).map((s) => s.ids);
        return { ready: laid > 0 && !bad.length, laid, bad };
    }
}
