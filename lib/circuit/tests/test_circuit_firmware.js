// Programs running in the calculated circuit: a light, a button, a serial line, a sensor on the two-wire bus, a
// voltage measured; and the C that is written for a design.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { design, wave } from '/lib/circuit/index.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';
import { assemble, baudOf, firmware, i2c, probe, rig, serial, wiring } from '/lib/circuit/firmware/index.js';

const micro = () => design(EXAMPLES.micro.text), CHIP = 'supply VCC 5V\nU1 ATmega328P-PU VCC=VCC AVCC=VCC GND=GND RESET=reset', CARE = 'nc=*\nR9 10k VCC reset\nC9 100n VCC GND\nC8 100n VCC GND\n';
const own = (pins, rest) => design(`${CHIP} ${pins} ${CARE}${rest}`);

test('a light that blinks', () => {
    const at = probe('light'), r = rig(micro(), { peers: [at], program: assemble(`
            jmp start
        .org 2 * 11
            sbi PINB, 0
            reti
        start:
            sbi DDRB, 0
            ldi r16, high(6249)     ; 16 MHz / 256 / 6250 is ten a second
            sts OCR1AH, r16
            ldi r16, low(6249)
            sts OCR1AL, r16
            ldi r16, (1 << 3) | 4
            sts TCCR1B, r16
            ldi r16, 2
            sts TIMSK1, r16
            ldi r16, 1
            out SMCR, r16
            sei
        again:
            sleep
            rjmp again`) });
    eq(r.hertz, 16e6, 'by its crystal');
    r.run(0.15);
    check(r.high('light') && r.part('D1').amps > 2e-3 && r.part('D1').amps < 4e-3, `the LED has ${r.part('D1').amps} A`);
    r.run(0.5);
    const m = at.measure();
    near(m.period, 0.2, 1e-6); near(m.duty, 0.5, 1e-5);
    const c = r.check();
    check(c.ok && !r.chip.fault, c.problems.join(' '));
    near(r.table.find((p) => p.pin === 'PB0').most, 3e-3, 1e-3);
});

test('an edge stays an edge when what was long ago is thinned out', () => {
    const r = rig(micro(), { keep: 300, program: assemble(`
            sbi DDRB, 0
        again:
            sbi PINB, 0
            ldi r18, 8
        wait:
            sbiw r24, 1
            brne wait
            dec r18
            brne wait
            rjmp again`) });
    r.run(3);
    const run = r.traces(), v = run.v('light'), high = Math.max(...v);
    check(r.live.thin > 1, 'it was thinned');
    // Between two moments that are kept the voltage jumps at once or hardly moves.
    let slope = 0;
    for (let k = 1; k < v.length; k++) if (Math.abs(v[k] - v[k - 1]) > high / 2) slope = Math.max(slope, run.t[k] - run.t[k - 1]);
    check(slope < 1e-4, `an edge takes ${slope} s`);
});

test('a button, and the reset', () => {
    const r = rig(micro(), { program: assemble(`
            sbi DDRB, 0
            sbi PORTD, 2
        loop:
            sbic PIND, 2
            rjmp off
            sbi PORTB, 0
            rjmp loop
        off:
            cbi PORTB, 0
            rjmp loop`) });
    r.run(2e-3);
    eq(r.high('light'), false);
    near(r.v('button'), 5, 0.01, 'the pull-up inside');
    r.press('SW2').run(2e-3);
    eq(r.high('light'), true);
    r.release('SW2').run(2e-3);
    eq(r.high('light'), false);
    r.press('SW2').run(2e-3); r.press('SW1').run(3e-3);
    eq(r.high('light'), false, 'held by its reset it drives nothing');
    r.release('SW1').run(3e-3);
    eq(r.high('light'), true, 'and begins again');
});

test('a serial line, both ways', () => {
    const pc = serial({ listen: 'tx', talk: 'rx', baud: 9600 }), r = rig(micro(), { peers: [pc], program: assemble(`
            ldi r16, 103
            sts UBRR0L, r16
            ldi r16, (1 << 3) | (1 << 4)
            sts UCSR0B, r16
            ldi ZL, low(2 * text)
            ldi ZH, high(2 * text)
        next:
            lpm r17, Z+
            tst r17
            breq echo
            rcall put
            rjmp next
        echo:
            lds r16, UCSR0A
            sbrs r16, 7
            rjmp echo
            lds r17, UDR0
            inc r17
            rcall put
            rjmp echo
        put:
            lds r16, UCSR0A
            sbrs r16, 5
            rjmp put
            sts UDR0, r17
            ret
        text: .db "ready ", 0`) });
    r.run(8e-3);
    eq(pc.text, 'ready ');
    pc.send('HAL');
    r.run(6e-3);
    eq([pc.text, pc.errors], ['ready IBM', 0]);
});

// Asks register 0 of the device at 0x48 for two bytes, which come to r20 and r21; r22 is 1 when it is done.
const ASK = `
        ldi r16, 72                 ; 100 kHz
        sts TWBR, r16
        ldi r17, 0xA4               ; start
        rcall go
        ldi r18, 0x90
        rcall send
        ldi r18, 0
        rcall send
        ldi r17, 0xA4
        rcall go
        ldi r18, 0x91
        rcall send
        ldi r17, 0xC4               ; a byte, and yes
        rcall go
        lds r20, TWDR
        ldi r17, 0x84               ; a byte, and no
        rcall go
        lds r21, TWDR
        ldi r17, 0x94               ; stop
        sts TWCR, r17
        ldi r22, 1
        rjmp $
    send:
        sts TWDR, r18
        ldi r17, 0x84
    go:
        sts TWCR, r17
    wait:
        lds r16, TWCR
        sbrs r16, 7
        rjmp wait
        lds r19, TWSR
        ret`;

test('a sensor on the two-wire bus', () => {
    const warm = i2c({ sda: 'sda', scl: 'scl', address: 0x48, registers: [0x19, 0x80] }), clock = probe('scl'), r = rig(micro(), { peers: [warm, clock], program: assemble(ASK) });
    r.run(1.5e-3);
    eq([r.chip.data[20], r.chip.data[21], r.chip.data[22]], [0x19, 0x80, 1]);
    eq(warm.log, [{ read: false, bytes: [0] }, { read: true, bytes: [0x19, 0x80] }]);
    eq(r.chip.data[19], 0x58, 'the last byte was not acknowledged');
    const gaps = clock.edges.filter((e) => e[1]).map((e) => e[0]).slice(2, 8), period = (gaps[5] - gaps[0]) / 5;
    near(period, 1e-5, 1e-6, '100 kHz');
    check(r.high('sda') && r.high('scl'), 'the bus is free again');
});

test('a bus without its pull-ups does not work, and that is said', () => {
    const bare = design(EXAMPLES.micro.text.replace(/^R[34] .*$/gm, '')), warm = i2c({ address: 0x48, registers: [1] }), r = rig(bare, { peers: [warm], program: assemble(ASK) });
    r.run(0.02);
    eq(r.chip.data[22], 0);
    check(r.check().notes.some((s) => /two-wire bus .* no pull-up/.test(s)), r.check().notes.join(' '));
    check(wiring(bare).doubts.some((s) => /sda has no resistor/.test(s)), 'and seen in the wires');
});

test('a voltage is measured', () => {
    const d = own('PC0=sense', 'RV1 10k VCC sense GND'), r = rig(d, { program: assemble(`
            ldi r16, 1 << 6
            sts ADMUX, r16
        again:
            ldi r16, 0xC7
            sts ADCSRA, r16
        wait:
            lds r16, ADCSRA
            sbrc r16, 6
            rjmp wait
            lds r20, ADCL
            lds r21, ADCH
            rjmp again`), hertz: 16e6 }), read = () => r.chip.data[20] | (r.chip.data[21] << 8);
    r.run(2e-3);
    near(read(), 512, 1);
    r.turn('RV1', 0.75).run(2e-3);
    near(read() / 1024, r.v('sense') / 5, 1.5e-3);
    near(read(), 256, 2, 'its first end is at the supply');
});

test('a pulse width, smoothed', () => {
    const d = own('PD6=pwm', 'R1 10k pwm out\nC1 1u out GND'), r = rig(d, { hertz: 16e6, program: assemble('sbi DDRD, 6\nldi r16, 63\nout OCR0A, r16\nldi r16, 0x83\nout TCCR0A, r16\nldi r16, 3\nout TCCR0B, r16\nrjmp $') });
    r.run(0.1);
    near(wave(r.traces(), 'out', { from: 0.08, to: 0.08 + 16 * 1.024e-3 }).mean, 1.25, 0.01);
});

test('what a pin cannot give', () => {
    const r = rig(own('PB0=a', 'D1 LED-red a GND'), { program: assemble('sbi DDRB, 0\nsbi PORTB, 0\nrjmp $') }).run(2e-3), c = r.check();
    check(!c.ok && /PB0 of U1 \(a\) gives .* and stands 40 mA/.test(c.problems[0]), c.problems.join(' '));
    eq(r.hertz, 8e6, 'without a crystal');
});

test('the wires say what the pins are for', () => {
    const w = wiring(micro()), use = Object.fromEntries(w.pins.map((p) => [p.net, p.use]));
    eq(use, { light: 'led', mosi: 'mosi', miso: 'miso', sck: 'sck', sda: 'sda', scl: 'scl', rx: 'rx', tx: 'tx', button: 'button' });
    eq([w.hertz, w.crystal, w.doubts], [16e6, 'Y1', []]);
    const v = wiring(own('PC0=level PC1=half PB1=gate PB2=low', 'RV1 10k VCC level GND\nR1 10k VCC half\nR2 10k half GND\nM1 2N7002 load gate GND\nR3 100 VCC load\nR4 1k low k\nD1 LED-red VCC k'));
    eq(v.pins.map((p) => [p.pin, p.use, p.active]), [['PB1', 'switch', 'high'], ['PB2', 'led', 'low'], ['PC0', 'analog', 'high'], ['PC1', 'analog', 'high']]);
});

test('C for the board', () => {
    const f = firmware(micro()), { 'board.h': h, 'board.c': c } = f.files;
    for (const s of ['#define F_CPU 16000000UL', 'light_on(void) { PORTB |= _BV(PB0); }', 'button_down(void) { return !(PIND & _BV(PD2)); }', 'uint8_t i2c_read(']) check(h.includes(s), `board.h: ${s}`);
    for (const s of ['PORTB = 0x3E;', 'DDRB = 0x01;', 'PORTC = 0x0F;', 'DDRD = 0x02;', 'OCR0A = 249;', 'TCCR0B = 3;', 'UBRR0 = 103;', 'TWBR = 72;']) check(c.includes(s), `board.c: ${s}`);
    check(!/undefined|NaN|\[object/.test(Object.values(f.files).join('')), 'nothing is left out');
    eq([baudOf(16e6, 115200).ubrr, baudOf(16e6, 115200).twice], [16, true]);
    const p = firmware(own('PD6=fan PC0=level', 'R1 1k fan g\nQ1 2N3904 load g GND\nR3 1k VCC load\nRV1 10k VCC level GND'), { uses: { fan: 'pwm' } });
    check(p.tick.timer === 2 && /void fan_set/.test(p.files['board.c']) && /level_millivolts/.test(p.files['main.c'] + p.files['board.h']), 'the milliseconds go to another timer');
});

test('the C, compiled and run, where there is an avr-gcc', () => {
    const f = firmware(micro()), b = f.build('tests/out/firmware');
    if (b.missing) { console.log(`    ${b.says}: not compiled`); return; }
    check(b.hex, b.says);
    eq(b.says.trim(), '', 'without a warning');
    const pc = serial({ listen: 'tx', talk: 'rx' }), at = probe('light'), r = rig(micro(), { program: b.hex, peers: [pc, at] }).run(1.7);
    near(at.measure().period, 1, 2e-3);
    check(/^\d+\r\n5\d\d\r\n/.test(pc.text), pc.text);
    eq(r.check().problems, []);
});

done('lib/circuit firmware');
