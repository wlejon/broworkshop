// Programs that talk to real parts in the calculated circuit: a shift register, a thermometer on one wire, a display, a
// servo; and an ATtiny85 on a board.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, shot, test } from '/lib/kit/test.js';
import { design } from '/lib/circuit/index.js';
import { assemble, crc8, display, firmware, probe, rig, Screen, spi, wiring } from '/lib/circuit/firmware/index.js';

const own = (pins, rest) => design(`supply VCC 5V\nU1 ATmega328P-PU VCC=VCC AVCC=VCC GND=GND RESET=reset ${pins} nc=*\nR9 10k VCC reset\nC9 100n VCC GND\nC8 100n VCC GND\n${rest}`);
const tiny = (pins, rest) => design(`supply VCC 5V\nU1 ATtiny85 VCC=VCC GND=GND RESET=reset ${pins} nc=*\nR9 10k VCC reset\nC9 100n VCC GND\n${rest}`);
const LAMPS = 'OE=GND SRCLR=VCC QA=q0 QH=q7 VCC=VCC GND=GND nc=*\nC7 100n VCC GND\nR1 1k q0 a\nD1 LED-red a GND\nR2 1k q7 b\nD2 LED-red b GND';
const lamps = (r) => [r.peer('U2').value, r.part('D1').amps > 2e-3, r.part('D2').amps > 2e-3];

test('a shift register on SPI lights what it was sent', () => {
    const d = own('PB3=mosi PB5=sck PB2=latch', `U2 74HC595 SER=mosi SRCLK=sck RCLK=latch ${LAMPS}`), r = rig(d, { program: assemble(`
            ldi r16, 0x2C
            out DDRB, r16
            ldi r16, 0x50
            out SPCR, r16
            ldi r18, 0x80
            rcall send
            ldi r18, 0x01
            rcall send
            rjmp $
        send:
            out SPDR, r18
        wait:
            in r16, SPSR
            sbrs r16, 7
            rjmp wait
            sbi PORTB, 2
            cbi PORTB, 2
            ldi r24, 0
            ldi r25, 4
        rest:                       ; 0.5 ms
            sbiw r24, 1
            brne rest
            ret`) });
    r.run(3e-4);
    eq(lamps(r), [0x80, false, true]);
    r.run(6e-4);
    eq(lamps(r), [0x01, true, false]);
    eq(r.check().problems, []);
    const f = firmware(d), c = f.files['board.c'];
    for (const s of ['DDRB = 0x2C;', 'SPCR = _BV(SPE) | _BV(MSTR) | _BV(SPR0);', 'uint8_t spi_swap(uint8_t byte) {']) check(c.includes(s), s);
    check(f.files['board.h'].includes('latch_on(void) { PORTB |= _BV(PB2); }'), 'the latch is a pin by itself');
});

test('a device on SPI answers', () => {
    const p = spi({ sck: 'sck', mosi: 'mosi', miso: 'miso', cs: 'cs', first: 0x42, answer: (b) => b + 1 }), r = rig(own('PB3=mosi PB4=miso PB5=sck PB2=cs', 'J1 header-4 mosi miso sck cs'), { peers: [p], program: assemble(`
            sbi PORTB, 2
            ldi r16, 0x2C
            out DDRB, r16
            ldi r16, 0x50
            out SPCR, r16
            cbi PORTB, 2
            ldi r18, 0x10
            rcall swap
            mov r20, r18
            rcall swap
            mov r21, r18
            sbi PORTB, 2
            rjmp $
        swap:
            out SPDR, r18
        wait:
            in r16, SPSR
            sbrs r16, 7
            rjmp wait
            in r18, SPDR
            ret`) }).run(1e-3);
    eq([r.chip.data[20], r.chip.data[21]], [0x42, 0x11]);
    eq(p.log.pop(), [0x10, 0x42]);
});

// Resets the line, says 0xCC and the command in r18; bytes are read to r21. 8 MHz, so that a turn of `delay` is half a microsecond.
const WIRE = (turns) => assemble(`
        ldi r18, 0x44
        rcall ask
        ldi r17, ${turns}           ; of 33 ms each
    pause:
        ldi r24, 0
        ldi r25, 0
        rcall delay
        dec r17
        brne pause
        ldi r18, 0xBE
        rcall ask
        rcall get
        mov r22, r21
        rcall get
        mov r23, r21
        ldi r26, 1
        rjmp $
    ask:
        push r18
        ldi r24, low(1000)
        ldi r25, high(1000)
        sbi DDRD, 4
        rcall delay
        cbi DDRD, 4
        ldi r24, 140
        rcall delay
        in r20, PIND                ; it pulls the line down to say that it is there
        ldi r24, low(820)
        ldi r25, high(820)
        rcall delay
        ldi r18, 0xCC
        rcall put
        pop r18
    put:
        ldi r19, 8
    bit:
        sbi DDRD, 4
        ldi r24, 6
        rcall delay
        sbrc r18, 0
        cbi DDRD, 4
        ldi r24, 130
        rcall delay
        cbi DDRD, 4
        ldi r24, 10
        rcall delay
        lsr r18
        dec r19
        brne bit
        ret
    get:
        ldi r19, 8
    next:
        sbi DDRD, 4
        ldi r24, 4
        rcall delay
        cbi DDRD, 4
        ldi r24, 14
        rcall delay
        lsr r21
        sbic PIND, 4
        ori r21, 0x80
        ldi r24, 120
        rcall delay
        dec r19
        brne next
        ret
    delay:
        sbiw r24, 1
        brne delay
        ret`);

test('a thermometer on one wire', () => {
    eq(crc8([0x02, 0x1C, 0xB8, 0x01, 0x00, 0x00, 0x00]), 0xA2, 'the example of the maker');
    const d = own('PD4=dq', 'U2 DS18B20 GND=GND DQ=dq VDD=VCC\nR1 4k7 VCC dq'), read = (turns, celsius) => { const r = rig(d, { program: WIRE(turns) }); r.peer('U2').celsius = celsius; check(r.until(() => r.chip.data[26] === 1, { most: 1.2 }) !== null, 'it comes to its end'); return { r, raw: ((r.chip.data[22] | (r.chip.data[23] << 8)) << 16) >> 16 }; };
    const { r, raw } = read(24, -10.25);
    eq([raw / 16, r.chip.data[20] & 16], [-10.25, 0]);
    eq(r.peer('U2').log, [{ rom: 0xCC, command: 0x44 }, { rom: 0xCC, command: 0xBE }]);
    eq(r.check().problems, []);
    const early = read(1, 21);
    eq(early.raw / 16, 85, 'what it has when it wakes up');
    check(early.r.check().problems.some((s) => /^U2: The temperature was read .* before its conversion was done/.test(s)), early.r.check().problems.join(' '));
});

test('a display, and its picture', () => {
    const d = own('PC4=sda PC5=scl', 'R1 4k7 VCC sda\nR2 4k7 VCC scl\nU2 OLED-128x64 GND=GND VCC=VCC SCL=scl SDA=sda'), r = rig(d, { program: assemble(`
            ldi r16, 2              ; 400 kHz
            sts TWBR, r16
            ldi ZL, low(2 * table)
            ldi ZH, high(2 * table)
        next:
            lpm r20, Z+
            tst r20
            breq end
            ldi r17, 0xA4
            rcall go
        more:
            lpm r18, Z+
            sts TWDR, r18
            ldi r17, 0x84
            rcall go
            dec r20
            brne more
            ldi r17, 0x94
            sts TWCR, r17
        stop:
            lds r16, TWCR
            sbrc r16, 4
            rjmp stop
            rjmp next
        end:
            ldi r22, 1
            rjmp $
        go:
            sts TWCR, r17
        wait:
            lds r16, TWCR
            sbrs r16, 7
            rjmp wait
            ret
        ; How many bytes, the address, what follows, and the bytes: commands, then an A in columns 10 to 14 of the second page.
        table: .db 15, 0x78, 0x00, 0x8D, 0x14, 0xA1, 0xC8, 0x20, 0, 0x21, 10, 14, 0x22, 1, 1, 0xAF, 7, 0x78, 0x40, 0x7E, 0x11, 0x11, 0x11, 0x7E, 0`) });
    check(r.until(() => r.chip.data[22] === 1, { most: 0.02 }) !== null, 'it is sent');
    const { screen } = r.peer('U2');
    eq(screen.rows.slice(8, 16).map((s) => s.slice(10, 15)), ['.###.', '#...#', '#...#', '#...#', '#####', '#...#', '#...#', '.....']);
    eq(screen.count, 3 + 5 + 5 * 2);
    check(screen.text.split('\n')[4].includes('\u2584\u2580\u2580\u2580\u2584'), screen.text);
    check(r.check().problems.some((s) => /^U2: The display is on and 1019 of its 1024 bytes were never written/.test(s)), r.check().problems.join(' '));
    document.body.innerHTML = `<div style="padding:8px">${screen.picture.svg()}</div>`; shot('circuit-display');
});

test('a display on SPI, and one that stays dark', () => {
    const p = display({ sck: 'sck', mosi: 'mosi', dc: 'dc', cs: 'cs' }), r = rig(own('PB3=mosi PB5=sck PB1=dc PB0=cs', 'J1 header-4 mosi sck dc cs'), { peers: [p], program: assemble(`
            sbi PORTB, 0
            ldi r16, 0x2F
            out DDRB, r16
            ldi r16, 0x50
            out SPCR, r16
            cbi PORTB, 0
            ldi r18, 0x8D
            rcall send
            ldi r18, 0x14
            rcall send
            ldi r18, 0xAF
            rcall send
            sbi PORTB, 1
            ldi r18, 0xFF
            rcall send
            sbi PORTB, 0
            rjmp $
        send:
            out SPDR, r18
        wait:
            in r16, SPSR
            sbrs r16, 7
            rjmp wait
            ret`) }).run(1e-3), { screen } = p;
    eq([screen.count, screen.lit(127, 63), screen.lit(127, 56), screen.lit(127, 55)], [8, true, true, false], 'without A1 and C8 it stands on its head');
    check(r.chip.fault === null, 'and the program goes on');
    const dark = new Screen(32);
    dark.take(0xAF, false);
    check(dark.count === 0 && dark.problems.some((s) => /charge pump/.test(s)), dark.problems.join(' '));
});

test('a servo turns to where its pulse says', () => {
    const r = rig(own('PB1=sig', 'U2 servo GND=GND V+=VCC SIG=sig'), { program: assemble(`
            sbi DDRB, 1
            ldi r16, high(19999)    ; a tick is a microsecond, and a round 20 ms
            sts ICR1H, r16
            ldi r16, low(19999)
            sts ICR1L, r16
            ldi r16, high(2399)
            sts OCR1AH, r16
            ldi r16, low(2399)
            sts OCR1AL, r16
            ldi r16, 0x82
            sts TCCR1A, r16
            ldi r16, 0x1A
            sts TCCR1B, r16
            rjmp $`) }), s = r.peer('U2');
    eq(s.angle, 90);
    r.run(0.1);
    check(s.moves && s.angle > 100 && s.angle < 150, `on its way, at ${s.angle}`);
    r.run(0.15);
    near(s.angle, 180, 0.5); eq(s.moves, false);
    near(s.width, 2.4e-3, 1e-6); near(s.period, 0.02, 1e-6);
    eq(r.check().problems, []);
});

test('an ATtiny85 measures and lights', () => {
    const d = tiny('PB0=light PB4=level', 'R1 1k light a\nD1 LED-red a GND\nRV1 10k VCC level GND'), r = rig(d, { program: assemble(`
            sbi DDRB, 0
            ldi r16, 2              ; ADC2 is PB4
            out ADMUX, r16
        again:
            ldi r16, 0xC6
            out ADCSRA, r16
        wait:
            sbic ADCSRA, 6
            rjmp wait
            in r20, ADCL
            in r21, ADCH
            cpi r21, 2
            brsh on
            cbi PORTB, 0
            rjmp again
        on:
            sbi PORTB, 0
            rjmp again`, { chip: 'ATtiny85' }) });
    r.turn('RV1', 0.25).run(2e-3);
    near(r.chip.data[20] | (r.chip.data[21] << 8), 768, 2); eq(r.high('light'), true);
    r.turn('RV1', 0.75).run(2e-3);
    near(r.chip.data[20] | (r.chip.data[21] << 8), 256, 2); eq(r.high('light'), false);
    eq(r.check().problems, []);
    eq(wiring(d).pins.map((p) => [p.pin, p.use]), [['PB0', 'led'], ['PB4', 'analog']]);
    const { files } = firmware(d);
    for (const s of ['PORTB = 0x0E;', 'DDRB = 0x01;', 'OCR0A = 124;', 'TIMSK |= _BV(OCIE0A);', 'ADMUX = 0;']) check(files['board.c'].includes(s), s);
    check(files.Makefile.includes('MCU = attiny85') && !/undefined|NaN|\[object/.test(Object.values(files).join('')), 'and its Makefile');
    const bus = firmware(tiny('PB0=sda PB2=scl PB4=fan', 'R1 4k7 VCC sda\nR2 4k7 VCC scl\nJ1 header-4 VCC sda scl GND\nR3 1k fan GND'), { uses: { fan: 'pwm' } }).files['board.c'];
    check(/static uint8_t i2c_send/.test(bus) && bus.includes('GTCCR |= _BV(COM1B1);') && !/TWCR/.test(bus), 'the bus by its pins, and a pulse width by timer 1');
});

test('an ATtiny85 shifts through its USI', () => {
    const r = rig(tiny('PB1=data PB2=clock PB3=latch', `U2 74HC595 SER=data SRCLK=clock RCLK=latch ${LAMPS}`), { program: assemble(`
            ldi r16, 0x0E
            out DDRB, r16
            ldi r16, 0x18
            out USICR, r16
            ldi r16, 0x81
            out USIDR, r16
            ldi r16, 0x40
            out USISR, r16
            ldi r17, 0x1B
        turn:
            out USICR, r17
            sbis USISR, 6
            rjmp turn
            sbi PORTB, 3
            rjmp $`, { chip: 'ATtiny85' }) }).run(2e-3);
    eq(lamps(r), [0x81, true, true]);
});

test('the C for an ATtiny85, compiled and run, where there is an avr-gcc', () => {
    const d = tiny('PB1=light', 'R1 1k light a\nD1 LED-red a GND'), b = firmware(d).build('tests/out/tiny');
    if (b.missing) { console.log(`    ${b.says}: not compiled`); return; }
    check(b.hex, b.says);
    const at = probe('light');
    rig(d, { program: b.hex, peers: [at] }).run(1.7);
    near(at.measure().period, 1, 2e-3);
});

done('lib/circuit peers');
