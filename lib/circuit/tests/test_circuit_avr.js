// The simulated chips by themselves: words, flags, cycles, timers, the serial line, SPI and the watchdog.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { assemble, CHIPS, Mega328, readHex, writeHex } from '/lib/circuit/firmware/index.js';

const words = (p) => Array.from({ length: p.bytes.length / 2 }, (_, i) => (p.bytes[2 * i] | (p.bytes[2 * i + 1] << 8)).toString(16).padStart(4, '0')).join(' ');
/** A chip that writes down when each of its pins changes. */
function recorded(text, cycles, { chip = 'ATmega328P', hertz = 16e6 } = {}) {
    const log = [], m = CHIPS[chip].make({ hertz, host: { drive: (pin, mode, at) => log.push([pin, mode, at]), level: () => true, volts: () => 0 } });
    m.load(assemble(text, { chip }).bytes).run(cycles);
    return { m, log, of: (pin) => log.filter((l) => l[0] === pin) };
}

test('words as avr-gcc writes them', () => {
    const known = [['sbi DDRB, 5', '9a25'], ['cbi PORTB, 5', '982d'], ['ldi r24, 0xFF', 'ef8f'], ['out SPL, r28', 'bfcd'], ['out SPH, r29', 'bfde'], ['clr r1', '2411'], ['out SREG, r1', 'be1f'], ['in r0, SREG', 'b60f'], ['sts 0x0100, r24', '9380 0100'], ['call 0x40', '940e 0040'], ['rjmp $', 'cfff'], ['adiw r24, 1', '9601'], ['lpm r0, Z+', '9005'], ['ldd r24, Y+1', '8189'], ['std Y+1, r24', '8389'], ['push r28', '93cf'], ['pop r28', '91cf'], ['movw r30, r24', '01fc'], ['brne $ - 2', 'f7e9'], ['mul r24, r22', '9f86'], ['sbrs r24, 7', 'ff87'], ['reti', '9518'], ['sei', '9478'], ['cli', '94f8']];
    for (const [text, want] of known) eq(words(assemble(text)), want, text);
    eq(words(assemble('t: .db "ab", 0\n.dw t, high(0x1234)\nldi r30, low(2 * t + 3)')), '6261 0000 0000 0012 e0e3');
    throws(() => assemble('nop\nldi r3, 1'), /Line 2: ldi takes r16 to r31/);
    throws(() => assemble('rjmp nowhere'), /no name 'nowhere'/);
});

test('Intel HEX, there and back', () => {
    const bytes = Uint8Array.from({ length: 53 }, (_, i) => (i * 37) & 255);
    eq([...readHex(writeHex(bytes))], [...bytes]);
    eq(writeHex([0x0C, 0x94]), ':020000000C945E\n:00000001FF\n');
    throws(() => readHex(':020000000C945F\n:00000001FF'), /sum of line 1/);
    throws(() => readHex(':020000000C945E\n'), /cut off/);
});

test('sums and their flags, against signed and unsigned arithmetic', () => {
    const m = new Mega328(), signed = (v) => (v > 127 ? v - 256 : v), flags = (c, y, v, h) => (c ? 1 : 0) | (y === 0 ? 2 : 0) | (y > 127 ? 4 : 0) | (v ? 8 : 0) | ((y > 127) !== v ? 16 : 0) | (h ? 32 : 0);
    let wrong = null;
    for (const [name, minus, carry] of [['add', 0, 0], ['adc', 0, 1], ['sub', 1, 0], ['sbc', 1, 1], ['cp', 1, 0], ['cpc', 1, 1]]) {
        m.load(assemble(`${name} r16, r17`).bytes);
        for (let a = 0; a < 256; a += 3) for (let b = 0; b < 256; b += 5) for (const s of [0, 1, 2, 3]) {
            const c = carry ? s & 1 : 0, x = minus ? a - b - c : a + b + c, y = x & 255, w = minus ? signed(a) - signed(b) - c : signed(a) + signed(b) + c, half = minus ? (a & 15) - (b & 15) - c < 0 : (a & 15) + (b & 15) + c > 15;
            let want = flags(x < 0 || x > 255, y, w < -128 || w > 127, half);
            // With a carry a difference is nothing only where the bytes before it were.
            if (minus && carry && !(s & 2)) want &= ~2;
            m.pc = 0; m.sreg = s; m.data[16] = a; m.data[17] = b;
            m.run(m.cycles + 1);
            if (!wrong && (m.sreg !== want || m.data[16] !== (name[0] === 'c' ? a : y))) wrong = { name, a, b, s, got: [m.data[16], m.sreg], want: [y, want] };
        }
    }
    eq(wrong, null);
});

test('words of sixteen bits, products and shifts', () => {
    const { m } = recorded(`
        ldi r24, 0xFF
        ldi r25, 0x7F
        adiw r24, 2         ; 0x8001, over the signed end
        in r2, SREG
        ldi r16, -3
        ldi r17, 100
        muls r16, r17       ; -300
        movw r4, r0
        ldi r18, 0x81
        asr r18             ; 0xC0 and a carry
        ror r18             ; 0xE0
        ldi r19, 0x0F
        swap r19
        ldi XL, low(0x200)
        ldi XH, high(0x200)
        st X+, r19
        st X, r18
        ld r6, -X
        break
        rjmp $`, 60);
    eq([m.data[24], m.data[25]], [1, 0x80]);
    eq(m.data[2] & 0x1F, 4 | 8, 'negative, and over');
    eq((m.data[4] | (m.data[5] << 8)) - 65536, -300);
    eq([m.data[18], m.data[19], m.data[6], m.data[0x201]], [0xE0, 0xF0, 0xF0, 0xE0]);
});

test('calls, the stack, and constants from the flash', () => {
    const { m } = recorded(`
            ldi ZL, low(2 * text)
            ldi ZH, high(2 * text)
            ldi YL, 0
            ldi YH, 1
            call copy
            ldi r20, 7
            rjmp $
        copy:
            push r16
        next:
            lpm r16, Z+
            st Y+, r16
            tst r16
            brne next
            pop r16
            ret
        text: .db "circuit", 0`, 400);
    eq(String.fromCharCode(...m.data.slice(0x100, 0x107)), 'circuit');
    eq([m.data[20], m.sp, m.deepest], [7, 0x8FF, 3]);
});

test('a program that runs away is stopped', () => {
    const { m } = recorded('nop\nnop', 100);
    check(/At 0x4: 0xffff is no instruction: the program ran into empty flash/.test(m.fault), m.fault);
    check(/more is taken from the stack/.test(recorded('ret', 100).m.fault), 'a return without a call');
});

test('cycles: a pin that is turned over, and a loop that waits', () => {
    const fast = recorded('sbi DDRB, 5\nloop: sbi PINB, 5\nrjmp loop', 100).of('PB5').map((l) => l[2]);
    eq(fast.slice(2, 6).map((t, i) => t - fast[i + 1]), [4, 4, 4, 4]);
    // ldi 1, then dec 1 and brne 2 a hundred times, the last brne 1, then sbi 2 and rjmp 2.
    const slow = recorded('sbi DDRB, 5\nloop: ldi r16, 100\nwait: dec r16\nbrne wait\nsbi PINB, 5\nrjmp loop', 3000).of('PB5').map((l) => l[2]);
    eq(slow[3] - slow[2], 1 + 300 - 1 + 4);
});

test('timers: a square wave, and pulse widths of both kinds', () => {
    const square = recorded(`
        sbi DDRB, 1
        ldi r16, high(999)
        sts OCR1AH, r16
        ldi r16, low(999)
        sts OCR1AL, r16
        ldi r16, 1 << 6             ; turn OC1A over
        sts TCCR1A, r16
        ldi r16, (1 << 3) | 2       ; to OCR1A and back, by 8
        sts TCCR1B, r16
        rjmp $`, 100e3).of('PB1').map((l) => l[2]);
    eq(square.slice(2, 6).map((t, i) => t - square[i + 1]), [8000, 8000, 8000, 8000]);
    const widths = (mode, count) => { const l = recorded(`sbi DDRD, 6\nldi r16, 64\nout OCR0A, r16\nldi r16, ${0x80 | mode}\nout TCCR0A, r16\nldi r16, 1\nout TCCR0B, r16\nrjmp $`, 4000).of('PD6').filter((e) => e[2] > 1100), k = l.findIndex((e) => e[1] === 'hi'); return [l[k + 1][2] - l[k][2], l[k + 2][2] - l[k][2], count]; };
    eq(widths(3, 0), [65, 256, 0], 'fast');
    eq(widths(1, 0), [128, 510, 0], 'up and down');
});

test('interrupts: a clock of milliseconds, and sleep', () => {
    const text = (rest) => `
            jmp start
        .org 2 * 14
            jmp tick
        .org 0x40
        tick:
            push r16
            in r16, SREG
            adiw r24, 1
            out SREG, r16
            pop r16
            reti
        start:
            ldi r16, 2
            out TCCR0A, r16
            ldi r16, 249
            out OCR0A, r16
            ldi r16, 3
            out TCCR0B, r16
            ldi r16, 2
            sts TIMSK0, r16
            ldi r16, 1
            out SMCR, r16
            sei
        ${rest}`;
    for (const rest of ['rjmp $', 'again: sleep\nrjmp again']) { const { m } = recorded(text(rest), 160.5e3); eq(m.data[24], 10, rest); eq(m.sp, 0x8FF, 'the stack is as it was'); }
});

test('the serial line bit by bit', () => {
    const l = recorded(`
        ldi r16, 103
        sts UBRR0L, r16
        ldi r16, 1 << 3
        sts UCSR0B, r16
        ldi r16, 0x55
        sts UDR0, r16
        rjmp $`, 20e3).of('PD1'), first = l.findIndex((e) => e[1] === 'lo');
    // 0x55 is a change at every bit: the start, eight bits, and the stop.
    eq(l.slice(first, first + 10).map((e) => (e[2] - l[first][2]) / 1664), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    near(1664 / 16e6, 1 / 9600, 0.002 / 9600);
});

test('SPI: sixteen edges of the clock to a byte', () => {
    const { m, of } = recorded(`
            ldi r16, 0x2C
            out DDRB, r16
            ldi r16, 0x51           ; a master, by 16
            out SPCR, r16
            ldi r16, 0xA5
            out SPDR, r16
        wait:
            in r16, SPSR
            sbrs r16, 7
            rjmp wait
            in r17, SPDR
            in r18, SPSR
            rjmp $`, 1000), edges = of('PB5').slice(1).map((l) => l[2]);
    eq(edges.length, 16);
    eq(edges.slice(1).every((t, i) => t - edges[i] === 8), true, 'each half of a bit is 8 cycles');
    // What is out while the clock rises: 0xA5, the highest bit first.
    const out = (t) => of('PB3').filter((l) => l[2] <= t).pop()[1] === 'hi' ? 1 : 0;
    eq(edges.filter((_, i) => i % 2 === 0).map(out).join(''), '10100101');
    eq([m.data[17], m.data[18] & 0x80], [0xFF, 0], 'what came in, and the flag is gone');
});

test('the watchdog: it bites, is calmed, warns first, and is turned off only by its sequence', () => {
    const on = 'inc r20\nldi r16, 0x18\nsts WDTCSR, r16\nldi r16, 8\nsts WDTCSR, r16\n', slow = { hertz: 1e6 };
    const { m } = recorded(`${on}rjmp $`, 40e3, slow);
    eq([m.bites, m.data[20], m.data[0x54] & 8], [2, 3, 8], 'after 16 ms, and again');
    eq(recorded(`${on}loop: wdr\nrjmp loop`, 40e3, slow).m.bites, 0);
    const off = 'ldi r16, 0\nout MCUSR, r16\n';
    eq(recorded(`${on}${off}ldi r17, 0x18\nsts WDTCSR, r17\nsts WDTCSR, r16\nrjmp $`, 40e3, slow).m.bites, 0, 'off');
    const bad = recorded(`${on}${off}nop\nnop\nnop\nsts WDTCSR, r16\nrjmp $`, 40e3, slow).m;
    check(bad.bites === 2 && bad.notes.some((s) => /without writing WDCE/.test(s)), bad.notes.join(' '));
    const warned = recorded(`
            jmp start
        .org 2 * 6
            inc r21
            reti
        start:
            ldi r16, 0x40
            sts WDTCSR, r16
            sei
            rjmp $`, 40e3, slow).m;
    eq([warned.data[21], warned.bites], [2, 0], 'as a clock that interrupts');
});

test('the ATtiny85: its timers, its RAM, and what it lacks', () => {
    const tiny = { chip: 'ATtiny85', hertz: 8e6 };
    const { m, of } = recorded(`
            rjmp start
        .org 10                     ; TIMER0_COMPA, vectors of one word
            inc r20
            reti
        start:
            ldi r16, 0x11
            out DDRB, r16
            ldi r16, 99
            out OCR0A, r16
            ldi r16, 0x42           ; OC0A turned over, up to OCR0A
            out TCCR0A, r16
            ldi r16, 2
            out TCCR0B, r16
            ldi r16, 0x10
            out TIMSK, r16
            ldi r16, 199
            out OCR1C, r16
            ldi r16, 49
            out OCR1B, r16
            ldi r16, 0x60           ; a pulse width at OC1B
            out GTCCR, r16
            ldi r16, 1
            out TCCR1, r16
            ldi r16, 77
            sts 0x60, r16
            sei
            rjmp $`, 8050, tiny);
    const wave = of('PB0').map((l) => l[2]).slice(1);
    eq(wave.slice(1, 5).map((t, i) => t - wave[i]), [800, 800, 800, 800]);
    const p = of('PB4').filter((l) => l[2] > 1000), k = p.findIndex((l) => l[1] === 'hi');
    eq([p[k + 1][2] - p[k][2], p[k + 2][2] - p[k][2]], [50, 200]);
    eq([m.data[20], m.data[0x60], m.sp], [10, 77, 0x25F]);
    check(/0x940c is no instruction of this chip/.test(recorded('jmp 0', 100, tiny).m.fault), 'JMP');
});

done('lib/circuit avr');
