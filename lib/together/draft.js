// draft.js — the plan one is making: sets of one's own made of pieces from the
// table and the hand. The table goes on changing under it. Pieces never leave the
// table, so a plan is never lost: what others moved shows as sets left incomplete.
import { kindOf, remains, withPlan } from './table.js';

export class Draft {
    /** @param {{ remake?: boolean }} [o] `remake`: a plan may lay nothing of the hand */
    constructor({ remake = false } = {}) { this.sets = []; this.past = []; this.remake = remake; }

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

    /**
     * A part of the plan that can land by itself, whatever is unfinished besides: one
     * set, or several that share what they take apart. Null when there is none.
     */
    part(table, hand) {
        const good = (plan) => (this.look(table, hand, plan).ready ? plan : null);
        for (const s of this.sets) if (good([s])) return [s];
        const left = new Set(this.sets);
        while (left.size) {
            const [first] = left, plan = [first], touched = new Set();
            left.delete(first);
            for (let i = 0; i < plan.length; i++) for (const t of table) if (!touched.has(t) && plan[i].some((id) => t.includes(id))) {
                touched.add(t);
                for (const o of left) if (o.some((id) => t.includes(id))) { left.delete(o); plan.push(o); }
            }
            if (good(plan)) return plan;
        }
        return null;
    }

    /** { ready, laid, bad }: whether a plan would land, how many pieces of the hand it lays, the sets that are none. */
    look(table, hand, plan = this.sets) {
        const own = new Set(hand), laid = plan.flat().filter((id) => own.has(id)).length;
        const bad = withPlan(table, plan).filter((s) => !kindOf(s.ids)).map((s) => s.ids);
        return { ready: (laid > 0 || this.remake && plan.length > 0) && !bad.length, laid, bad };
    }
}
