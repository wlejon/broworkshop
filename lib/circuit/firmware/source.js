// lib/circuit/firmware/source.js — C for the microcontroller of a design, as it is wired: its pins by the names of
// their nets, its clock, and of its parts those that the wires ask for. For avr-gcc and avr-libc, and the chips of chips.js.
//
//   const f = firmware(d, { baud: 9600, uses: { fan: 'pwm' } });
//   f.files['board.h'];  f.describe();
//   f.write('out/lamp');                     // board.h, board.c, main.c, Makefile
//   const { hex } = f.build('out/lamp');     // where there is an avr-gcc; null and why, where there is none
//
// main.c is a small program to begin from: it shows that every part of the board answers. `main` puts another there.

import { show } from '../units.js';
import { wiring } from './wiring.js';

/** How a timer makes a millisecond: { timer, div, select, count, off }, `off` its error as a share. */
function tickOf(timer, { divs, most }, hertz) {
    return divs.map((div, i) => { const count = Math.round(hertz / div / 1000); return { timer, div, select: i + 1, count, off: count ? Math.abs((count * div * 1000) / hertz - 1) : 1 }; }).filter((t) => t.count >= 1 && t.count <= most).reduce((a, b) => (!a || b.off < a.off - 1e-9 ? b : a), null);
}
/** The divider of the serial line: { ubrr, twice, off }. */
export function baudOf(hertz, baud) {
    return [false, true].map((twice) => { const n = twice ? 8 : 16, ubrr = Math.max(0, Math.min(4095, Math.round(hertz / n / baud) - 1)); return { ubrr, twice, off: Math.abs(hertz / n / (ubrr + 1) / baud - 1) }; }).reduce((a, b) => (b.off < a.off - 1e-9 ? b : a));
}

class Firmware {
    constructor(d, { ref = null, uses = {}, hertz = null, baud = 9600, bus = 100e3, main = null } = {}) {
        const w = this.wiring = wiring(d, { ref, uses, hertz }), chip = this.chip = w.chip;
        this.small = chip.name === 'ATtiny85';
        this.title = d.title || 'the board'; this.hertz = w.hertz; this.baud = baud; this.doubts = [...w.doubts];
        this.pwm = w.pins.filter((p) => p.use === 'pwm'); this.analog = w.pins.filter((p) => p.use === 'analog');
        const busy = new Set(this.pwm.map((p) => chip.pwm[p.pin][0])), timer = [0, 2, 1].find((t) => chip.timers[t] && !busy.has(t));
        if (timer === undefined) throw new RangeError('firmware: every timer makes a pulse width, and none is left for the milliseconds: take pwm from one of the pins');
        this.tick = tickOf(timer, chip.timers[timer], this.hertz);
        if (!this.tick) throw new RangeError(`firmware: at ${show(this.hertz, 'Hz')} no timer makes a millisecond`);
        if (this.tick.off > 1e-3) this.doubts.push(`A millisecond is ${(this.tick.off * 100).toFixed(2)}% off at ${show(this.hertz, 'Hz')}`);
        this.line = w.serial ? baudOf(this.hertz, baud) : null;
        if (this.line && this.line.off > 0.02) this.doubts.push(`${baud} baud is ${(this.line.off * 100).toFixed(1)}% off at ${show(this.hertz, 'Hz')}, and 2% is the most that works: take another speed`);
        this.twbr = w.bus ? Math.max(0, Math.min(255, Math.ceil((this.hertz / bus - 16) / 2))) : 0;
        this.adps = [1, 2, 3, 4, 5, 6, 7].find((k) => this.hertz / 2 ** k <= 200e3) || 7;
        this.files = { 'board.h': this.header(), 'board.c': this.body(), 'main.c': main || this.example(), Makefile: this.make() };
    }
    /** The registers of the ports as they are set at the start: { B: { ddr, port }, ... }. */
    get ports() {
        const out = Object.fromEntries(this.chip.banks.map((b) => [b, { ddr: 0, port: 0 }])), { part, pins, crystal, spi } = this.wiring, used = new Map(pins.map((p) => [p.pin, p]));
        for (const { name } of part.pins) {
            const m = /^P([BCD])([0-7])$/.exec(name);
            if (!m || (crystal && part.def.crystal.includes(name))) continue;
            const p = used.get(name), bit = 1 << Number(m[2]), o = out[m[1]];
            if (p && (['led', 'switch', 'out', 'pwm', 'tx'].includes(p.use) || (spi && (p === spi.sck || p === spi.mosi)))) { o.ddr |= bit; if (p.use === 'tx' || p.active === 'low') o.port |= bit; continue; }
            // What nothing holds is held by its pull-up, also a pin that is not used.
            if (!p || ['free', 'rx', 'mosi', 'miso', 'sck'].includes(p.use) || (p.use === 'button' && !p.pull && p.active === 'low') || (p.use === 'in' && !p.pull)) o.port |= bit;
        }
        return out;
    }

    header() {
        const { pins, serial, bus, spi, vcc } = this.wiring, out = [], fn = (type, name, args, body) => `static inline ${type} ${name}(${args}) { ${body} }`;
        out.push(`/* board.h: ${this.title}, as it is wired. Written by lib/circuit/firmware from the design. */`, '#ifndef BOARD_H', '#define BOARD_H', '', '#ifndef F_CPU', `#define F_CPU ${Math.round(this.hertz)}UL`, '#endif', '#include <stdint.h>', '#include <avr/io.h>', '', '/* Pins, clocks and parts as the board has them. Call it first, then sei(). */', 'void board_init(void);', '/* Milliseconds since the start; it comes round after 49 days. */', 'uint32_t millis(void);', 'void wait_ms(uint16_t ms);');
        for (const p of pins) {
            const [, l, n] = /^P([BCD])(\d)$/.exec(p.pin) || [], bit = `_BV(P${l}${n})`, set = `PORT${l} |= ${bit};`, clear = `PORT${l} &= (uint8_t)~${bit};`, low = p.active === 'low';
            if (['sda', 'scl', 'tx', 'rx'].includes(p.use) || (spi && Object.values(spi).includes(p))) continue;
            out.push('', `/* ${p.net}: ${p.pin}, ${p.says}. */`);
            if (l) out.push(`#define ${p.name.toUpperCase()}_BIT P${l}${n}`);
            if (['led', 'switch', 'out'].includes(p.use)) out.push(fn('void', `${p.name}_on`, 'void', low ? clear : set), fn('void', `${p.name}_off`, 'void', low ? set : clear), fn('void', `${p.name}_toggle`, 'void', `PIN${l} = ${bit};`));
            else if (p.use === 'button') out.push(fn('uint8_t', `${p.name}_down`, 'void', `return ${low ? '!' : '!!'}(PIN${l} & ${bit});`));
            else if (p.use === 'pwm') out.push('/* 0 is off and 255 on all the time. */', `void ${p.name}_set(uint8_t share);`);
            else if (p.use === 'analog') { out.push('/* 0 to 1023, of the supply. */', fn('uint16_t', `${p.name}_read`, 'void', `return adc_read(${this.chip.adc[p.pin]});`)); if (vcc) out.push(fn('uint16_t', `${p.name}_millivolts`, 'void', `return (uint16_t)(((uint32_t)${p.name}_read() * ${Math.round(vcc * 1000)}UL) >> 10);`)); } else out.push(fn('uint8_t', `${p.name}_high`, 'void', `return !!(PIN${l} & ${bit});`));
        }
        const at = out.indexOf('void wait_ms(uint16_t ms);') + 1, more = [];
        if (this.analog.length) more.push('uint16_t adc_read(uint8_t channel);');
        if (serial?.tx) more.push('', `/* The serial line, ${this.baud} baud, 8 bits, no parity, 1 stop bit. */`, 'void uart_put(uint8_t byte);', 'void uart_text(const char *text);', 'void uart_number(int32_t n);');
        if (serial?.rx) more.push('uint8_t uart_ready(void);', 'uint8_t uart_get(void);');
        if (bus) more.push('', '/* The two-wire bus. `address` has 7 bits. They give 0, or 1 where nothing answered. */', 'uint8_t i2c_write(uint8_t address, const uint8_t *data, uint8_t count);', 'uint8_t i2c_read(uint8_t address, uint8_t first_register, uint8_t *data, uint8_t count);');
        if (spi) more.push('', '/* SPI, mode 0, the highest bit first: sends a byte and gives the one that came back. The chip on it is selected by its own pin. */', 'uint8_t spi_swap(uint8_t byte);');
        out.splice(at, 0, ...more);
        out.push('', '#endif', '');
        return out.join('\n');
    }

    body() {
        const { tick: t, line, small, chip, wiring: { serial, bus, spi } } = this, hex = (v) => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`, out = [`/* board.c: ${this.title}. Written by lib/circuit/firmware from the design. */`, '#include "board.h"', '#include <avr/interrupt.h>', '#include <util/atomic.h>', ...(small && bus ? ['#include <util/delay.h>'] : []), '', 'static volatile uint32_t now;', '', `ISR(TIMER${t.timer}_COMPA_vect) { now++; }`, '', 'uint32_t millis(void) {', '    uint32_t t;', '    ATOMIC_BLOCK(ATOMIC_RESTORESTATE) { t = now; }', '    return t;', '}', 'void wait_ms(uint16_t ms) {', '    uint32_t from = millis();', '    while (millis() - from < ms) { }', '}', '', 'void board_init(void) {'];
        for (const [l, { ddr, port }] of Object.entries(this.ports)) out.push(`    PORT${l} = ${hex(port)};`, `    DDR${l} = ${hex(ddr)};`);
        out.push(`    /* A millisecond: ${t.count} times ${t.div} cycles. */`);
        if (small && t.timer === 1) out.push(`    OCR1A = OCR1C = ${t.count - 1};`, `    TCCR1 = _BV(CTC1) | ${t.select};`, '    TIMSK |= _BV(OCIE1A);');
        else if (small) out.push('    TCCR0A = _BV(WGM01);', `    OCR0A = ${t.count - 1};`, `    TCCR0B = ${t.select};`, '    TIMSK |= _BV(OCIE0A);');
        else if (t.timer === 1) out.push('    TCCR1A = 0;', `    OCR1A = ${t.count - 1};`, `    TCCR1B = _BV(WGM12) | ${t.select};`, '    TIMSK1 = _BV(OCIE1A);'); else out.push(`    TCCR${t.timer}A = _BV(WGM${t.timer}1);`, `    OCR${t.timer}A = ${t.count - 1};`, `    TCCR${t.timer}B = ${t.select};`, `    TIMSK${t.timer} = _BV(OCIE${t.timer}A);`);
        // Pulse widths of 256 steps, each of 64 cycles.
        for (const n of new Set(this.pwm.map((p) => chip.pwm[p.pin][0]))) out.push(`    /* ${Math.round(this.hertz / 64 / 256)} pulses a second. */`, ...(small && n === 1 ? ['    OCR1C = 255;', '    GTCCR = _BV(PWM1B);', '    TCCR1 = 7;'] : n === 1 ? ['    TCCR1A = _BV(WGM10);', '    TCCR1B = _BV(WGM12) | 3;'] : [`    TCCR${n}A = _BV(WGM${n}1) | _BV(WGM${n}0);`, `    TCCR${n}B = ${chip.timers[n].divs.indexOf(64) + 1};`]));
        if (this.analog.length) { const mask = this.analog.reduce((s, p) => s | (/^P/.test(p.pin) ? 1 << Number(p.pin[2]) : 0), 0); out.push(`    /* The converter against ${small ? 'VCC' : 'AVCC'}, with ${Math.round(this.hertz / 2 ** this.adps / 1000)} kHz. */`, `    ADMUX = ${small ? '0' : '_BV(REFS0)'};`, `    ADCSRA = _BV(ADEN) | ${this.adps};`, `    DIDR0 = ${hex(mask)};`); }
        if (line) out.push(`    /* ${this.baud} baud, ${(line.off * 100).toFixed(1)}% off. */`, `    UBRR0 = ${line.ubrr};`, `    UCSR0A = ${line.twice ? '_BV(U2X0)' : '0'};`, '    UCSR0C = _BV(UCSZ01) | _BV(UCSZ00);', `    UCSR0B = ${[serial.tx && '_BV(TXEN0)', serial.rx && '_BV(RXEN0)'].filter(Boolean).join(' | ')};`);
        if (spi) out.push(`    /* SPI with ${show(this.hertz / 16, 'Hz')}. PB2 stays high or is an output, else it would be a slave. */`, '    SPCR = _BV(SPE) | _BV(MSTR) | _BV(SPR0);');
        if (bus && !small) out.push(`    /* The two-wire bus with ${Math.round(this.hertz / (16 + 2 * this.twbr) / 1000)} kHz. */`, '    TWSR = 0;', `    TWBR = ${this.twbr};`, '    TWCR = _BV(TWEN);');
        out.push('}');
        for (const p of this.pwm) { const [n, h] = chip.pwm[p.pin], off = p.active === 'low', by = small && n === 1 ? 'GTCCR' : `TCCR${n}A`; out.push('', `void ${p.name}_set(uint8_t share) {`, ...(off ? ['    share = 255 - share;'] : []), `    if (!share) { ${by} &= (uint8_t)~_BV(COM${n}${h}1); PORT${p.pin[1]} &= (uint8_t)~_BV(${p.pin}); return; }`, `    OCR${n}${h} = share;`, `    ${by} |= _BV(COM${n}${h}1);`, '}'); }
        if (spi) out.push('', 'uint8_t spi_swap(uint8_t byte) {', '    SPDR = byte;', '    while (!(SPSR & _BV(SPIF))) { }', '    return SPDR;', '}');
        if (this.analog.length) out.push('', 'uint16_t adc_read(uint8_t channel) {', `    ADMUX = ${small ? '' : '_BV(REFS0) | '}(channel & 15);`, '    ADCSRA |= _BV(ADSC);', '    while (ADCSRA & _BV(ADSC)) { }', '    return ADC;', '}');
        if (serial?.tx) out.push('', 'void uart_put(uint8_t byte) {', '    while (!(UCSR0A & _BV(UDRE0))) { }', '    UDR0 = byte;', '}', 'void uart_text(const char *text) { while (*text) uart_put((uint8_t)*text++); }', 'void uart_number(int32_t n) {', '    char digits[10];', '    uint8_t k = 0;', '    uint32_t left = n < 0 ? -(uint32_t)n : (uint32_t)n;', "    if (n < 0) uart_put('-');", "    do { digits[k++] = (char)('0' + left % 10); left /= 10; } while (left);", '    while (k) uart_put((uint8_t)digits[--k]);', '}');
        if (serial?.rx) out.push('', 'uint8_t uart_ready(void) { return !!(UCSR0A & _BV(RXC0)); }', 'uint8_t uart_get(void) {', '    while (!uart_ready()) { }', '    return UDR0;', '}');
        // A line of the bus is let go of as an input and pulled down as an output; its PORT bit stays 0.
        if (bus && small) out.push('', '/* The bus by the pins themselves, about 80 kHz: 5 us to each half of a bit. */', `#define SDA _BV(${bus.sda.pin})`, `#define SCL _BV(${bus.scl.pin})`, 'static void sda(uint8_t up) { if (up) DDRB &= (uint8_t)~SDA; else DDRB |= SDA; _delay_us(5); }', 'static uint8_t scl(uint8_t up) {', '    uint16_t turns = 0;', '    if (up) { DDRB &= (uint8_t)~SCL; while (!(PINB & SCL)) if (!++turns) return 1; } else DDRB |= SCL;', '    _delay_us(5);', '    return 0;', '}', 'static uint8_t i2c_send(uint8_t byte) {', '    uint8_t i, no;', '    for (i = 0; i < 8; i++, byte <<= 1) { sda(byte & 0x80); if (scl(1)) return 1; scl(0); }', '    sda(1);', '    if (scl(1)) return 1;', '    no = !!(PINB & SDA);', '    scl(0);', '    return no;', '}', 'static uint8_t i2c_get(uint8_t more) {', '    uint8_t i, byte = 0;', '    sda(1);', '    for (i = 0; i < 8; i++) { scl(1); byte = (uint8_t)(byte << 1) | !!(PINB & SDA); scl(0); }', '    sda(!more); scl(1); scl(0);', '    return byte;', '}', 'static uint8_t i2c_begin(uint8_t address_and_way) {', '    sda(1);', '    if (scl(1) || !(PINB & SDA)) return 1;', '    sda(0); scl(0);', '    return i2c_send(address_and_way);', '}', 'static uint8_t i2c_end(uint8_t failed) { sda(0); scl(1); sda(1); return failed; }',
            'uint8_t i2c_write(uint8_t address, const uint8_t *data, uint8_t count) {', '    if (i2c_begin((uint8_t)(address << 1))) return i2c_end(1);', '    while (count--) if (i2c_send(*data++)) return i2c_end(1);', '    return i2c_end(0);', '}', 'uint8_t i2c_read(uint8_t address, uint8_t first_register, uint8_t *data, uint8_t count) {', '    if (i2c_begin((uint8_t)(address << 1)) || i2c_send(first_register)) return i2c_end(1);', '    if (i2c_begin((uint8_t)(address << 1 | 1))) return i2c_end(1);', '    while (count--) *data++ = i2c_get(count != 0);', '    return i2c_end(0);', '}');
        if (bus && !small) out.push('', '/* One step of the bus; its status, or 0 where the bus hangs. */', 'static uint8_t i2c_step(uint8_t control) {', '    uint16_t turns = 0;', '    TWCR = _BV(TWINT) | _BV(TWEN) | control;', '    while (!(TWCR & _BV(TWINT))) if (!++turns) return 0;', '    return TWSR & 0xF8;', '}', 'static uint8_t i2c_send(uint8_t byte) { TWDR = byte; return i2c_step(0); }', 'static uint8_t i2c_begin(uint8_t address_and_way) {', '    uint8_t s = i2c_step(_BV(TWSTA));', '    if (s != 0x08 && s != 0x10) return 1;', '    s = i2c_send(address_and_way);', '    return s != 0x18 && s != 0x40;', '}', 'static uint8_t i2c_end(uint8_t failed) {', '    uint16_t turns = 0;', '    TWCR = _BV(TWINT) | _BV(TWEN) | _BV(TWSTO);', '    while (TWCR & _BV(TWSTO)) if (!++turns) { TWCR = 0; TWCR = _BV(TWEN); break; }', '    return failed;', '}',
            'uint8_t i2c_write(uint8_t address, const uint8_t *data, uint8_t count) {', '    if (i2c_begin((uint8_t)(address << 1))) return i2c_end(1);', '    while (count--) if (i2c_send(*data++) != 0x28) return i2c_end(1);', '    return i2c_end(0);', '}', 'uint8_t i2c_read(uint8_t address, uint8_t first_register, uint8_t *data, uint8_t count) {', '    if (i2c_begin((uint8_t)(address << 1)) || i2c_send(first_register) != 0x28) return i2c_end(1);', '    if (i2c_begin((uint8_t)(address << 1 | 1))) return i2c_end(1);', '    while (count--) {', '        if (!i2c_step(count ? _BV(TWEA) : 0)) return i2c_end(1);', '        *data++ = TWDR;', '    }', '    return i2c_end(0);', '}');
        out.push('');
        return out.join('\n');
    }

    example() {
        const { pins, serial } = this.wiring, leds = pins.filter((p) => p.use === 'led'), buttons = pins.filter((p) => p.use === 'button'), out = [`/* main.c: ${this.title}. ${leds.length ? `The lights blink${buttons.length ? ', a button holds them on' : ''}${serial?.tx ? ', and the serial line tells what is measured' : ''}.` : serial?.tx ? 'The serial line tells what is measured.' : 'Twice a second something can be done here.'} */`, '#include "board.h"', '#include <avr/interrupt.h>', '', 'int main(void) {', '    uint32_t next = 0;', ...(this.pwm.length ? ['    uint8_t share = 0;'] : []), '    board_init();', '    sei();', '    for (;;) {', '        if ((int32_t)(millis() - next) >= 0) {', '            next += 500;'];
        for (const p of leds) out.push(`            ${p.name}_toggle();`);
        for (const p of this.pwm) out.push(`            ${p.name}_set(share);`);
        if (this.pwm.length) out.push('            share += 32;');
        if (serial?.tx) { for (const p of this.analog) out.push(`            uart_text("${p.name} ");`, `            uart_number(${p.name}_${this.wiring.vcc ? 'millivolts' : 'read'}());`, `            uart_text("${this.wiring.vcc ? ' mV' : ''}\\r\\n");`); if (!this.analog.length) out.push('            uart_number((int32_t)millis());', '            uart_text("\\r\\n");'); }
        out.push('        }');
        for (const b of buttons) if (leds.length) out.push(`        if (${b.name}_down()) { ${leds.map((p) => `${p.name}_on();`).join(' ')} }`);
        if (serial?.tx && serial?.rx) out.push('        if (uart_ready()) uart_put(uart_get());');
        out.push('    }', '}', '');
        return out.join('\n');
    }

    /** The fuses for the clock that is on the board, from memory of the data sheet. */
    get fuses() { return this.chip.fuses(this.hertz, this.wiring.crystal); }
    make() {
        const f = this.fuses, hex = (v) => `0x${v.toString(16).toUpperCase()}`;
        return ['# make, make flash; make fuses once for a new chip.', `MCU = ${this.chip.gcc}`, 'CFLAGS = -mmcu=$(MCU) -Os -Wall -Wextra -std=gnu11', 'PROGRAMMER = usbasp', '', 'main.hex: main.elf', '\tavr-objcopy -O ihex -R .eeprom $< $@', '\tavr-size $<', 'main.elf: main.c board.c board.h', '\tavr-gcc $(CFLAGS) -o $@ main.c board.c', 'flash: main.hex', `\tavrdude -c $(PROGRAMMER) -p ${this.chip.dude} -U flash:w:$<`, `# The clock ${this.wiring.crystal ? `from ${this.wiring.crystal}` : 'of 8 MHz from inside'}, and a reset below 2.7 V. From memory: check them with a fuse calculator.`, 'fuses:', `\tavrdude -c $(PROGRAMMER) -p ${this.chip.dude} -U lfuse:w:${hex(f.lfuse)}:m -U hfuse:w:${hex(f.hfuse)}:m -U efuse:w:${hex(f.efuse)}:m`, 'clean:', '\trm -f main.elf main.hex', '.PHONY: flash fuses clean', ''].join('\n');
    }

    describe() { const t = this.tick; return [this.wiring.describe().split('\n').filter((l) => !l.startsWith('- ')).join('\n'), `Milliseconds by timer ${t.timer}.`, ...(this.line ? [`Serial line: ${this.baud} baud, ${(this.line.off * 100).toFixed(1)}% off.`] : []), ...this.doubts.map((s) => `- ${s}`)].join('\n'); }
    /** Writes the files into a folder; their paths. */
    write(folder) { const fs = require('fs'); fs.mkdirSync(folder, { recursive: true }); return Object.entries(this.files).map(([n, text]) => { fs.writeFileSync(`${folder}/${n}`, text); return `${folder}/${n}`; }); }
    /** Writes and compiles them with avr-gcc: { hex, says }, `hex` null where that failed or there is no avr-gcc. */
    build(folder, { gcc = 'avr-gcc', objcopy = 'avr-objcopy' } = {}) {
        this.write(folder);
        const { spawnSync } = require('child_process'), run = (file, args) => { const r = spawnSync(file, args, { cwd: folder, encoding: 'utf8' }); return { missing: r.error?.code === 'ENOENT', ok: !r.error && r.status === 0, says: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}` }; };
        const c = run(gcc, [`-mmcu=${this.chip.gcc}`, '-Os', '-Wall', '-Wextra', '-std=gnu11', '-o', 'main.elf', 'main.c', 'board.c']);
        if (!c.ok) return { hex: null, missing: c.missing, says: c.missing ? `There is no ${gcc} here` : c.says };
        const o = run(objcopy, ['-O', 'ihex', '-R', '.eeprom', 'main.elf', 'main.hex']);
        return o.ok ? { hex: require('fs').readFileSync(`${folder}/main.hex`, 'utf8'), missing: false, says: c.says } : { hex: null, missing: o.missing, says: o.says };
    }
}

/** C for the microcontroller of a design: { ref, uses, hertz, baud, bus, main }. */
export const firmware = (d, options) => new Firmware(d, options);
