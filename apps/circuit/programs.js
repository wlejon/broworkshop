// apps/circuit/programs.js: what runs in the chips of recipes.js, in assembly, since that needs no compiler; and the
// same in C as main.c where it is short. All of them are for 8 MHz from inside the chip.

const PAUSE = (ms) => `        ldi r24, low(${ms * 2000})        ; ${ms} ms: a turn of the loop is four cycles
        ldi r25, high(${ms * 2000})`;

// The lamp at PB0 of an ATtiny85, as bright as r17 says, a step nearer to it every four milliseconds.
const LAMP = `        cp r18, r17             ; one step towards it
        breq set
        brlo up
        dec r18
        rjmp set
    up:
        inc r18
    set:
        tst r18
        breq dark
        out OCR0A, r18
        ldi r16, 0x83           ; the timer has the pin
        out TCCR0A, r16
        rjmp rest
    dark:                       ; a pulse width of nothing would still be a short flash
        ldi r16, 0x03
        out TCCR0A, r16
    rest:
${PAUSE(4)}
    turn:
        sbiw r24, 1
        brne turn
        rjmp again
`;
const MEASURE = `        sbi DDRB, 0             ; the lamp
        ldi r16, 0x03           ; timer 0 makes 490 pulses a second
        out TCCR0A, r16
        out TCCR0B, r16
        ldi r16, 0x22           ; the converter looks at PB4 and gives its upper eight bits in ADCH
        out ADMUX, r16
        clr r18                 ; how bright the lamp is
    again:
        ldi r16, 0xC6
        out ADCSRA, r16
    wait:
        sbic ADCSRA, 6
        rjmp wait
        in r17, ADCH
`;

/** Dark at PB4 is a low voltage; below the middle of the supply the lamp comes up. */
export const NIGHT = `; The darker it gets, the brighter the lamp, slowly.
${MEASURE}        ldi r16, 127            ; twice what is below the middle
        sub r16, r17
        brcc below
        clr r16
    below:
        lsl r16
        mov r17, r16
${LAMP}`;
/** The lamp follows the voltage at PB4. */
export const DIMMER = `; The lamp is as bright as the knob says.
${MEASURE}${LAMP}`;

/** A button at PB3 turns the lamp at PB0 over. */
export const TOGGLE = `; Each press of the button turns the lamp on or off.
        sbi DDRB, 0             ; the lamp
        sbi PORTB, 3            ; a pull-up for the button
    press:
        rcall rest
        sbic PINB, 3
        rjmp press
        sbi PINB, 0             ; writing a one there turns the pin over
    release:
        rcall rest
        sbis PINB, 3
        rjmp release
        rjmp press
    rest:                       ; its contact bounces for less than that
${PAUSE(5)}
    turn:
        sbiw r24, 1
        brne turn
        ret
`;

/** The knob at PC0 of an ATmega328P turns a servo at PB1. */
export const SERVO = `; The servo stands where the knob does: pulses of 0.5 to 2.4 ms, every 20 ms.
        sbi DDRB, 1
        ldi r16, high(19999)    ; timer 1 counts microseconds
        sts ICR1H, r16
        ldi r16, low(19999)
        sts ICR1L, r16
        ldi r16, 0x82
        sts TCCR1A, r16
        ldi r16, 0x1A
        sts TCCR1B, r16
        ldi r16, 0x60           ; PC0 against AVCC, the upper eight bits
        sts ADMUX, r16
    again:
        ldi r16, 0xC6
        sts ADCSRA, r16
    wait:
        lds r16, ADCSRA
        sbrc r16, 6
        rjmp wait
        lds r20, ADCH
        ldi r17, 7              ; 7.5 us for each step of it, and 499
        mul r20, r17
        movw r24, r0
        clr r1
        lsr r20
        add r24, r20
        adc r25, r1
        subi r24, low(-499)
        sbci r25, high(-499)
        sts OCR1AH, r25
        sts OCR1AL, r24
${PAUSE(20)}
    turn:
        sbiw r24, 1
        brne turn
        rjmp again
`;

// ---- Large figures on a display with an SSD1306 at PC4 and PC5 of an ATmega328P ----

const FONT = [
    [0x3E, 0x51, 0x49, 0x45, 0x3E], [0x00, 0x42, 0x7F, 0x40, 0x00], [0x42, 0x61, 0x51, 0x49, 0x46], [0x21, 0x41, 0x45, 0x4B, 0x31], [0x18, 0x14, 0x12, 0x7F, 0x10],
    [0x27, 0x45, 0x45, 0x45, 0x39], [0x3C, 0x4A, 0x49, 0x49, 0x30], [0x01, 0x71, 0x09, 0x05, 0x03], [0x36, 0x49, 0x49, 0x49, 0x36], [0x06, 0x49, 0x49, 0x29, 0x1E],
    [0x08, 0x08, 0x08, 0x08, 0x08], [0x00, 0x60, 0x60, 0x00, 0x00], [0, 0, 0, 0, 0], [0x00, 0x06, 0x09, 0x09, 0x06], [0x3E, 0x41, 0x41, 0x41, 0x22],
], hex = (list) => list.map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`).join(', ');
const DISPLAY = `
    ; ---- The display ----
    start:                      ; sets it up, clears all of it, and only then turns it on
        ldi r16, 2              ; the bus at 400 kHz
        sts TWBR, r16
        clr r18
        rcall begin
        ldi ZL, low(2 * setup)
        ldi ZH, high(2 * setup)
        ldi r19, 6
        rcall list
        rcall end
        ldi r18, 0x40
        rcall begin
        ldi r19, 4              ; four times 256 bytes
        clr r20
    empty:
        clr r18
        rcall byte
        dec r20
        brne empty
        dec r19
        brne empty
        rcall end
        clr r18
        rcall begin
        ldi r18, 0xAF
        rcall byte
        rjmp end
    home:                       ; what is sent from now on stands in the middle rows, from the left
        clr r18
        rcall begin
        ldi ZL, low(2 * place)
        ldi ZH, high(2 * place)
        ldi r19, 6
        rcall list
        rcall end
        ldi r18, 0x40
        rjmp begin

    digit:                      ; how often r27:r26 goes into r25:r24, as a figure; r23 is 0 as long as there were only noughts
        ldi r20, 0xFF
    once:
        inc r20
        sub r24, r26
        sbc r25, r27
        brcc once
        add r24, r26
        adc r25, r27
        or r23, r20
        brne char
        ldi r20, 12             ; a blank for a nought in front
    char:                       ; the sign r20 of the font, twice its size
        ldi r19, 5
        mul r20, r19
        ldi ZL, low(2 * font)
        ldi ZH, high(2 * font)
        add ZL, r0
        adc ZH, r1
        clr r1
    column:
        lpm r21, Z+
        rcall twice
        dec r19
        brne column
        clr r21
    twice:
        rcall both
    both:                       ; the column r21, eight points made sixteen
        push ZL
        push ZH
        mov r18, r21
        rcall half
        mov r18, r21
        swap r18
        rcall half
        pop ZH
        pop ZL
        ret
    half:
        andi r18, 0x0F
        ldi ZL, low(2 * stretched)
        ldi ZH, high(2 * stretched)
        add ZL, r18
        brcc near
        inc ZH
    near:
        lpm r18, Z
        rjmp byte

    list:                       ; r19 bytes from Z
        lpm r18, Z+
        rcall byte
        dec r19
        brne list
        ret
    begin:                      ; r18 says what follows: 0 commands, 0x40 the picture
        ldi r17, 0xA4
        rcall go
        push r18
        ldi r18, 0x78
        rcall byte
        pop r18
    byte:
        sts TWDR, r18
        ldi r17, 0x84
    go:                         ; does what r17 says on the bus, and waits
        sts TWCR, r17
    going:
        lds r16, TWCR
        sbrs r16, 7
        rjmp going
        ret
    end:
        ldi r17, 0x94
        sts TWCR, r17
    ending:
        lds r16, TWCR
        sbrc r16, 4
        rjmp ending
        ret
    setup: .db 0x8D, 0x14, 0xA1, 0xC8, 0x20, 1
    place: .db 0x21, 22, 127, 0x22, 3, 4
    stretched: .db 0x00, 0x03, 0x0C, 0x0F, 0x30, 0x33, 0x3C, 0x3F, 0xC0, 0xC3, 0xCC, 0xCF, 0xF0, 0xF3, 0xFC, 0xFF
    ; 0 to 9, minus, point, blank, degree, C
    font: .db ${hex(FONT.flat())}
`;

/** Counts the presses of a button at PD2 on the display. */
export const COUNTER = `; Counts how often the button was pressed.
        sbi PORTD, 2            ; a pull-up for the button
        rcall start
        clr r28                 ; the count
        clr r29
    show:
        rcall home
        movw r24, r28
        clr r23
        ldi r26, low(1000)
        ldi r27, high(1000)
        rcall digit
        ldi r26, 100
        clr r27
        rcall digit
        ldi r26, 10
        rcall digit
        mov r20, r24
        rcall char
        rcall end
    release:
        rcall rest
        sbis PIND, 2
        rjmp release
    press:
        rcall rest
        sbic PIND, 2
        rjmp press
        adiw r28, 1
        rjmp show
    rest:
${PAUSE(5)}
    turn:
        sbiw r24, 1
        brne turn
        ret
${DISPLAY}`;

/** A DS18B20 at PD4, its temperature on the display. */
export const THERMOMETER = `; Asks the thermometer, waits until it has measured, and shows it in tenths of a degree.
        rcall start
    again:
        ldi r18, 0x44           ; measure
        rcall ask
        ldi r22, 24             ; for 0.75 s
    pause:
        ldi r24, 0
        ldi r25, 0
        rcall delay
        dec r22
        brne pause
        ldi r18, 0xBE           ; and say what it was, in sixteenths
        rcall ask
        rcall get
        mov r28, r21
        rcall get
        mov r29, r21
        rcall home
        ldi r20, 12
        tst r29
        brpl warm
        com r29
        neg r28
        sbci r29, 0xFF
        ldi r20, 10             ; a minus
    warm:
        rcall char
        movw r24, r28           ; ten times that, by 16: tenths
        lsl r24
        rol r25
        movw r26, r24
        lsl r24
        rol r25
        lsl r24
        rol r25
        add r24, r26
        adc r25, r27
        ldi r19, 4
    less:
        lsr r25
        ror r24
        dec r19
        brne less
        clr r23
        ldi r26, low(1000)
        ldi r27, high(1000)
        rcall digit
        ldi r26, 100
        clr r27
        rcall digit
        ldi r23, 1
        ldi r26, 10
        rcall digit
        ldi r20, 11
        rcall char
        mov r20, r24
        rcall char
        ldi r20, 13
        rcall char
        ldi r20, 14
        rcall char
        rcall end
        rjmp again

    ; ---- One wire at PD4; a turn of delay is half a microsecond ----
    ask:                        ; a reset, to all, and the command r18
        push r18
        ldi r24, low(1000)
        ldi r25, high(1000)
        sbi DDRD, 4
        rcall delay
        cbi DDRD, 4
        ldi r24, low(960)
        ldi r25, high(960)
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
    get:                        ; a byte to r21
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
        ret
${DISPLAY}`;

const C = (what, setup, loop) => `/* main.c: ${what} */
#include "board.h"
#include <avr/interrupt.h>

int main(void) {
${setup ? `    ${setup}\n` : ''}    board_init();
    sei();
    for (;;) {
${loop.map((l) => `        ${l}`).join('\n')}
    }
}
`;
const FADE = ['if (now < share) now++;', 'if (now > share) now--;', 'lamp_set(now);', 'wait_ms(4);'];
/** main.c for the short ones, with the names that board.h has for the nets of the recipes. */
export const IN_C = {
    night: C('the darker it gets, the brighter the lamp, slowly.', 'uint8_t now = 0;', ['uint16_t light = light_read();', 'uint8_t share = light < 512 ? (uint8_t)((511 - light) / 2) : 0;', ...FADE]),
    dimmer: C('the lamp is as bright as the knob says.', 'uint8_t now = 0;', ['uint8_t share = (uint8_t)(level_read() >> 2);', ...FADE]),
    toggle: C('each press of the button turns the lamp on or off.', '', ['while (!button_down()) wait_ms(5);', 'lamp_toggle();', 'while (button_down()) wait_ms(5);', 'wait_ms(5);']),
};
