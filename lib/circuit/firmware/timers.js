// lib/circuit/firmware/timers.js — the timers of the AVRs. One is not stepped but brought to a time: run(cycle) goes
// from one count at which something happens to the next, and what happens there takes effect as the count is left.

const EIGHT = [['normal', 'max'], ['phase', 'max'], ['ctc', 'a'], ['fast', 'max'], ['normal', 'max'], ['phase', 'a'], ['normal', 'max'], ['fast', 'a']];
const SIXTEEN = [['normal', 'max'], ['phase', 0xFF], ['phase', 0x1FF], ['phase', 0x3FF], ['ctc', 'a'], ['fast', 0xFF], ['fast', 0x1FF], ['fast', 0x3FF], ['phase', 'i'], ['phase', 'a'], ['phase', 'i'], ['phase', 'a'], ['ctc', 'i'], ['normal', 'max'], ['fast', 'i'], ['fast', 'a']];
/** What the bits CS of most timers divide by; null is a clock from a pin. */
export const SLOW = [0, 1, 8, 64, 256, 1024, null, null];

/** A timer with two compare outputs. */
export class Timer {
    /**
     * `name` is 't0' to 't2'; `a` and `b` its control registers; `bits` where compare A, B and the overflow are in
     * `flags` and `mask`; `limit` a register with the top, and `first` what it has after a reset.
     */
    constructor(chip, { name, a, b, flags, mask, bits = [1, 2, 0], wide = false, count, compare, limit = null, first = 0, pins, divs = SLOW }) {
        Object.assign(this, { chip, name, a, b, flags, mask, bits, wide, first, pins, divs, max: wide ? 0xFFFF : 0xFF });
        this.clear();
        const { data, onRead, onWrite } = chip, now = () => this.run(chip.cycles);
        for (const r of [a, b]) onWrite[r] = (v) => { now(); data[r] = v; this.setup(); };
        const setCount = (v) => { now(); this.count = v; this.plan(); }, setCompare = (k, v) => { now(); this.next[k] = v; if (this.kind === 'normal' || this.kind === 'ctc') this.ocr[k] = v; this.plan(); }, setLimit = (v) => { now(); this.icr = v; this.plan(); };
        if (!wide) {
            onRead[count] = () => { now(); return this.count; }; onWrite[count] = setCount;
            compare.forEach((r, k) => { onRead[r] = () => this.next[k]; onWrite[r] = (v) => setCompare(k, v); });
            if (limit) { onRead[limit] = () => this.icr; onWrite[limit] = setLimit; }
        } else {
            // Two bytes go through one that waits: the high one is written first and read last.
            const pair = (low, get, set) => { onRead[low] = () => { const v = get(); this.temp = v >> 8; return v & 255; }; onRead[low + 1] = () => this.temp; onWrite[low + 1] = (v) => { this.temp = v; }; onWrite[low] = (v) => set((this.temp << 8) | v); };
            pair(count, () => { now(); return this.count; }, setCount);
            compare.forEach((r, k) => { pair(r, () => this.next[k], (v) => setCompare(k, v)); onRead[r + 1] = () => this.next[k] >> 8; });
            pair(limit, () => this.icr, setLimit);
        }
        chip.units.push(this);
    }
    clear() { this.count = 0; this.down = false; this.tick = 0; this.ocr = [0, 0]; this.next = [0, 0]; this.icr = this.first; this.temp = 0; this.out = [0, 0]; this.div = 0; this.kind = 'normal'; this.goal = 'max'; this.com = [0, 0]; this.due = Infinity; }
    get top() { return this.goal === 'max' ? this.max : this.goal === 'a' ? this.ocr[0] : this.goal === 'i' ? this.icr : this.goal; }
    /** What its control registers ask for: { kind, goal, div, com }. */
    asked() {
        const { data } = this.chip, a = data[this.a], b = data[this.b], n = (a & 3) | ((b >> 1) & (this.wide ? 12 : 4)), [kind, goal] = (this.wide ? SIXTEEN : EIGHT)[n];
        return { kind, goal, div: this.divs[b & 7], com: [a >> 6, (a >> 4) & 3].map((c, k) => (c === 1 && (kind === 'fast' || kind === 'phase') && (k || goal !== 'a') ? 0 : c)) };
    }
    setup() {
        const { kind, goal, div, com } = this.asked();
        Object.assign(this, { kind, goal, com });
        if (div === null) this.chip.note('A timer is clocked from a pin, which is not simulated: it stands still');
        if (div !== this.div) { this.div = div || 0; this.tick = this.div ? Math.floor(this.chip.cycles / this.div) : 0; }
        if (kind === 'normal' || kind === 'ctc') this.ocr = [...this.next];
        if (kind !== 'phase') this.down = false;
        com.forEach((c, k) => this.chip.ports.take(this.pins[k], this.name, c ? this.out[k] : null));
        this.plan();
    }
    /** How many ticks until it leaves the next count at which something happens, and that count. */
    ahead() {
        const { count, ocr, top, max, down } = this;
        let v = down ? 0 : count <= top ? top : this.kind === 'phase' ? count : max;
        for (const o of ocr) if (down ? o <= count && o > v : o >= count && o < v) v = o;
        return [Math.abs(v - count) + 1, v];
    }
    run(cycle) {
        if (!this.div) return;
        const target = Math.floor(cycle / this.div);
        while (this.tick < target) {
            const [n, v] = this.ahead();
            if (target - this.tick < n) { this.count += (this.down ? -1 : 1) * (target - this.tick); this.tick = target; return; }
            this.tick += n; this.count = v;
            this.leave(this.tick * this.div);
        }
    }
    leave(at) {
        const { kind, top, max } = this, v = this.count, { data } = this.chip, raise = (what) => { const bit = 1 << this.bits[what]; data[this.flags] |= bit; if (data[this.mask] & bit) this.chip.look = true; };
        // At the ends of a slope it already goes the other way.
        const falling = kind === 'phase' && (v === top || (this.down && v !== 0));
        for (const k of [0, 1]) if (this.ocr[k] === v) {
            raise(k);
            const c = this.com[k];
            if (c === 1) this.out[k] ^= 1; else if (c) this.out[k] = kind === 'phase' ? (c === 2 ? (falling ? 1 : 0) : falling ? 0 : 1) : c === 2 ? 0 : 1;
        }
        if (kind === 'phase') {
            if (v >= top && !this.down) { this.down = true; this.ocr = [...this.next]; this.count = Math.max(0, v - 1); } else if (this.down && v === 0) { this.down = false; raise(2); this.count = Math.min(1, top); } else this.count = v + (this.down ? -1 : 1);
        } else if (v === top || v === max) {
            this.count = 0;
            if (kind !== 'ctc' || v === max) raise(2);
            if (kind === 'fast') { this.ocr = [...this.next]; this.com.forEach((c, k) => { if (c > 1) this.out[k] = c === 2 ? 1 : 0; }); }
        } else this.count = v + 1;
        this.com.forEach((c, k) => { if (c) this.chip.ports.take(this.pins[k], this.name, this.out[k], at); });
    }
    /** It wakes the core only where an interrupt or a pin waits for it. */
    plan() {
        const all = this.bits.reduce((s, b) => s | (1 << b), 0), wanted = this.div && ((this.chip.data[this.mask] & all) || this.com[0] || this.com[1]);
        this.due = wanted ? (this.tick + this.ahead()[0]) * this.div : Infinity;
        this.chip.plan();
    }
    fire(at) { this.run(at); this.plan(); }
}

/** Timer 1 of the small ATtinys: eight bits, a top of its own in OCR1C, and dividers from 1 to 16384. */
export class Quick extends Timer {
    asked() {
        const { data } = this.chip, a = data[this.a], g = data[this.b], cs = a & 15, wave = a & 0x40 || g & 0x40, com = [wave && !(a & 0x40) ? 0 : (a >> 4) & 3, wave && !(g & 0x40) ? 0 : (g >> 4) & 3];
        if (wave && com.includes(1)) this.chip.note('Timer 1 is to drive a pin and its opposite: the opposite one is not simulated');
        return { kind: wave ? 'fast' : a & 0x80 ? 'ctc' : 'normal', goal: wave || a & 0x80 ? 'i' : 'max', div: cs ? 2 ** (cs - 1) : 0, com: com.map((c) => (wave && c === 1 ? 2 : c)) };
    }
}

/** Joins timers to the registers of their flags and their interrupts, which several may share. */
export function joint(chip, flags, mask, timers) {
    const { data, onRead, onWrite } = chip, now = () => timers.forEach((t) => t.run(chip.cycles)), plan = () => timers.forEach((t) => t.plan());
    chip.strobes.add(flags);
    onRead[flags] = () => { now(); return data[flags]; };
    onWrite[flags] = (v) => { now(); data[flags] &= ~v; plan(); };
    onWrite[mask] = (v) => { now(); data[mask] = v; chip.look = true; plan(); };
}
