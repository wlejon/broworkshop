// lib/circuit/firmware/avr.js — the core of an 8-bit AVR (AVRe+: a 16-bit program counter, with MUL and MOVW): its
// instructions with their flags and cycles, its stack and its interrupts. What is around the core is in chip.js.
//
//   const c = new Avr({ flash: 32768, ram: 2048 });
//   c.load(bytes);  c.run(1000);  c.data[24];  c.pc;  c.cycles;
//
// `data` is the data space as the instructions address it: the 32 registers, the I/O registers from 0x20, RAM from
// `io`, 0x100 or 0x60. A register that does something has a hook: onRead[address]() gives its value, onWrite[address](value) takes it.
// Units have { due, fire(due) }: `fire` is called when `cycles` has come to `due`. `lines` are the interrupts, in the
// order of their vectors: { vector, flag, bit, mask, on, keep }: pending while bit `bit` of register `flag` and bit
// `on` of register `mask` are both set. Entering one clears its flag, unless `keep`.

const NOP = 1, MOVW = 2, MULS = 3, MULSU = 4, FMUL = 5, FMULS = 6, FMULSU = 7, CPC = 8, SBC = 9, ADD = 10, CPSE = 11, CP = 12, SUB = 13, ADC = 14, AND = 15, EOR = 16, OR = 17, MOV = 18, CPI = 19, SBCI = 20, SUBI = 21, ORI = 22, ANDI = 23,
    LDDY = 24, LDDZ = 25, STDY = 26, STDZ = 27, LDS = 28, LDZP = 29, LDZM = 30, LPM = 31, LPMP = 32, LDYP = 33, LDYM = 34, LDX = 35, LDXP = 36, LDXM = 37, POP = 38, STS = 39, STZP = 40, STZM = 41, STYP = 42, STYM = 43, STX = 44, STXP = 45, STXM = 46, PUSH = 47,
    COM = 48, NEG = 49, SWAP = 50, INC = 51, ASR = 52, LSR = 53, ROR = 54, DEC = 55, BSET = 56, BCLR = 57, IJMP = 58, ICALL = 59, RET = 60, RETI = 61, SLEEP = 62, BREAK = 63, WDR = 64, SPM = 65, JMP = 66, CALL = 67, ADIW = 68, SBIW = 69,
    CBI = 70, SBIC = 71, SBI = 72, SBIS = 73, MUL = 74, IN = 75, OUT = 76, RJMP = 77, RCALL = 78, LDI = 79, BRBS = 80, BRBC = 81, BLD = 82, BST = 83, SBRC = 84, SBRS = 85, BAD = 86;

const TWO = [CPC, SBC, ADD, CPSE, CP, SUB, ADC, 0, AND, EOR, OR, MOV], LOADS = [LDS, LDZP, LDZM, BAD, LPM, LPMP, BAD, BAD, BAD, LDYP, LDYM, BAD, LDX, LDXP, LDXM, POP], STORES = [STS, STZP, STZM, BAD, BAD, BAD, BAD, BAD, BAD, STYP, STYM, BAD, STX, STXP, STXM, PUSH], ONE = [COM, NEG, SWAP, INC, BAD, ASR, LSR, ROR, BAD, BAD, DEC];
const PLAIN = { 0x9409: IJMP, 0x9509: ICALL, 0x9508: RET, 0x9518: RETI, 0x9588: SLEEP, 0x9598: BREAK, 0x95A8: WDR, 0x95C8: LPM, 0x95E8: SPM };

/** What only the larger ones have. */
const LARGE = new Set([MUL, MULS, MULSU, FMUL, FMULS, FMULSU, JMP, CALL]);

/** An instruction by its word: [what, a, b]; `next` is the word after it, `pc` its place, for jumps. */
function decode(w, next, pc) {
    const d = (w >> 4) & 31, r = (w & 15) | ((w >> 5) & 16), h = 16 + ((w >> 4) & 15), k = ((w >> 4) & 0xF0) | (w & 15), bit = w & 7;
    if (w === 0) return [NOP, 0, 0];
    switch (w >> 12) {
        case 0: case 1: case 2:
            if (w >> 8 === 1) return [MOVW, ((w >> 4) & 15) * 2, (w & 15) * 2];
            if (w >> 8 === 2) return [MULS, h, 16 + (w & 15)];
            if (w >> 8 === 3) return [[MULSU, FMUL, FMULS, FMULSU][((w >> 6) & 2) | ((w >> 3) & 1)], 16 + ((w >> 4) & 7), 16 + (w & 7)];
            return w < 0x0400 ? [BAD, 0, 0] : w >> 10 === 8 ? [AND, d, r] : [w >> 10 < 8 ? TWO[(w >> 10) - 1] : TWO[w >> 10], d, r];
        case 3: return [CPI, h, k];
        case 4: return [SBCI, h, k];
        case 5: return [SUBI, h, k];
        case 6: return [ORI, h, k];
        case 7: return [ANDI, h, k];
        case 8: case 10: { const q = (w & 7) | ((w >> 7) & 0x18) | ((w >> 8) & 0x20); return [w & 0x200 ? (w & 8 ? STDY : STDZ) : w & 8 ? LDDY : LDDZ, d, q]; }
        case 9:
            if (w < 0x9200) return [LOADS[w & 15], d, next];
            if (w < 0x9400) return [STORES[w & 15], d, next];
            if (w < 0x9600) {
                if (PLAIN[w]) return [PLAIN[w], 0, 0];
                if ((w & 0xFF8F) === 0x9408) return [BSET, (w >> 4) & 7, 0];
                if ((w & 0xFF8F) === 0x9488) return [BCLR, (w >> 4) & 7, 0];
                if ((w & 0xE) === 0xC) return [JMP, next, 0];
                if ((w & 0xE) === 0xE) return [CALL, next, 0];
                return [ONE[w & 15] || BAD, d, 0];
            }
            if (w < 0x9800) return [w < 0x9700 ? ADIW : SBIW, 24 + 2 * ((w >> 4) & 3), (w & 15) | ((w >> 2) & 0x30)];
            if (w < 0x9C00) return [[CBI, SBIC, SBI, SBIS][(w >> 8) & 3], 0x20 + ((w >> 3) & 31), bit];
            return [MUL, d, r];
        case 11: return [w & 0x800 ? OUT : IN, d, 0x20 + ((w & 15) | ((w >> 5) & 0x30))];
        case 12: case 13: return [w >> 12 === 12 ? RJMP : RCALL, pc + 1 + ((w << 20) >> 20), 0];
        case 14: return [LDI, h, k];
        default:
            if (w < 0xF800) return [w & 0x400 ? BRBC : BRBS, bit, pc + 1 + ((w << 22) >> 25)];
            return w & 8 ? [BAD, 0, 0] : [[BLD, BST, SBRC, SBRS][(w >> 9) & 3], d, bit];
    }
}
/** Whether an instruction has a second word. */
const wide = (w) => (w & 0xFC0F) === 0x9000 || (w & 0xFE0C) === 0x940C;

// The status register: C 1, Z 2, N 4, V 8, S 16, H 32, T 64, I 128.
const logic = (s, r) => (s & 0xE1) | (r === 0 ? 2 : 0) | (r & 128 ? 20 : 0);
const sum = (s, d, r, x) => { const y = x & 255, n = y >> 7, v = ((~(d ^ r) & (d ^ y)) >> 7) & 1; return (s & 0xC0) | (((d ^ r ^ x) & 16) << 1) | (x > 255 ? 1 : 0) | (y === 0 ? 2 : 0) | (n << 2) | (v << 3) | ((n ^ v) << 4); };
const less = (s, d, r, x, zero) => { const y = x & 255, n = y >> 7, v = (((d ^ r) & (d ^ y)) >> 7) & 1; return (s & 0xC0) | (((d ^ r ^ x) & 16) << 1) | (x < 0 ? 1 : 0) | (y === 0 ? zero : 0) | (n << 2) | (v << 3) | ((n ^ v) << 4); };
const shifted = (s, r, c) => { const n = r >> 7; return (s & 0xE0) | c | (r === 0 ? 2 : 0) | (n << 2) | ((n ^ c) << 3) | (c << 4); };
const word = (s, y, v, c) => { const n = y >> 15; return (s & 0xE0) | c | (y === 0 ? 2 : 0) | (n << 2) | (v << 3) | ((n ^ v) << 4); };

export class Avr {
    /** `io` is where the RAM begins; a `small` one has no MUL, JMP and CALL, and vectors of one word. */
    constructor({ flash = 32768, ram = 2048, io = 0x100, small = false, vectorWords = small ? 1 : 2 } = {}) {
        this.words = new Uint16Array(flash / 2); this.op = new Uint8Array(flash / 2); this.A = new Int32Array(flash / 2); this.B = new Int32Array(flash / 2);
        this.io = io; this.small = small;
        this.data = new Uint8Array(io + ram); this.onRead = new Array(io).fill(null); this.onWrite = new Array(io).fill(null); this.strobes = new Set();
        this.vectorWords = vectorWords; this.units = []; this.lines = []; this.notes = [];
        this.onRead[0x5D] = () => this.sp & 255; this.onRead[0x5E] = () => this.sp >> 8; this.onRead[0x5F] = () => this.sreg;
        this.onWrite[0x5D] = (v) => { this.sp = (this.sp & 0xFF00) | v; }; this.onWrite[0x5E] = (v) => { this.sp = (this.sp & 255) | (v << 8); }; this.onWrite[0x5F] = (v) => { this.sreg = v; this.look = true; };
        this.words.fill(0xFFFF);
        this.cycles = 0;
        this.reset();
    }
    note(text) { if (!this.notes.includes(text)) this.notes.push(text); }

    /** Puts a program into the flash, from its first byte, and starts it. */
    load(bytes) {
        if (bytes.length > this.words.length * 2) throw new RangeError(`firmware: the program has ${bytes.length} bytes, and there is room for ${this.words.length * 2}`);
        this.words.fill(0xFFFF); this.op.fill(0);
        for (let i = 0; i < bytes.length; i += 2) this.words[i >> 1] = bytes[i] | ((i + 1 < bytes.length ? bytes[i + 1] : 255) << 8);
        this.size = bytes.length;
        this.reset();
        return this;
    }
    /** As after the power comes on; the time goes on. */
    reset() {
        this.pc = 0; this.sreg = 0; this.sp = this.data.length - 1; this.lowest = this.sp; this.asleep = false; this.fault = null; this.look = false; this.wait = 0; this.next = Infinity;
        this.data.fill(0, 0x20, this.io);
    }
    /** What WDR does, and whether SLEEP does something: 0 no, 1 an idle sleep, 2 a deeper one. */
    wdr() {}
    get rests() { const v = this.data[0x53]; return v & 1 ? (v & 14 ? 2 : 1) : 0; }
    /** Where the stack came to at its deepest, in bytes. */
    get deepest() { return this.data.length - 1 - this.lowest; }

    read(at) {
        if (at < this.io) { const f = at >= 32 ? this.onRead[at] : null; return f ? f() : this.data[at]; }
        if (at >= this.data.length) { this.note(`The program reads at 0x${at.toString(16)}, which is beyond the RAM`); return 0; }
        return this.data[at];
    }
    write(at, v) {
        if (at < this.io) { const f = at >= 32 ? this.onWrite[at] : null; if (f) f(v); else this.data[at] = v; return; }
        if (at >= this.data.length) { this.note(`The program writes at 0x${at.toString(16)}, which is beyond the RAM`); return; }
        this.data[at] = v;
    }
    push(v) { if (this.sp >= this.io && this.sp < this.data.length) this.data[this.sp] = v; else this.stop(`the stack is at 0x${this.sp.toString(16)}, outside the RAM`); this.sp = (this.sp - 1) & 0xFFFF; if (this.sp < this.lowest) this.lowest = this.sp; }
    pop() { this.sp = (this.sp + 1) & 0xFFFF; if (this.sp < this.io || this.sp >= this.data.length) { this.stop(`more is taken from the stack than was put there: it is at 0x${this.sp.toString(16)}`); return 0; } return this.data[this.sp]; }
    stop(why) { if (!this.fault) this.fault = `At 0x${(this.pc * 2).toString(16)}: ${why}`; }

    /** When the next unit is due. To be called whenever a `due` was changed. */
    plan() { let n = Infinity; for (const u of this.units) if (u.due < n) n = u.due; this.next = n; }
    /** Sets a flag; `look` has the core see to interrupts before its next instruction. */
    raise(flag, bit) { this.data[flag] |= 1 << bit; this.look = true; }
    pending() { const { data } = this; return this.lines.find((l) => (data[l.flag] >> l.bit) & (data[l.mask] >> l.on) & 1); }

    /** What is due, and interrupts. True where there is nothing to carry out: it sleeps. */
    attend(limit) {
        while (this.cycles >= this.next) { for (const u of this.units) if (u.due <= this.cycles) u.fire(u.due); this.plan(); }
        // The instruction after SEI and RETI is carried out before any interrupt.
        if (this.wait) { this.wait = 0; return false; }
        const l = this.sreg & 128 ? this.pending() : null;
        if (l) {
            if (!l.keep) this.data[l.flag] &= ~(1 << l.bit);
            if (l.enter) l.enter();
            this.push(this.pc & 255); this.push(this.pc >> 8);
            this.pc = l.vector * this.vectorWords; this.sreg &= 127; this.cycles += this.asleep ? 8 : 4; this.asleep = false; this.look = false;
            return false;
        }
        if (this.asleep) { this.cycles = Math.max(this.cycles + 1, Math.min(limit, this.next)); return true; }
        this.look = false;
        return false;
    }

    /** Runs until `cycles` has come to `limit`, or a fault stops it. */
    run(limit) {
        const { data: R, words, op, A, B } = this, last = words.length - 1;
        while (this.cycles < limit && !this.fault) {
            if ((this.look || this.cycles >= this.next) && this.attend(limit)) continue;
            const pc = this.pc;
            if (op[pc] === 0) { const i = decode(words[pc], words[(pc + 1) & last], pc); op[pc] = this.small && LARGE.has(i[0]) ? BAD : i[0]; A[pc] = i[1]; B[pc] = i[2]; }
            const a = A[pc], b = B[pc];
            let to = pc + 1, c = 1;
            switch (op[pc]) {
                case NOP: case BREAK: break;
                case WDR: this.wdr(); break;
                case MOVW: R[a] = R[b]; R[a + 1] = R[b + 1]; break;
                case MULS: this.product(((R[a] << 24) >> 24) * ((R[b] << 24) >> 24), 0); c = 2; break;
                case MULSU: this.product(((R[a] << 24) >> 24) * R[b], 0); c = 2; break;
                case FMUL: this.product(R[a] * R[b], 1); c = 2; break;
                case FMULS: this.product(((R[a] << 24) >> 24) * ((R[b] << 24) >> 24), 1); c = 2; break;
                case FMULSU: this.product(((R[a] << 24) >> 24) * R[b], 1); c = 2; break;
                case MUL: this.product(R[a] * R[b], 0); c = 2; break;
                case ADD: { const x = R[a] + R[b]; this.sreg = sum(this.sreg, R[a], R[b], x); R[a] = x; break; }
                case ADC: { const x = R[a] + R[b] + (this.sreg & 1); this.sreg = sum(this.sreg, R[a], R[b], x); R[a] = x; break; }
                case SUB: { const x = R[a] - R[b]; this.sreg = less(this.sreg, R[a], R[b], x, 2); R[a] = x; break; }
                case SBC: { const x = R[a] - R[b] - (this.sreg & 1); this.sreg = less(this.sreg, R[a], R[b], x, this.sreg & 2); R[a] = x; break; }
                case CP: this.sreg = less(this.sreg, R[a], R[b], R[a] - R[b], 2); break;
                case CPC: this.sreg = less(this.sreg, R[a], R[b], R[a] - R[b] - (this.sreg & 1), this.sreg & 2); break;
                case SUBI: { const x = R[a] - b; this.sreg = less(this.sreg, R[a], b, x, 2); R[a] = x; break; }
                case SBCI: { const x = R[a] - b - (this.sreg & 1); this.sreg = less(this.sreg, R[a], b, x, this.sreg & 2); R[a] = x; break; }
                case CPI: this.sreg = less(this.sreg, R[a], b, R[a] - b, 2); break;
                case AND: R[a] &= R[b]; this.sreg = logic(this.sreg, R[a]); break;
                case EOR: R[a] ^= R[b]; this.sreg = logic(this.sreg, R[a]); break;
                case OR: R[a] |= R[b]; this.sreg = logic(this.sreg, R[a]); break;
                case ORI: R[a] |= b; this.sreg = logic(this.sreg, R[a]); break;
                case ANDI: R[a] &= b; this.sreg = logic(this.sreg, R[a]); break;
                case MOV: R[a] = R[b]; break;
                case LDI: R[a] = b; break;
                case COM: R[a] = 255 - R[a]; this.sreg = logic(this.sreg, R[a]) | 1; break;
                case NEG: { const x = -R[a]; this.sreg = less(this.sreg, 0, R[a], x, 2); R[a] = x; break; }
                case SWAP: R[a] = (R[a] << 4) | (R[a] >> 4); break;
                case INC: { const y = (R[a] + 1) & 255, n = y >> 7, v = y === 128 ? 1 : 0; R[a] = y; this.sreg = (this.sreg & 0xE1) | (y === 0 ? 2 : 0) | (n << 2) | (v << 3) | ((n ^ v) << 4); break; }
                case DEC: { const y = (R[a] - 1) & 255, n = y >> 7, v = y === 127 ? 1 : 0; R[a] = y; this.sreg = (this.sreg & 0xE1) | (y === 0 ? 2 : 0) | (n << 2) | (v << 3) | ((n ^ v) << 4); break; }
                case ASR: { const o = R[a] & 1; R[a] = (R[a] >> 1) | (R[a] & 128); this.sreg = shifted(this.sreg, R[a], o); break; }
                case LSR: { const o = R[a] & 1; R[a] >>= 1; this.sreg = shifted(this.sreg, R[a], o); break; }
                case ROR: { const o = R[a] & 1; R[a] = (R[a] >> 1) | ((this.sreg & 1) << 7); this.sreg = shifted(this.sreg, R[a], o); break; }
                case ADIW: { const x = R[a] | (R[a + 1] << 8), y = (x + b) & 0xFFFF; R[a] = y; R[a + 1] = y >> 8; this.sreg = word(this.sreg, y, (~x & y) >> 15 & 1, (x & ~y) >> 15 & 1); c = 2; break; }
                case SBIW: { const x = R[a] | (R[a + 1] << 8), y = (x - b) & 0xFFFF; R[a] = y; R[a + 1] = y >> 8; this.sreg = word(this.sreg, y, (x & ~y) >> 15 & 1, (~x & y) >> 15 & 1); c = 2; break; }
                case LDDY: R[a] = this.read(((R[28] | (R[29] << 8)) + b) & 0xFFFF); c = 2; break;
                case LDDZ: R[a] = this.read(((R[30] | (R[31] << 8)) + b) & 0xFFFF); c = 2; break;
                case STDY: this.write(((R[28] | (R[29] << 8)) + b) & 0xFFFF, R[a]); c = 2; break;
                case STDZ: this.write(((R[30] | (R[31] << 8)) + b) & 0xFFFF, R[a]); c = 2; break;
                case LDS: R[a] = this.read(b); to = pc + 2; c = 2; break;
                case STS: this.write(b, R[a]); to = pc + 2; c = 2; break;
                case LDX: R[a] = this.read(R[26] | (R[27] << 8)); c = 2; break;
                case LDXP: R[a] = this.read(this.step(26, 0, 1)); c = 2; break;
                case LDXM: R[a] = this.read(this.step(26, -1, 0)); c = 2; break;
                case LDYP: R[a] = this.read(this.step(28, 0, 1)); c = 2; break;
                case LDYM: R[a] = this.read(this.step(28, -1, 0)); c = 2; break;
                case LDZP: R[a] = this.read(this.step(30, 0, 1)); c = 2; break;
                case LDZM: R[a] = this.read(this.step(30, -1, 0)); c = 2; break;
                case STX: this.write(R[26] | (R[27] << 8), R[a]); c = 2; break;
                case STXP: this.write(this.step(26, 0, 1), R[a]); c = 2; break;
                case STXM: this.write(this.step(26, -1, 0), R[a]); c = 2; break;
                case STYP: this.write(this.step(28, 0, 1), R[a]); c = 2; break;
                case STYM: this.write(this.step(28, -1, 0), R[a]); c = 2; break;
                case STZP: this.write(this.step(30, 0, 1), R[a]); c = 2; break;
                case STZM: this.write(this.step(30, -1, 0), R[a]); c = 2; break;
                case LPM: R[a] = this.flash(R[30] | (R[31] << 8)); c = 3; break;
                case LPMP: R[a] = this.flash(this.step(30, 0, 1)); c = 3; break;
                case SPM: this.note('The program writes its own flash, which is not simulated'); break;
                case PUSH: this.push(R[a]); c = 2; break;
                case POP: R[a] = this.pop(); c = 2; break;
                case BSET: this.sreg |= 1 << a; if (a === 7) { this.look = true; this.wait = 1; } break;
                case BCLR: this.sreg &= ~(1 << a); break;
                case BLD: R[a] = this.sreg & 64 ? R[a] | (1 << b) : R[a] & ~(1 << b); break;
                case BST: this.sreg = (this.sreg & ~64) | (((R[a] >> b) & 1) << 6); break;
                case IN: R[a] = this.read(b); break;
                case OUT: this.write(b, R[a]); break;
                // At a register of flags or a PIN these write their one bit alone.
                case SBI: this.write(a, this.strobes.has(a) ? 1 << b : this.read(a) | (1 << b)); c = 2; break;
                case CBI: if (!this.strobes.has(a)) this.write(a, this.read(a) & ~(1 << b)); c = 2; break;
                case SBIC: if (!((this.read(a) >> b) & 1)) { c = wide(words[to & last]) ? 3 : 2; to += c - 1; } break;
                case SBIS: if ((this.read(a) >> b) & 1) { c = wide(words[to & last]) ? 3 : 2; to += c - 1; } break;
                case SBRC: if (!((R[a] >> b) & 1)) { c = wide(words[to & last]) ? 3 : 2; to += c - 1; } break;
                case SBRS: if ((R[a] >> b) & 1) { c = wide(words[to & last]) ? 3 : 2; to += c - 1; } break;
                case CPSE: if (R[a] === R[b]) { c = wide(words[to & last]) ? 3 : 2; to += c - 1; } break;
                case BRBS: if ((this.sreg >> a) & 1) { to = b; c = 2; } break;
                case BRBC: if (!((this.sreg >> a) & 1)) { to = b; c = 2; } break;
                case RJMP: to = a; c = 2; break;
                case JMP: to = a; c = 3; break;
                case IJMP: to = R[30] | (R[31] << 8); c = 2; break;
                case RCALL: this.push(to & 255); this.push(to >> 8); to = a; c = 3; break;
                case ICALL: this.push(to & 255); this.push(to >> 8); to = R[30] | (R[31] << 8); c = 3; break;
                case CALL: to = pc + 2; this.push(to & 255); this.push(to >> 8); to = a; c = 4; break;
                case RET: to = this.pop() << 8; to |= this.pop(); c = 4; break;
                case RETI: to = this.pop() << 8; to |= this.pop(); this.sreg |= 128; this.look = true; this.wait = 1; c = 4; break;
                case SLEEP: if (this.rests) { this.asleep = true; this.look = true; if (this.rests > 1) this.note('The program takes a deep sleep, which is simulated as an idle one: the timers go on'); } break;
                default: this.stop(`0x${words[pc].toString(16).padStart(4, '0')} is no instruction${words[pc] === 0xFFFF ? ': the program ran into empty flash' : this.small ? ' of this chip, which has no MUL, JMP and CALL' : ''}`); c = 0; to = pc;
            }
            if (this.fault) return this;
            this.pc = to & last; this.cycles += c;
        }
        return this;
    }

    product(x, left) { const y = (x << left) & 0xFFFF, R = this.data; R[0] = y; R[1] = y >> 8; this.sreg = (this.sreg & 0xFC) | ((x >> 15) & 1) | (y === 0 ? 2 : 0); }
    /** The pointer in registers `r`, `r` + 1, moved before and after it is used. */
    step(r, before, after) { const R = this.data, p = ((R[r] | (R[r + 1] << 8)) + before) & 0xFFFF, q = (p + after) & 0xFFFF; R[r] = q; R[r + 1] = q >> 8; return p; }
    flash(at) { const w = this.words[(at >> 1) & (this.words.length - 1)]; return at & 1 ? w >> 8 : w & 255; }
}

// ---- Programs as files ----

/** The bytes of an Intel HEX file, gaps as 0xFF. */
export function readHex(text) {
    const out = [];
    let base = 0, ended = false;
    String(text).split(/\r?\n/).forEach((line, i) => {
        const l = line.trim();
        if (!l || ended) return;
        const bytes = /^:([0-9a-f]{2})+$/i.test(l) ? l.slice(1).match(/../g).map((h) => parseInt(h, 16)) : null;
        if (!bytes || bytes.length !== bytes[0] + 5) throw new RangeError(`firmware: line ${i + 1} is not a record of Intel HEX: ${l.slice(0, 40)}`);
        if (bytes.reduce((s, b) => s + b, 0) & 255) throw new RangeError(`firmware: the sum of line ${i + 1} is wrong: the file is damaged`);
        const at = (bytes[1] << 8) | bytes[2], body = bytes.slice(4, -1);
        if (bytes[3] === 0) body.forEach((b, k) => { const p = base + at + k; if (p >= 1 << 20) throw new RangeError(`firmware: line ${i + 1} is for 0x${p.toString(16)}, which is not in the flash`); while (out.length < p) out.push(255); out[p] = b; });
        else if (bytes[3] === 1) ended = true;
        else if (bytes[3] === 2) base = ((body[0] << 8) | body[1]) * 16;
        else if (bytes[3] === 4) base = ((body[0] << 8) | body[1]) * 65536;
    });
    if (!ended) throw new RangeError('firmware: the HEX file has no end record: it was cut off');
    return Uint8Array.from(out);
}
/** Bytes as an Intel HEX file. */
export function writeHex(bytes) {
    const record = (at, type, body) => { const all = [body.length, (at >> 8) & 255, at & 255, type, ...body], check = -all.reduce((s, b) => s + b, 0) & 255; return `:${[...all, check].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('')}\n`; };
    let out = '';
    for (let i = 0; i < bytes.length; i += 16) out += record(i, 0, [...bytes.slice(i, i + 16)]);
    return `${out}${record(0, 1, [])}`;
}
